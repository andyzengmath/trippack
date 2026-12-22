import type { ApiTokenInfo } from '../../shared/api';
import { randomToken } from './auth';

export const TOKEN_PREFIX = 'tpk_';

export function newApiToken(): string {
  return TOKEN_PREFIX + randomToken();
}

export function insertApiTokenStmt(
  db: D1Database,
  t: { id: string; ownerId: string; name: string; tokenHash: string },
  now: string,
): D1PreparedStatement {
  return db
    .prepare('INSERT INTO api_tokens (id, owner_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(t.id, t.ownerId, t.name, t.tokenHash, now);
}

export async function listApiTokens(db: D1Database, ownerId: string): Promise<ApiTokenInfo[]> {
  const { results } = await db
    .prepare('SELECT id, name, created_at, last_used_at FROM api_tokens WHERE owner_id = ? ORDER BY created_at, id')
    .bind(ownerId)
    .all<Record<string, unknown>>();
  return results.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    createdAt: String(row.created_at),
    lastUsedAt: row.last_used_at == null ? null : String(row.last_used_at),
  }));
}

export function deleteApiTokenStmt(db: D1Database, id: string, ownerId: string): D1PreparedStatement {
  return db.prepare('DELETE FROM api_tokens WHERE id = ? AND owner_id = ?').bind(id, ownerId);
}

export async function findApiToken(
  db: D1Database,
  tokenHash: string,
): Promise<{ id: string; ownerId: string; lastUsedAt: string | null } | null> {
  const row = await db
    .prepare('SELECT id, owner_id, last_used_at FROM api_tokens WHERE token_hash = ?')
    .bind(tokenHash)
    .first<Record<string, unknown>>();
  if (!row) return null;
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    lastUsedAt: row.last_used_at == null ? null : String(row.last_used_at),
  };
}

export function touchApiTokenStmt(db: D1Database, id: string, now: string): D1PreparedStatement {
  return db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').bind(now, id);
}
