import { Hono } from 'hono';
import { sha256Hex } from '../db/auth';
import { TOKEN_PREFIX, findApiToken, touchApiTokenStmt } from '../db/tokens';
import type { AppDeps, AppEnv } from '../deps';
import { handleMcp, parseErrorReply } from '../mcp/protocol';
import type { InternalCall } from '../mcp/tools';
import { MCP_OWNER } from '../middleware';

const TOUCH_EVERY_MS = 60 * 60 * 1000;

/**
 * The MCP endpoint (Streamable HTTP, JSON replies only). Bearer token only: a session cookie is not enough.
 * Tools reach the data through the normal /api routes, called in-process as the token's owner.
 */
export function mcpRoutes(app: Hono<AppEnv>, deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.post('/', async (c) => {
    const header = c.req.header('authorization') ?? '';
    const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1];
    const found = token?.startsWith(TOKEN_PREFIX) ? await findApiToken(c.env.DB, await sha256Hex(token)) : null;
    if (!found) {
      return c.json({ error: '需要有效的密钥', code: 'unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' });
    }
    const now = deps.now();
    if (!found.lastUsedAt || now.getTime() - Date.parse(found.lastUsedAt) >= TOUCH_EVERY_MS) {
      await touchApiTokenStmt(c.env.DB, found.id, now.toISOString()).run();
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(parseErrorReply(), 400);
    }

    const env = { ...c.env, [MCP_OWNER]: found.ownerId };
    const call: InternalCall = async (method, path, payload) => {
      const res = await app.request(
        `http://internal${path}`,
        {
          method,
          headers: { 'x-trippack': '1', 'content-type': 'application/json' },
          body: payload === undefined ? undefined : JSON.stringify(payload),
        },
        env,
      );
      const raw = await res.text();
      return { status: res.status, data: raw ? JSON.parse(raw) : null };
    };

    const reply = await handleMcp(body, call);
    return reply === null ? c.body(null, 202) : c.json(reply);
  });

  // No server-to-client stream and no sessions to end.
  r.all('/', (c) => c.body(null, 405, { Allow: 'POST' }));

  return r;
}
