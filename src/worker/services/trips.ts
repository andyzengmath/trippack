import type { TripCreateInput } from '../../shared/schemas';
import type { ItineraryItem, Leg, ModuleWithItems, Settings, Traveler, Trip, TripItem } from '../../shared/types';
import { newId, runBatch } from '../db/core';
import { loadModules } from '../db/modules';
import { loadSettings } from '../db/settings';
import {
  insertItineraryStmt,
  insertLegStmt,
  insertTravelerStmt,
  insertTripItemStmt,
  insertTripStmt,
  ownersExist,
} from '../db/trips';
import { badRequest } from '../http';
import { materialize, planFor } from './regenerate';

export type NewItinerary = Omit<ItineraryItem, 'id' | 'tripId' | 'travelerIds'>;

export interface BuiltTrip {
  trip: Trip;
  travelers: Traveler[];
  legs: Leg[];
  itinerary: ItineraryItem[];
  items: TripItem[];
}

/** A whole new trip in memory: travelers, the two default legs, itinerary and its first generated list. */
export function buildTrip(
  input: TripCreateInput,
  ctx: { settings: Settings; modules: ModuleWithItems[] },
  now: string,
  opts: { id?: string; itinerary?: NewItinerary[] } = {},
): BuiltTrip {
  const tripId = opts.id ?? newId();
  const trip: Trip = {
    id: tripId,
    name: input.name,
    startDate: input.startDate,
    endDate: input.endDate,
    destinations: input.destinations,
    homeCountry: ctx.settings.homeCountry,
    tags: input.tags,
    theme: input.theme,
    moduleOverrides: input.moduleOverrides,
    createdAt: now,
    updatedAt: now,
  };
  const travelers: Traveler[] = input.travelers.map((t, i) => ({
    id: newId(),
    tripId,
    name: t.name,
    ownerId: t.ownerId ?? null,
    sort: i,
  }));
  const legs: Leg[] = [
    { id: newId(), tripId, kind: 'outbound', name: '出发', sort: 0 },
    { id: newId(), tripId, kind: 'return', name: '回程', sort: 1 },
  ];
  const itinerary: ItineraryItem[] = (opts.itinerary ?? []).map((it) => ({ ...it, id: newId(), tripId, travelerIds: null }));
  const plan = planFor({ trip, legs, itinerary, items: [], checks: [] }, ctx.modules, ctx.settings);
  return { trip, travelers, legs, itinerary, items: materialize(plan, tripId) };
}

export function tripInsertStatements(db: D1Database, built: BuiltTrip, now: string): D1PreparedStatement[] {
  return [
    insertTripStmt(db, built.trip),
    ...built.travelers.map((t) => insertTravelerStmt(db, t)),
    ...built.legs.map((l) => insertLegStmt(db, l)),
    ...built.itinerary.map((i) => insertItineraryStmt(db, i, now)),
    ...built.items.map((i) => insertTripItemStmt(db, i, now)),
  ];
}

/** Owner check, settings + modules, then the whole trip in one batch. */
export async function createTrip(
  db: D1Database,
  input: TripCreateInput,
  now: string,
  opts: { id?: string; itinerary?: NewItinerary[] } = {},
): Promise<string> {
  const ownerIds = input.travelers.map((t) => t.ownerId).filter((id): id is string => !!id);
  if (!(await ownersExist(db, ownerIds))) throw badRequest('同行的人里有不存在的主人');
  const [settings, modules] = await Promise.all([loadSettings(db), loadModules(db)]);
  const built = buildTrip(input, { settings, modules }, now, opts);
  await runBatch(db, tripInsertStatements(db, built, now));
  return built.trip.id;
}
