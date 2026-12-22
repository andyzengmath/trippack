import { Hono } from 'hono';
import { defaultNoReturn, normalizeName } from '../../shared/categories';
import { appliesTo } from '../../shared/generate';
import { CheckInput, PromoteInput, TripItemInput, TripItemPatch } from '../../shared/schemas';
import type { Leg, ModuleItem, Phase, TripItem } from '../../shared/types';
import { newId, runBatch } from '../db/core';
import { findModule, insertModuleItemStmt, nextModuleItemSort } from '../db/modules';
import {
  deleteCheckStmt,
  insertCheckStmt,
  insertTripItemStmt,
  loadItemContext,
  loadTripShell,
  updateTripItemStmt,
} from '../db/trips';
import type { AppDeps, AppEnv } from '../deps';
import { badRequest, conflict, notFound, parseBody } from '../http';

const MANUAL_SORT_BASE = 1_000_000;
const itemGone = () => notFound('这项已被删除');

function legFor(legs: Leg[], phase: Phase): string {
  const leg = legs.find((l) => l.kind === (phase === 'return' ? 'return' : 'outbound'));
  if (!leg) throw badRequest('这趟行程缺少对应的段');
  return leg.id;
}

export function itemRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const now = () => deps.now().toISOString();

  async function liveContext(db: D1Database, id: string) {
    const ctx = await loadItemContext(db, id);
    if (!ctx.item || ctx.item.deletedAt !== null) throw itemGone();
    return { ...ctx, item: ctx.item };
  }

  r.post('/trips/:id/items', async (c) => {
    const body = await parseBody(c, TripItemInput);
    const db = c.env.DB;
    const tripId = c.req.param('id');
    const shell = await loadTripShell(db, tripId);
    if (!shell) throw notFound('没有这趟行程');
    const item: TripItem = {
      id: newId(),
      tripId,
      legId: legFor(shell.legs, body.phase),
      sourceModuleId: null,
      sourceItemId: null,
      name: body.name,
      category: body.category,
      kind: body.kind,
      per: body.per,
      visibility: body.visibility,
      qty: body.qty,
      phase: body.phase,
      noReturn: body.noReturn ?? defaultNoReturn(body.category),
      note: body.note,
      assigneeId: null,
      toBuy: body.toBuy,
      undecided: body.undecided,
      skip: false,
      edited: false,
      stale: false,
      sort: MANUAL_SORT_BASE + shell.itemCount,
      deletedAt: null,
    };
    await insertTripItemStmt(db, item, now()).run();
    return c.json(item);
  });

  r.patch('/items/:id', async (c) => {
    const body = await parseBody(c, TripItemPatch);
    const db = c.env.DB;
    const { item, legs, travelers } = await liveContext(db, c.req.param('id'));
    const per = body.per ?? item.per;
    if (body.assigneeId) {
      if (per !== 'group') throw badRequest('只有全队一份的东西能分配');
      if (!travelers.some((t) => t.id === body.assigneeId)) throw badRequest('分配的人不在这趟行程里');
    }
    const patch: Partial<TripItem> = { ...body, edited: true };
    if (per !== 'group') patch.assigneeId = null;
    if (body.phase && body.phase !== item.phase) patch.legId = legFor(legs, body.phase);
    await updateTripItemStmt(db, item.id, patch, now()).run();
    return c.json<TripItem>({ ...item, ...patch });
  });

  r.delete('/items/:id', async (c) => {
    const db = c.env.DB;
    const { item } = await liveContext(db, c.req.param('id'));
    await updateTripItemStmt(db, item.id, { deletedAt: now() }, now()).run();
    return c.body(null, 204);
  });

  r.post('/items/:id/restore', async (c) => {
    const db = c.env.DB;
    const { item } = await loadItemContext(db, c.req.param('id'));
    if (!item) throw itemGone();
    await updateTripItemStmt(db, item.id, { deletedAt: null }, now()).run();
    return c.json<TripItem>({ ...item, deletedAt: null });
  });

  r.put('/items/:id/check', async (c) => {
    const body = await parseBody(c, CheckInput);
    const db = c.env.DB;
    const { item, legs, travelers } = await liveContext(db, c.req.param('id'));
    if (!legs.some((l) => l.id === body.legId)) throw badRequest('这一段不属于这趟行程');
    if (!appliesTo(item, travelers).includes(body.travelerKey)) throw badRequest('这一项不归这个人');
    const stmt = body.checked
      ? insertCheckStmt(db, {
          tripItemId: item.id,
          travelerKey: body.travelerKey,
          legId: body.legId,
          checkedBy: c.var.ownerId,
          checkedAt: now(),
        })
      : deleteCheckStmt(db, item.id, body.travelerKey, body.legId);
    await stmt.run();
    return c.body(null, 204);
  });

  r.post('/items/:id/promote', async (c) => {
    const { moduleId } = await parseBody(c, PromoteInput);
    const db = c.env.DB;
    const { item } = await liveContext(db, c.req.param('id'));
    if (item.sourceModuleId !== null) throw conflict('只能把手动加的东西记进模块');
    if (item.sourceItemId !== null) throw conflict('已经记进模块了');
    const found = await findModule(db, moduleId);
    if (!found || found.deletedAt !== null) throw notFound('没有这个模块');

    const sameName = found.module.items.find(
      (t) => t.category === item.category && normalizeName(t.name) === normalizeName(item.name),
    );
    const moduleItem: ModuleItem = sameName ?? {
      id: newId(),
      moduleId,
      name: item.name,
      category: item.category,
      kind: item.kind,
      per: item.per,
      visibility: item.visibility,
      qty: item.qty,
      phase: item.phase,
      noReturn: item.noReturn,
      note: item.note,
      sort: await nextModuleItemSort(db, moduleId),
    };
    // Only sourceItemId is set: the item stays manual (never auto-removed) yet now represents the template.
    await runBatch(db, [
      ...(sameName ? [] : [insertModuleItemStmt(db, moduleItem, now())]),
      updateTripItemStmt(db, item.id, { sourceItemId: moduleItem.id }, now()),
    ]);
    return c.json({ item: { ...item, sourceItemId: moduleItem.id }, moduleItem, created: !sameName });
  });

  return r;
}
