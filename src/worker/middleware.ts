import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { RENEW_BELOW_MS, SESSION_DAYS, SESSION_MS, extendSessionStmt, findSession, sha256Hex } from './db/auth';
import type { AppDeps, AppEnv } from './deps';
import { forbidden, unauthorized } from './http';

export const SESSION_COOKIE = 'tp_session';

export function setSessionCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  });
}

/** Changing requests must carry a custom header, which a cross-site form or image can't add. */
export const csrfGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const method = c.req.method;
  if (method !== 'GET' && method !== 'HEAD' && c.req.header('x-trippack') !== '1') {
    throw forbidden('请求被拒绝');
  }
  await next();
};

/** The logged-in owner, renewing the 90-day sliding session at most once a day. */
export async function currentOwner(c: Context<AppEnv>, deps: AppDeps): Promise<{ id: string; name: string } | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const session = await findSession(c.env.DB, tokenHash);
  if (!session) return null;
  const now = deps.now().getTime();
  const left = Date.parse(session.expiresAt) - now;
  if (left <= 0) return null;
  if (left < RENEW_BELOW_MS) {
    await extendSessionStmt(c.env.DB, tokenHash, new Date(now + SESSION_MS).toISOString()).run();
    setSessionCookie(c, token);
  }
  return { id: session.ownerId, name: session.ownerName };
}

/**
 * Set by /mcp on the env of its in-process calls into /api, after it has checked the Bearer token.
 * A Symbol can only be put there by code, so an outside request can't claim it.
 */
export const MCP_OWNER: unique symbol = Symbol('mcpOwner');

export function requireOwner(deps: AppDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const mcpOwner = (c.env as unknown as Record<symbol, unknown>)[MCP_OWNER];
    if (typeof mcpOwner === 'string') {
      c.set('ownerId', mcpOwner);
      await next();
      return;
    }
    const owner = await currentOwner(c, deps);
    if (!owner) throw unauthorized('请先登录');
    c.set('ownerId', owner.id);
    await next();
  };
}
