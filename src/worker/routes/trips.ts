import { Hono } from 'hono';
import type { TripSummary } from '../../shared/api';
import { deriveFacts } from '../../shared/rules';
import { END_BEFORE_START, ModuleStateInput, TravelerListInput, TripCreateInput, TripPatch } from '../../shared/schemas';
import { pickTheme } from '../../shared/themes';
import type { Traveler, Trip } from '../../shared/types';
import { newId, runBatch } from '../db/core';
import { findModule } from '../db/modules';
import {
  deleteTravelerStmts,
  deleteTripStmts,
  findTrip,
  insertTravelerStmt,
  listTripsForSummary,
  loadTripBundle,
  ownersExist,
  updateTravelerStmt,
  updateTripStmt,
} from '../db/trips';
import type { AppDeps, AppEnv } from '../deps';
import { badRequest, notFound, parseBody } from '../http';
import { regenerateTrip } from '../services/regenerate';
import { tripDetailOr404 } from '../services/tripDetail';
import { createTrip } from '../services/trips';

export function tripRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const now = () => deps.now().toISOString();

  async function liveTrip(db: D1Database, id: string): Promise<Trip> {
    const trip = await findTrip(db, id);
    if (!trip) throw notFound('没有这趟行程');
    return trip;
  }

  r.get('/trips', async (c) => {
    const { trips, itinerary, travelerCounts } = await listTripsForSummary(c.env.DB);
    const summaries: TripSummary[] = trips.map((t) => {
      const facts = deriveFacts({ trip: t, itinerary: itinerary.filter((i) => i.tripId === t.id), longFlightHours: 24 });
      return {
        id: t.id,
        name: t.name,
        startDate: t.startDate,
        endDate: t.endDate,
        destinations: t.destinations,
        tags: t.tags,
        theme: pickTheme(facts, t.theme),
        travelerCount: travelerCounts[t.id] ?? 0,
      };
    });
    return c.json(summaries);
  });

  r.post('/trips', async (c) => {
    const body = await parseBody(c, TripCreateInput);
    const id = await createTrip(c.env.DB, body, now());
    return c.json(await tripDetailOr404(c.env.DB, id, c.var.ownerId));
  });

  r.get('/trips/:id', async (c) => c.json(await tripDetailOr404(c.env.DB, c.req.param('id'), c.var.ownerId)));

  r.patch('/trips/:id', async (c) => {
    const body = await parseBody(c, TripPatch);
    const db = c.env.DB;
    const id = c.req.param('id');
    const trip = await liveTrip(db, id);
    if ((body.endDate ?? trip.endDate) < (body.startDate ?? trip.startDate)) throw badRequest(END_BEFORE_START);
    await updateTripStmt(db, id, body, now()).run();
    await regenerateTrip(db, id, now());
    return c.json(await tripDetailOr404(db, id, c.var.ownerId));
  });

  r.delete('/trips/:id', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    await liveTrip(db, id);
    await runBatch(db, deleteTripStmts(db, id));
    return c.body(null, 204);
  });

  r.put('/trips/:id/travelers', async (c) => {
    const list = await parseBody(c, TravelerListInput);
    const db = c.env.DB;
    const id = c.req.param('id');
    const bundle = await loadTripBundle(db, id);
    if (!bundle) throw notFound('没有这趟行程');
    const existing = new Set(bundle.travelers.map((t) => t.id));
    if (list.some((t) => t.id !== undefined && !existing.has(t.id))) throw badRequest('同行的人不对');
    const ownerIds = list.map((t) => t.ownerId).filter((o): o is string => !!o);
    if (!(await ownersExist(db, ownerIds))) throw badRequest('同行的人里有不存在的主人');

    const kept = new Set(list.map((t) => t.id).filter((x): x is string => x !== undefined));
    const stmts: D1PreparedStatement[] = list.map((t, i) => {
      const traveler: Traveler = { id: t.id ?? newId(), tripId: id, name: t.name, ownerId: t.ownerId ?? null, sort: i };
      return t.id ? updateTravelerStmt(db, traveler) : insertTravelerStmt(db, traveler);
    });
    for (const old of bundle.travelers) if (!kept.has(old.id)) stmts.push(...deleteTravelerStmts(db, old.id));
    await runBatch(db, stmts);
    await regenerateTrip(db, id, now());
    return c.json(await tripDetailOr404(db, id, c.var.ownerId));
  });

  r.put('/trips/:id/modules/:moduleId', async (c) => {
    const { state } = await parseBody(c, ModuleStateInput);
    const db = c.env.DB;
    const id = c.req.param('id');
    const moduleId = c.req.param('moduleId');
    const trip = await liveTrip(db, id);
    const found = await findModule(db, moduleId);
    if (!found || found.deletedAt !== null) throw notFound('没有这个模块');
    const overrides = { ...trip.moduleOverrides };
    if (state === 'auto') delete overrides[moduleId];
    else overrides[moduleId] = state;
    await updateTripStmt(db, id, { moduleOverrides: overrides }, now()).run();
    await regenerateTrip(db, id, now());
    return c.json(await tripDetailOr404(db, id, c.var.ownerId));
  });

  r.post('/trips/:id/regenerate', async (c) => {
    const db = c.env.DB;
    const id = c.req.param('id');
    await liveTrip(db, id);
    await regenerateTrip(db, id, now());
    return c.json(await tripDetailOr404(db, id, c.var.ownerId));
  });

  return r;
}
