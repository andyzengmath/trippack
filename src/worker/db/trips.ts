import type { Check, ItineraryItem, Leg, Traveler, Trip, TripItem } from '../../shared/types';
import { type ColumnMap, json, toDb, toDbOrNull, updateStmt } from './core';
import { checkFromRow, itineraryFromRow, legFromRow, travelerFromRow, tripFromRow, tripItemFromRow } from './mappers';

export interface TripBundle {
  trip: Trip;
  travelers: Traveler[];
  legs: Leg[];
  itinerary: ItineraryItem[];
  /** Includes soft-deleted items. */
  items: TripItem[];
  checks: Check[];
}

/** Everything about one trip in a single batch. */
export async function loadTripBundle(db: D1Database, tripId: string): Promise<TripBundle | null> {
  const [trip, travelers, legs, itinerary, items, checks] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM trips WHERE id = ?').bind(tripId),
    db.prepare('SELECT * FROM travelers WHERE trip_id = ? ORDER BY sort, rowid').bind(tripId),
    db.prepare('SELECT * FROM legs WHERE trip_id = ? ORDER BY sort').bind(tripId),
    db.prepare('SELECT * FROM itinerary_items WHERE trip_id = ? ORDER BY created_at, rowid').bind(tripId),
    db.prepare('SELECT * FROM trip_items WHERE trip_id = ? ORDER BY sort, created_at, rowid').bind(tripId),
    db
      .prepare('SELECT c.* FROM checks c JOIN trip_items i ON i.id = c.trip_item_id WHERE i.trip_id = ?')
      .bind(tripId),
  ]);
  const row = trip.results[0];
  if (!row) return null;
  return {
    trip: tripFromRow(row),
    travelers: travelers.results.map(travelerFromRow),
    legs: legs.results.map(legFromRow),
    itinerary: itinerary.results.map(itineraryFromRow),
    items: items.results.map(tripItemFromRow),
    checks: checks.results.map(checkFromRow),
  };
}

/** One batch for the trips list: all trips, their flights (enough to pick a theme) and traveler counts. */
export async function listTripsForSummary(
  db: D1Database,
): Promise<{ trips: Trip[]; itinerary: ItineraryItem[]; travelerCounts: Record<string, number> }> {
  const [trips, flights, counts] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM trips ORDER BY start_date, created_at'),
    db.prepare("SELECT * FROM itinerary_items WHERE type = 'flight'"),
    db.prepare('SELECT trip_id, COUNT(*) AS n FROM travelers GROUP BY trip_id'),
  ]);
  const travelerCounts: Record<string, number> = {};
  for (const r of counts.results) travelerCounts[String(r.trip_id)] = Number(r.n);
  return {
    trips: trips.results.map(tripFromRow),
    itinerary: flights.results.map(itineraryFromRow),
    travelerCounts,
  };
}

const TRIP_COLUMNS: ColumnMap<Omit<Trip, 'id' | 'createdAt' | 'updatedAt'>> = {
  name: ['name'],
  startDate: ['start_date'],
  endDate: ['end_date'],
  destinations: ['destinations', json],
  homeCountry: ['home_country'],
  tags: ['tags', json],
  theme: ['theme'],
  moduleOverrides: ['module_overrides', json],
};

const ITINERARY_COLUMNS: ColumnMap<Omit<ItineraryItem, 'id' | 'tripId'>> = {
  type: ['type'],
  title: ['title'],
  startAt: ['start_at'],
  endAt: ['end_at'],
  startTz: ['start_tz'],
  endTz: ['end_tz'],
  fromPlace: ['from_place'],
  toPlace: ['to_place'],
  fromCountry: ['from_country'],
  toCountry: ['to_country'],
  address: ['address'],
  vendor: ['vendor'],
  confirmation: ['confirmation'],
  travelerIds: ['traveler_ids', (v) => (v === null ? null : json(v))],
  hasKitchen: ['has_kitchen', toDbOrNull],
  note: ['note'],
  externalRef: ['external_ref'],
  imageUrl: ['image_url'],
  phone: ['phone'],
  website: ['website'],
};

const TRIP_ITEM_COLUMNS: ColumnMap<Omit<TripItem, 'id' | 'tripId'>> = {
  legId: ['leg_id'],
  sourceModuleId: ['source_module_id'],
  sourceItemId: ['source_item_id'],
  name: ['name'],
  category: ['category'],
  kind: ['kind'],
  per: ['per'],
  visibility: ['visibility'],
  qty: ['qty', json],
  phase: ['phase'],
  noReturn: ['no_return', toDb],
  note: ['note'],
  assigneeId: ['assignee_id'],
  toBuy: ['to_buy', toDb],
  undecided: ['undecided', toDb],
  skip: ['skip', toDb],
  edited: ['edited', toDb],
  stale: ['stale', toDb],
  sort: ['sort'],
  deletedAt: ['deleted_at'],
};

/** Trips carry their own createdAt/updatedAt, so no separate `now`. */
export function insertTripStmt(db: D1Database, t: Trip): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO trips (id, name, start_date, end_date, destinations, home_country, tags, theme, module_overrides, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      t.id,
      t.name,
      t.startDate,
      t.endDate,
      json(t.destinations),
      t.homeCountry,
      json(t.tags),
      t.theme,
      json(t.moduleOverrides),
      t.createdAt,
      t.updatedAt,
    );
}

export function updateTripStmt(
  db: D1Database,
  id: string,
  patch: Partial<Omit<Trip, 'id' | 'createdAt' | 'updatedAt'>>,
  now: string,
): D1PreparedStatement {
  return updateStmt(db, 'trips', id, patch, TRIP_COLUMNS, { updated_at: now });
}

export function insertTravelerStmt(db: D1Database, t: Traveler): D1PreparedStatement {
  return db
    .prepare('INSERT INTO travelers (id, trip_id, name, owner_id, sort) VALUES (?, ?, ?, ?, ?)')
    .bind(t.id, t.tripId, t.name, t.ownerId, t.sort);
}

export function insertLegStmt(db: D1Database, l: Leg): D1PreparedStatement {
  return db
    .prepare('INSERT INTO legs (id, trip_id, kind, name, sort) VALUES (?, ?, ?, ?, ?)')
    .bind(l.id, l.tripId, l.kind, l.name, l.sort);
}

export function insertItineraryStmt(db: D1Database, it: ItineraryItem, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO itinerary_items (id, trip_id, type, title, start_at, end_at, start_tz, end_tz, from_place, to_place,
         from_country, to_country, address, vendor, confirmation, traveler_ids, has_kitchen, note, external_ref,
         image_url, phone, website, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      it.id,
      it.tripId,
      it.type,
      it.title,
      it.startAt,
      it.endAt,
      it.startTz,
      it.endTz,
      it.fromPlace,
      it.toPlace,
      it.fromCountry,
      it.toCountry,
      it.address,
      it.vendor,
      it.confirmation,
      it.travelerIds === null ? null : json(it.travelerIds),
      toDbOrNull(it.hasKitchen),
      it.note,
      it.externalRef,
      it.imageUrl,
      it.phone,
      it.website,
      now,
      now,
    );
}

export function updateItineraryStmt(
  db: D1Database,
  id: string,
  patch: Partial<Omit<ItineraryItem, 'id' | 'tripId'>>,
  now: string,
): D1PreparedStatement {
  return updateStmt(db, 'itinerary_items', id, patch, ITINERARY_COLUMNS, { updated_at: now });
}

export function insertTripItemStmt(db: D1Database, it: TripItem, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO trip_items (id, trip_id, leg_id, source_module_id, source_item_id, name, category, kind, per, visibility,
         qty, phase, no_return, note, assignee_id, to_buy, undecided, skip, edited, stale, sort, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      it.id,
      it.tripId,
      it.legId,
      it.sourceModuleId,
      it.sourceItemId,
      it.name,
      it.category,
      it.kind,
      it.per,
      it.visibility,
      json(it.qty),
      it.phase,
      toDb(it.noReturn),
      it.note,
      it.assigneeId,
      toDb(it.toBuy),
      toDb(it.undecided),
      toDb(it.skip),
      toDb(it.edited),
      toDb(it.stale),
      it.sort,
      now,
      now,
      it.deletedAt,
    );
}

export function updateTripItemStmt(
  db: D1Database,
  id: string,
  patch: Partial<Omit<TripItem, 'id' | 'tripId'>>,
  now: string,
): D1PreparedStatement {
  return updateStmt(db, 'trip_items', id, patch, TRIP_ITEM_COLUMNS, { updated_at: now });
}

/** Children before parents, so the batch never depends on ON DELETE behaviour. */
export function deleteTripStmts(db: D1Database, tripId: string): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM checks WHERE trip_item_id IN (SELECT id FROM trip_items WHERE trip_id = ?)').bind(tripId),
    db.prepare('DELETE FROM trip_items WHERE trip_id = ?').bind(tripId),
    db.prepare('DELETE FROM itinerary_items WHERE trip_id = ?').bind(tripId),
    db.prepare('DELETE FROM legs WHERE trip_id = ?').bind(tripId),
    db.prepare('DELETE FROM travelers WHERE trip_id = ?').bind(tripId),
    db.prepare('DELETE FROM trips WHERE id = ?').bind(tripId),
  ];
}

export async function findTrip(db: D1Database, id: string): Promise<Trip | null> {
  const row = await db.prepare('SELECT * FROM trips WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return row ? tripFromRow(row) : null;
}

export async function findItinerary(db: D1Database, id: string): Promise<ItineraryItem | null> {
  const row = await db.prepare('SELECT * FROM itinerary_items WHERE id = ?').bind(id).first<Record<string, unknown>>();
  return row ? itineraryFromRow(row) : null;
}

export function updateTravelerStmt(db: D1Database, t: Traveler): D1PreparedStatement {
  return db
    .prepare('UPDATE travelers SET name = ?, owner_id = ?, sort = ? WHERE id = ?')
    .bind(t.name, t.ownerId, t.sort, t.id);
}

/** Removing a traveler also drops their checks and unassigns anything they were bringing. */
export function deleteTravelerStmts(db: D1Database, travelerId: string): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM checks WHERE traveler_key = ?').bind(travelerId),
    db.prepare('UPDATE trip_items SET assignee_id = NULL WHERE assignee_id = ?').bind(travelerId),
    db.prepare('DELETE FROM travelers WHERE id = ?').bind(travelerId),
  ];
}

/** Every given owner id must exist; returns false if any is unknown. */
export async function ownersExist(db: D1Database, ownerIds: string[]): Promise<boolean> {
  const unique = [...new Set(ownerIds)];
  if (unique.length === 0) return true;
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM owners WHERE id IN (${unique.map(() => '?').join(', ')})`)
    .bind(...unique)
    .first<{ n: number }>();
  return (row?.n ?? 0) === unique.length;
}

/** An item (live or soft-deleted) with its trip's legs and travelers, in one batch. */
export async function loadItemContext(
  db: D1Database,
  itemId: string,
): Promise<{ item: TripItem | null; legs: Leg[]; travelers: Traveler[] }> {
  const tripOfItem = '(SELECT trip_id FROM trip_items WHERE id = ?)';
  const [item, legs, travelers] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM trip_items WHERE id = ?').bind(itemId),
    db.prepare(`SELECT * FROM legs WHERE trip_id = ${tripOfItem} ORDER BY sort`).bind(itemId),
    db.prepare(`SELECT * FROM travelers WHERE trip_id = ${tripOfItem} ORDER BY sort, rowid`).bind(itemId),
  ]);
  const row = item.results[0];
  return {
    item: row ? tripItemFromRow(row) : null,
    legs: legs.results.map(legFromRow),
    travelers: travelers.results.map(travelerFromRow),
  };
}

/** A trip's legs and how many items it has, in one batch (null when the trip doesn't exist). */
export async function loadTripShell(
  db: D1Database,
  tripId: string,
): Promise<{ legs: Leg[]; itemCount: number } | null> {
  const [trip, legs, count] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT id FROM trips WHERE id = ?').bind(tripId),
    db.prepare('SELECT * FROM legs WHERE trip_id = ? ORDER BY sort').bind(tripId),
    db.prepare('SELECT COUNT(*) AS n FROM trip_items WHERE trip_id = ?').bind(tripId),
  ]);
  if (!trip.results[0]) return null;
  return { legs: legs.results.map(legFromRow), itemCount: Number(count.results[0]?.n ?? 0) };
}

export function insertCheckStmt(db: D1Database, check: Check): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO checks (trip_item_id, traveler_key, leg_id, checked_by, checked_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (trip_item_id, traveler_key, leg_id) DO NOTHING`,
    )
    .bind(check.tripItemId, check.travelerKey, check.legId, check.checkedBy, check.checkedAt);
}

export function deleteCheckStmt(db: D1Database, tripItemId: string, travelerKey: string, legId: string): D1PreparedStatement {
  return db
    .prepare('DELETE FROM checks WHERE trip_item_id = ? AND traveler_key = ? AND leg_id = ?')
    .bind(tripItemId, travelerKey, legId);
}
