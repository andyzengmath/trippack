import { Hono } from 'hono';
import { END_TIME_BEFORE_START, ItineraryInput, ItineraryPatch, endsAfterStart } from '../../shared/schemas';
import type { ItineraryItem } from '../../shared/types';
import { newId } from '../db/core';
import { findItinerary, findTrip, insertItineraryStmt, updateItineraryStmt } from '../db/trips';
import type { AppDeps, AppEnv } from '../deps';
import { badRequest, notFound, parseBody } from '../http';
import { regenerateTrip } from '../services/regenerate';
import { tripDetailOr404 } from '../services/tripDetail';

/** Itinerary changes can change the facts (flights, lodging, cars), so each one regenerates the list. */
export function itineraryRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const now = () => deps.now().toISOString();

  async function liveItinerary(db: D1Database, id: string): Promise<ItineraryItem> {
    const item = await findItinerary(db, id);
    if (!item) throw notFound('没有这个行程项');
    return item;
  }

  r.post('/trips/:id/itinerary', async (c) => {
    const body = await parseBody(c, ItineraryInput);
    const db = c.env.DB;
    const tripId = c.req.param('id');
    if (!(await findTrip(db, tripId))) throw notFound('没有这趟行程');
    const item: ItineraryItem = { id: newId(), tripId, ...body, travelerIds: null };
    await insertItineraryStmt(db, item, now()).run();
    await regenerateTrip(db, tripId, now());
    return c.json(await tripDetailOr404(db, tripId, c.var.ownerId));
  });

  r.patch('/itinerary/:id', async (c) => {
    const body = await parseBody(c, ItineraryPatch);
    const db = c.env.DB;
    const existing = await liveItinerary(db, c.req.param('id'));
    const merged = {
      startAt: body.startAt === undefined ? existing.startAt : body.startAt,
      endAt: body.endAt === undefined ? existing.endAt : body.endAt,
    };
    if (!endsAfterStart(merged)) throw badRequest(END_TIME_BEFORE_START);
    await updateItineraryStmt(db, existing.id, body, now()).run();
    await regenerateTrip(db, existing.tripId, now());
    return c.json(await tripDetailOr404(db, existing.tripId, c.var.ownerId));
  });

  r.delete('/itinerary/:id', async (c) => {
    const db = c.env.DB;
    const existing = await liveItinerary(db, c.req.param('id'));
    await db.prepare('DELETE FROM itinerary_items WHERE id = ?').bind(existing.id).run();
    await regenerateTrip(db, existing.tripId, now());
    return c.json(await tripDetailOr404(db, existing.tripId, c.var.ownerId));
  });

  return r;
}
