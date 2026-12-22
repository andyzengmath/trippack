import { Hono } from 'hono';
import { createSessionStmts, insertOwnerStmt } from '../db/auth';
import { newId, runBatch } from '../db/core';
import type { AppDeps, AppEnv } from '../deps';
import { notFound, unauthorized } from '../http';
import { currentOwner, setSessionCookie } from '../middleware';
import { createSampleData } from '../services/sample';
import { seedModulesIfEmpty } from '../services/seed';

/** Development-only helpers; production has no DEV_MODE, so every route here is a 404. */
export function devRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.use('*', async (c, next) => {
    if (c.env.DEV_MODE !== '1') throw notFound('没有这个接口');
    await next();
  });

  r.post('/login', async (c) => {
    const db = c.env.DB;
    const now = deps.now();
    const nowIso = now.toISOString();
    const existing = await db
      .prepare("SELECT id, name FROM owners WHERE name = 'Andy' ORDER BY created_at LIMIT 1")
      .first<{ id: string; name: string }>();
    const owner = existing ?? { id: newId(), name: 'Andy' };
    const session = await createSessionStmts(db, owner.id, now);
    await runBatch(db, [...(existing ? [] : [insertOwnerStmt(db, owner, nowIso)]), ...session.stmts]);
    await seedModulesIfEmpty(db, nowIso);
    setSessionCookie(c, session.token);
    return c.json({ owner });
  });

  r.post('/sample-data', async (c) => {
    const owner = await currentOwner(c, deps);
    if (!owner) throw unauthorized('请先登录');
    return c.json(await createSampleData(c.env.DB, owner.id, deps.now()));
  });

  return r;
}
