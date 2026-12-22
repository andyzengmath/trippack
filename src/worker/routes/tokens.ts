import { Hono } from 'hono';
import { CreateTokenInput } from '../../shared/schemas';
import { sha256Hex } from '../db/auth';
import { newId } from '../db/core';
import { deleteApiTokenStmt, insertApiTokenStmt, listApiTokens, newApiToken } from '../db/tokens';
import type { AppDeps, AppEnv } from '../deps';
import { notFound, parseBody } from '../http';

export function tokenRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.get('/tokens', async (c) => c.json(await listApiTokens(c.env.DB, c.get('ownerId'))));

  r.post('/tokens', async (c) => {
    const { name } = await parseBody(c, CreateTokenInput);
    const id = newId();
    const token = newApiToken();
    const tokenHash = await sha256Hex(token);
    await insertApiTokenStmt(c.env.DB, { id, ownerId: c.get('ownerId'), name, tokenHash }, deps.now().toISOString()).run();
    return c.json({ id, token });
  });

  r.delete('/tokens/:id', async (c) => {
    const result = await deleteApiTokenStmt(c.env.DB, c.req.param('id'), c.get('ownerId')).run();
    if (!result.meta.changes) throw notFound('没有这个密钥');
    return c.body(null, 204);
  });

  return r;
}
