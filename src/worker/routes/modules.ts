import { Hono } from 'hono';
import { ModuleInput, ModuleItemInput, ModuleItemPatch, ModulePatch } from '../../shared/schemas';
import type { Module, ModuleItem, ModuleWithItems } from '../../shared/types';
import { newId } from '../db/core';
import {
  findModule,
  findModuleItem,
  insertModuleItemStmt,
  insertModuleStmt,
  loadModules,
  nextModuleItemSort,
  nextModuleSort,
  setModuleDeletedStmt,
  setModuleItemDeletedStmt,
  updateModuleItemStmt,
  updateModuleStmt,
} from '../db/modules';
import type { AppDeps, AppEnv } from '../deps';
import { notFound, parseBody } from '../http';

const moduleGone = () => notFound('没有这个模块');
const itemGone = () => notFound('没有这一项');

/** Module library; soft deletes so the undo toast can restore with the same ids. */
export function moduleRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const now = () => deps.now().toISOString();

  async function liveModule(db: D1Database, id: string): Promise<ModuleWithItems> {
    const found = await findModule(db, id);
    if (!found || found.deletedAt !== null) throw moduleGone();
    return found.module;
  }

  async function liveItem(db: D1Database, id: string): Promise<ModuleItem> {
    const found = await findModuleItem(db, id);
    if (!found || found.deletedAt !== null) throw itemGone();
    return found.item;
  }

  r.get('/modules', async (c) => c.json(await loadModules(c.env.DB)));

  r.post('/modules', async (c) => {
    const body = await parseBody(c, ModuleInput);
    const db = c.env.DB;
    const module: Module = { id: newId(), ...body, sort: await nextModuleSort(db) };
    await insertModuleStmt(db, module, now()).run();
    return c.json<ModuleWithItems>({ ...module, items: [] });
  });

  r.patch('/modules/:id', async (c) => {
    const body = await parseBody(c, ModulePatch);
    const db = c.env.DB;
    const id = c.req.param('id');
    await liveModule(db, id);
    await updateModuleStmt(db, id, body, now()).run();
    return c.json(await liveModule(db, id));
  });

  r.delete('/modules/:id', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    await liveModule(db, id);
    await setModuleDeletedStmt(db, id, now()).run();
    return c.body(null, 204);
  });

  r.post('/modules/:id/restore', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    if (!(await findModule(db, id))) throw moduleGone();
    await setModuleDeletedStmt(db, id, null).run();
    return c.json(await liveModule(db, id));
  });

  r.post('/modules/:id/items', async (c) => {
    const body = await parseBody(c, ModuleItemInput);
    const db = c.env.DB;
    const moduleId = c.req.param('id');
    await liveModule(db, moduleId);
    const item: ModuleItem = { id: newId(), moduleId, ...body, sort: await nextModuleItemSort(db, moduleId) };
    await insertModuleItemStmt(db, item, now()).run();
    return c.json(item);
  });

  r.patch('/module-items/:id', async (c) => {
    const body = await parseBody(c, ModuleItemPatch);
    const db = c.env.DB;
    const id = c.req.param('id');
    await liveItem(db, id);
    await updateModuleItemStmt(db, id, body, now()).run();
    return c.json(await liveItem(db, id));
  });

  r.delete('/module-items/:id', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    await liveItem(db, id);
    await setModuleItemDeletedStmt(db, id, now()).run();
    return c.body(null, 204);
  });

  r.post('/module-items/:id/restore', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    if (!(await findModuleItem(db, id))) throw itemGone();
    await setModuleItemDeletedStmt(db, id, null).run();
    return c.json(await liveItem(db, id));
  });

  return r;
}
