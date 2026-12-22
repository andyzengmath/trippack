import type { AuthenticationResponseJSON, RegistrationResponseJSON, WebAuthnCredential } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { type Context, Hono } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import type { AuthState, OwnerInfo } from '../../shared/api';
import {
  CreateInviteInput,
  InviteOptionsInput,
  InviteSessionInput,
  LoginVerifyInput,
  RegistrationVerifyInput,
  SetupOptionsInput,
} from '../../shared/schemas';
import {
  CHALLENGE_MS,
  type ChallengePurpose,
  SESSION_MS,
  countOwners,
  createSessionStmts,
  deleteOtherSessionsStmt,
  deleteSessionStmt,
  findInvite,
  findPasskey,
  findSession,
  issueChallengeStmts,
  insertInviteStmt,
  insertOwnerStmt,
  insertPasskeyStmt,
  isInviteValid,
  listPasskeyIdsOf,
  markInviteUsedStmt,
  randomToken,
  redeemDeviceInviteStmts,
  secretsEqual,
  sha256Hex,
  takeChallenge,
  updatePasskeyUseStmt,
} from '../db/auth';
import { newId, runBatch } from '../db/core';
import type { AppDeps, AppEnv } from '../deps';
import { badRequest, conflict, forbidden, notFound, parseBody, unauthorized } from '../http';
import { SESSION_COOKIE, currentOwner, setSessionCookie } from '../middleware';
import { seedModulesIfEmpty } from '../services/seed';

const DAY_MS = 86_400_000;

interface RegistrationPayload {
  ownerId: string;
  name: string;
  isNew: boolean;
  inviteHash?: string;
}

/** The relying party is whatever host served the request (workers.dev in production, localhost in dev). */
function relyingParty(c: Context<AppEnv>) {
  const url = new URL(c.req.url);
  return { rpID: url.hostname, origin: url.origin };
}

const challengeExpired = () => badRequest('登录超时，请重试');

async function registrationOptions(
  c: Context<AppEnv>,
  deps: AppDeps,
  args: {
    purpose: ChallengePurpose;
    userName: string;
    payload: RegistrationPayload;
    excludeCredentials?: { id: string; transports: string[] }[];
  },
) {
  const { rpID } = relyingParty(c);
  const options = await deps.webauthn.generateRegistrationOptions({
    rpName: 'TripPack',
    rpID,
    userName: args.userName,
    userID: new Uint8Array(new TextEncoder().encode(args.payload.ownerId)),
    attestationType: 'none',
    excludeCredentials: args.excludeCredentials,
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
  });
  const challengeId = newId();
  const now = deps.now();
  await runBatch(
    c.env.DB,
    issueChallengeStmts(
      c.env.DB,
      {
        id: challengeId,
        challenge: options.challenge,
        purpose: args.purpose,
        payload: args.payload,
        expiresAt: new Date(now.getTime() + CHALLENGE_MS).toISOString(),
      },
      now.toISOString(),
    ),
  );
  return c.json({ challengeId, options });
}

async function verifyRegistration(
  c: Context<AppEnv>,
  deps: AppDeps,
  response: unknown,
  expectedChallenge: string,
): Promise<WebAuthnCredential> {
  const { rpID, origin } = relyingParty(c);
  try {
    const result = await deps.webauthn.verifyRegistrationResponse({
      response: response as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    });
    if (result.verified) return result.registrationInfo.credential;
  } catch {
    // fall through: any verification failure is the same answer for the user
  }
  throw badRequest('passkey 验证没通过');
}

export function authRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.get('/state', async (c) => {
    const [owners, owner] = await Promise.all([countOwners(c.env.DB), currentOwner(c, deps)]);
    return c.json<AuthState>({ needsSetup: owners === 0, owner });
  });

  r.post('/setup/options', async (c) => {
    const body = await parseBody(c, SetupOptionsInput);
    if ((await countOwners(c.env.DB)) > 0) throw forbidden('已经设置过主人了');
    if (!c.env.SETUP_TOKEN || !(await secretsEqual(body.token, c.env.SETUP_TOKEN))) throw forbidden('setup 链接不对');
    const ownerId = newId();
    return registrationOptions(c, deps, {
      purpose: 'setup',
      userName: body.name,
      payload: { ownerId, name: body.name, isNew: true },
    });
  });

  r.post('/setup/verify', async (c) => {
    const body = await parseBody(c, RegistrationVerifyInput);
    const db = c.env.DB;
    const now = deps.now();
    const nowIso = now.toISOString();
    const challenge = await takeChallenge<RegistrationPayload>(db, body.challengeId, 'setup', nowIso);
    if (!challenge) throw challengeExpired();
    if ((await countOwners(db)) > 0) throw forbidden('已经设置过主人了');
    const credential = await verifyRegistration(c, deps, body.response, challenge.challenge);
    const { ownerId, name } = challenge.payload;
    const session = await createSessionStmts(db, ownerId, now);
    await runBatch(db, [
      insertOwnerStmt(db, { id: ownerId, name }, nowIso),
      insertPasskeyStmt(
        db,
        {
          id: credential.id,
          ownerId,
          publicKey: credential.publicKey,
          counter: credential.counter,
          transports: credential.transports ?? [],
          deviceName: body.deviceName,
        },
        nowIso,
      ),
      ...session.stmts,
    ]);
    await seedModulesIfEmpty(db, nowIso);
    setSessionCookie(c, session.token);
    return c.json({ owner: { id: ownerId, name } });
  });

  r.post('/login/options', async (c) => {
    const { rpID } = relyingParty(c);
    const options = await deps.webauthn.generateAuthenticationOptions({ rpID, userVerification: 'preferred' });
    const challengeId = newId();
    const now = deps.now();
    await runBatch(
      c.env.DB,
      issueChallengeStmts(
        c.env.DB,
        { id: challengeId, challenge: options.challenge, purpose: 'login', payload: {}, expiresAt: new Date(now.getTime() + CHALLENGE_MS).toISOString() },
        now.toISOString(),
      ),
    );
    return c.json({ challengeId, options });
  });

  r.post('/login/verify', async (c) => {
    const body = await parseBody(c, LoginVerifyInput);
    const db = c.env.DB;
    const now = deps.now();
    const nowIso = now.toISOString();
    const challenge = await takeChallenge(db, body.challengeId, 'login', nowIso);
    if (!challenge) throw challengeExpired();
    const passkey = await findPasskey(db, body.response.id);
    if (!passkey) throw unauthorized('这个 passkey 不认识');
    const { rpID, origin } = relyingParty(c);
    let newCounter: number | null = null;
    try {
      const result = await deps.webauthn.verifyAuthenticationResponse({
        response: body.response as unknown as AuthenticationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: passkey.id,
          publicKey: isoBase64URL.toBuffer(passkey.publicKey),
          counter: passkey.counter,
          transports: passkey.transports,
        },
      });
      if (result.verified) newCounter = result.authenticationInfo.newCounter;
    } catch {
      newCounter = null;
    }
    if (newCounter === null) throw unauthorized('passkey 验证没通过');
    const session = await createSessionStmts(db, passkey.ownerId, now);
    await runBatch(db, [updatePasskeyUseStmt(db, passkey.id, newCounter, nowIso), ...session.stmts]);
    setSessionCookie(c, session.token);
    return c.json({ owner: { id: passkey.ownerId, name: passkey.ownerName } });
  });

  r.get('/invite/:token', async (c) => {
    const invite = await findInvite(c.env.DB, await sha256Hex(c.req.param('token')));
    const valid = isInviteValid(invite, deps.now());
    return c.json({ valid, forOwnerName: valid ? invite.ownerName : null });
  });

  r.post('/invite/options', async (c) => {
    const body = await parseBody(c, InviteOptionsInput);
    const db = c.env.DB;
    const inviteHash = await sha256Hex(body.token);
    const invite = await findInvite(db, inviteHash);
    if (!isInviteValid(invite, deps.now())) throw forbidden('链接无效或已用过');
    if (invite.ownerId === null) {
      if (!body.name) throw badRequest('请填名字');
      return registrationOptions(c, deps, {
        purpose: 'invite',
        userName: body.name,
        payload: { ownerId: newId(), name: body.name, isNew: true, inviteHash },
      });
    }
    const name = invite.ownerName ?? '';
    return registrationOptions(c, deps, {
      purpose: 'invite',
      userName: name,
      excludeCredentials: await listPasskeyIdsOf(db, invite.ownerId),
      payload: { ownerId: invite.ownerId, name, isNew: false, inviteHash },
    });
  });

  r.post('/invite/verify', async (c) => {
    const body = await parseBody(c, RegistrationVerifyInput);
    const db = c.env.DB;
    const now = deps.now();
    const nowIso = now.toISOString();
    const challenge = await takeChallenge<RegistrationPayload>(db, body.challengeId, 'invite', nowIso);
    if (!challenge) throw challengeExpired();
    const { ownerId, name, isNew, inviteHash = '' } = challenge.payload;
    if (!isInviteValid(await findInvite(db, inviteHash), now)) throw forbidden('链接无效或已用过');
    const credential = await verifyRegistration(c, deps, body.response, challenge.challenge);
    const session = await createSessionStmts(db, ownerId, now);
    await runBatch(db, [
      ...(isNew ? [insertOwnerStmt(db, { id: ownerId, name }, nowIso)] : []),
      insertPasskeyStmt(
        db,
        {
          id: credential.id,
          ownerId,
          publicKey: credential.publicKey,
          counter: credential.counter,
          transports: credential.transports ?? [],
          deviceName: body.deviceName,
        },
        nowIso,
      ),
      markInviteUsedStmt(db, inviteHash, nowIso),
      ...session.stmts,
    ]);
    setSessionCookie(c, session.token);
    return c.json({ owner: { id: ownerId, name } });
  });

  // A device link can also log a device in without a passkey (the Mac app can't use passkeys). Owner invites can't:
  // a new owner must have a passkey. Every failure gets the same answer.
  r.post('/invite/session', async (c) => {
    const body = await parseBody(c, InviteSessionInput);
    const db = c.env.DB;
    const now = deps.now();
    const token = randomToken();
    const sessionHash = await sha256Hex(token);
    const [inserted] = await runBatch(
      db,
      redeemDeviceInviteStmts(db, {
        inviteHash: await sha256Hex(body.token),
        sessionHash,
        expiresAt: new Date(now.getTime() + SESSION_MS).toISOString(),
        now: now.toISOString(),
      }),
    );
    const session = inserted.meta.changes === 1 ? await findSession(db, sessionHash) : null;
    if (!session) throw forbidden('链接无效或已用过');
    setSessionCookie(c, token);
    return c.json({ owner: { id: session.ownerId, name: session.ownerName } });
  });

  r.post('/logout', async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) await deleteSessionStmt(c.env.DB, await sha256Hex(token)).run();
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true });
    return c.body(null, 204);
  });

  return r;
}

/** Owner and device management; mounted behind requireOwner. */
export function accountRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.get('/owners', async (c) => {
    const db = c.env.DB;
    const [owners, passkeys] = await db.batch<Record<string, unknown>>([
      db.prepare('SELECT id, name FROM owners ORDER BY created_at, rowid'),
      db.prepare('SELECT id, owner_id, device_name, created_at, last_used_at FROM passkeys ORDER BY created_at, rowid'),
    ]);
    const me = c.var.ownerId;
    const result: OwnerInfo[] = owners.results.map((o) => ({
      id: String(o.id),
      name: String(o.name),
      isMe: o.id === me,
      passkeys: passkeys.results
        .filter((p) => p.owner_id === o.id)
        .map((p) => ({
          id: String(p.id),
          deviceName: String(p.device_name),
          createdAt: String(p.created_at),
          lastUsedAt: p.last_used_at === null ? null : String(p.last_used_at),
        })),
    }));
    return c.json(result);
  });

  r.post('/invites', async (c) => {
    const body = await parseBody(c, CreateInviteInput);
    const me = c.var.ownerId;
    if (body.forOwnerId !== undefined && body.forOwnerId !== me) throw forbidden('只能给自己添加设备');
    const now = deps.now();
    const token = randomToken();
    const expiresAt = new Date(now.getTime() + (body.forOwnerId ? 1 : 7) * DAY_MS).toISOString();
    await insertInviteStmt(
      c.env.DB,
      { tokenHash: await sha256Hex(token), ownerId: body.forOwnerId ?? null, createdBy: me, expiresAt },
      now.toISOString(),
    ).run();
    return c.json({ url: `${new URL(c.req.url).origin}/invite/${token}`, expiresAt });
  });

  r.delete('/passkeys/:id', async (c) => {
    const db = c.env.DB;
    const me = c.var.ownerId;
    const passkey = await findPasskey(db, c.req.param('id'));
    if (!passkey) throw notFound('没有这个 passkey');
    if (passkey.ownerId !== me) throw forbidden('只能删除自己的 passkey');
    const mine = await listPasskeyIdsOf(db, me);
    if (mine.length <= 1) throw conflict('这是你最后一个 passkey，删了就登录不了');
    await db.prepare('DELETE FROM passkeys WHERE id = ?').bind(passkey.id).run();
    return c.body(null, 204);
  });

  /** Logs every other device of the current owner out; this session, passkeys and other owners are untouched. */
  r.delete('/sessions/others', async (c) => {
    const keepHash = await sha256Hex(getCookie(c, SESSION_COOKIE) ?? '');
    const res = await deleteOtherSessionsStmt(c.env.DB, c.var.ownerId, keepHash).run();
    return c.json({ revoked: res.meta.changes });
  });

  return r;
}
