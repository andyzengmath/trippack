import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { json, parseJson } from './core';

const DAY_MS = 86_400_000;
export const SESSION_DAYS = 90;
export const SESSION_MS = SESSION_DAYS * DAY_MS;
/** Renew when less than this much is left, so a session is rewritten at most once a day. */
export const RENEW_BELOW_MS = (SESSION_DAYS - 1) * DAY_MS;
export const CHALLENGE_MS = 5 * 60_000;

export async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(): string {
  return isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));
}

/** Constant-time comparison of two secrets (compares their SHA-256 digests). */
export async function secretsEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

// ---- owners ----

export async function countOwners(db: D1Database): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS n FROM owners').first<{ n: number }>())?.n ?? 0;
}

export function insertOwnerStmt(db: D1Database, owner: { id: string; name: string }, now: string): D1PreparedStatement {
  return db.prepare('INSERT INTO owners (id, name, created_at) VALUES (?, ?, ?)').bind(owner.id, owner.name, now);
}

// ---- passkeys ----

export interface PasskeyRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  publicKey: string;
  counter: number;
  transports: string[];
}

export function insertPasskeyStmt(
  db: D1Database,
  p: { id: string; ownerId: string; publicKey: Uint8Array<ArrayBuffer>; counter: number; transports: string[]; deviceName: string },
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO passkeys (id, owner_id, public_key, counter, transports, device_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(p.id, p.ownerId, isoBase64URL.fromBuffer(p.publicKey), p.counter, json(p.transports), p.deviceName, now);
}

export async function findPasskey(db: D1Database, id: string): Promise<PasskeyRecord | null> {
  const row = await db
    .prepare(
      `SELECT p.id, p.owner_id, o.name AS owner_name, p.public_key, p.counter, p.transports
       FROM passkeys p JOIN owners o ON o.id = p.owner_id WHERE p.id = ?`,
    )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) return null;
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    ownerName: String(row.owner_name),
    publicKey: String(row.public_key),
    counter: Number(row.counter),
    transports: parseJson<string[]>(row.transports, []),
  };
}

export async function listPasskeyIdsOf(db: D1Database, ownerId: string): Promise<{ id: string; transports: string[] }[]> {
  const { results } = await db
    .prepare('SELECT id, transports FROM passkeys WHERE owner_id = ?')
    .bind(ownerId)
    .all<Record<string, unknown>>();
  return results.map((r) => ({ id: String(r.id), transports: parseJson<string[]>(r.transports, []) }));
}

export function updatePasskeyUseStmt(db: D1Database, id: string, counter: number, now: string): D1PreparedStatement {
  return db.prepare('UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?').bind(counter, now, id);
}

// ---- challenges ----

export type ChallengePurpose = 'setup' | 'invite' | 'login';

export function insertChallengeStmt(
  db: D1Database,
  c: { id: string; challenge: string; purpose: ChallengePurpose; payload: unknown; expiresAt: string },
): D1PreparedStatement {
  return db
    .prepare('INSERT INTO auth_challenges (id, challenge, purpose, payload, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(c.id, c.challenge, c.purpose, json(c.payload), c.expiresAt);
}

/** Issuing a challenge also clears expired ones, so the public options endpoints can't grow the table forever. */
export function issueChallengeStmts(
  db: D1Database,
  c: { id: string; challenge: string; purpose: ChallengePurpose; payload: unknown; expiresAt: string },
  now: string,
): D1PreparedStatement[] {
  return [db.prepare('DELETE FROM auth_challenges WHERE expires_at <= ?').bind(now), insertChallengeStmt(db, c)];
}

/** Consumes a live challenge of the given purpose; expired or unknown ones yield null and stay untouched. */
export async function takeChallenge<T>(
  db: D1Database,
  id: string,
  purpose: ChallengePurpose,
  now: string,
): Promise<{ challenge: string; payload: T } | null> {
  const row = await db
    .prepare('DELETE FROM auth_challenges WHERE id = ? AND purpose = ? AND expires_at > ? RETURNING challenge, payload')
    .bind(id, purpose, now)
    .first<{ challenge: string; payload: string }>();
  if (!row) return null;
  return { challenge: row.challenge, payload: parseJson<T>(row.payload, {} as T) };
}

// ---- sessions ----

export async function createSessionStmts(
  db: D1Database,
  ownerId: string,
  now: Date,
): Promise<{ token: string; stmts: D1PreparedStatement[] }> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + SESSION_MS).toISOString();
  const stmt = db
    .prepare('INSERT INTO sessions (token_hash, owner_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), ownerId, expiresAt, now.toISOString());
  return { token, stmts: [stmt] };
}

export async function findSession(
  db: D1Database,
  tokenHash: string,
): Promise<{ ownerId: string; ownerName: string; expiresAt: string } | null> {
  const row = await db
    .prepare(
      `SELECT s.owner_id, o.name AS owner_name, s.expires_at
       FROM sessions s JOIN owners o ON o.id = s.owner_id WHERE s.token_hash = ?`,
    )
    .bind(tokenHash)
    .first<Record<string, unknown>>();
  if (!row) return null;
  return { ownerId: String(row.owner_id), ownerName: String(row.owner_name), expiresAt: String(row.expires_at) };
}

export function extendSessionStmt(db: D1Database, tokenHash: string, expiresAt: string): D1PreparedStatement {
  return db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').bind(expiresAt, tokenHash);
}

export function deleteSessionStmt(db: D1Database, tokenHash: string): D1PreparedStatement {
  return db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash);
}

/** Every session of this owner except the one whose token hash is `keepHash`. */
export function deleteOtherSessionsStmt(db: D1Database, ownerId: string, keepHash: string): D1PreparedStatement {
  return db.prepare('DELETE FROM sessions WHERE owner_id = ? AND token_hash <> ?').bind(ownerId, keepHash);
}

// ---- invites ----

export interface InviteRecord {
  ownerId: string | null;
  ownerName: string | null;
  expiresAt: string;
  usedAt: string | null;
}

export function insertInviteStmt(
  db: D1Database,
  i: { tokenHash: string; ownerId: string | null; createdBy: string; expiresAt: string },
  now: string,
): D1PreparedStatement {
  return db
    .prepare('INSERT INTO invites (token_hash, owner_id, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(i.tokenHash, i.ownerId, i.createdBy, i.expiresAt, now);
}

export async function findInvite(db: D1Database, tokenHash: string): Promise<InviteRecord | null> {
  const row = await db
    .prepare(
      `SELECT i.owner_id, o.name AS owner_name, i.expires_at, i.used_at
       FROM invites i LEFT JOIN owners o ON o.id = i.owner_id WHERE i.token_hash = ?`,
    )
    .bind(tokenHash)
    .first<Record<string, unknown>>();
  if (!row) return null;
  return {
    ownerId: row.owner_id === null ? null : String(row.owner_id),
    ownerName: row.owner_name === null ? null : String(row.owner_name),
    expiresAt: String(row.expires_at),
    usedAt: row.used_at === null ? null : String(row.used_at),
  };
}

export function isInviteValid(invite: InviteRecord | null, now: Date): invite is InviteRecord {
  return invite !== null && invite.usedAt === null && Date.parse(invite.expiresAt) > now.getTime();
}

export function markInviteUsedStmt(db: D1Database, tokenHash: string, now: string): D1PreparedStatement {
  return db.prepare('UPDATE invites SET used_at = ? WHERE token_hash = ?').bind(now, tokenHash);
}

/**
 * Swaps a live "add a device" invite for a new session without a passkey. Run both statements in one batch
 * (a transaction): the session row is only inserted while the invite is unused, unexpired and tied to an owner,
 * and the same batch marks it used, so a link can be redeemed once even when two requests race.
 * The first statement's `meta.changes` is 1 when it worked, 0 otherwise.
 */
export function redeemDeviceInviteStmts(
  db: D1Database,
  a: { inviteHash: string; sessionHash: string; expiresAt: string; now: string },
): D1PreparedStatement[] {
  const live = 'token_hash = ? AND owner_id IS NOT NULL AND used_at IS NULL AND expires_at > ?';
  return [
    db
      .prepare(
        `INSERT INTO sessions (token_hash, owner_id, expires_at, created_at)
         SELECT ?, owner_id, ?, ? FROM invites WHERE ${live}`,
      )
      .bind(a.sessionHash, a.expiresAt, a.now, a.inviteHash, a.now),
    db.prepare(`UPDATE invites SET used_at = ? WHERE ${live}`).bind(a.now, a.inviteHash, a.now),
  ];
}
