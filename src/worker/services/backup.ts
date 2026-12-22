import type { ExportDoc } from '../../shared/schemas';
import { runBatch } from '../db/core';
import {
  checkFromRow,
  itineraryFromRow,
  legFromRow,
  moduleFromRow,
  moduleItemFromRow,
  travelerFromRow,
  tripFromRow,
  tripItemFromRow,
} from '../db/mappers';
import { insertModuleItemStmt, insertModuleStmt, setModuleDeletedStmt, setModuleItemDeletedStmt } from '../db/modules';
import { putSettingsStmts, settingsFromRows } from '../db/settings';
import {
  insertCheckStmt,
  insertItineraryStmt,
  insertLegStmt,
  insertTravelerStmt,
  insertTripItemStmt,
  insertTripStmt,
} from '../db/trips';
import { badRequest } from '../http';

type Row = Record<string, unknown>;
const deletedAtOf = (r: Row): string | null => (r.deleted_at === null || r.deleted_at === undefined ? null : String(r.deleted_at));

/** Everything in one batch, in a stable order so an export → import → export round trip is identical. */
export async function exportAll(db: D1Database, now: string): Promise<ExportDoc> {
  const [owners, modules, moduleItems, trips, travelers, legs, itinerary, items, checks, settings] = await db.batch<Row>([
    db.prepare('SELECT id, name FROM owners ORDER BY created_at, rowid'),
    db.prepare('SELECT * FROM modules ORDER BY sort, created_at, rowid'),
    db.prepare('SELECT * FROM module_items ORDER BY sort, created_at, rowid'),
    db.prepare('SELECT * FROM trips ORDER BY start_date, created_at, rowid'),
    db.prepare('SELECT * FROM travelers ORDER BY sort, rowid'),
    db.prepare('SELECT * FROM legs ORDER BY sort, rowid'),
    db.prepare('SELECT * FROM itinerary_items ORDER BY created_at, rowid'),
    db.prepare('SELECT * FROM trip_items ORDER BY sort, created_at, rowid'),
    db.prepare('SELECT * FROM checks ORDER BY trip_item_id, traveler_key, leg_id'),
    db.prepare('SELECT key, value FROM settings'),
  ]);
  const allItems = items.results.map(tripItemFromRow);
  const allChecks = checks.results.map(checkFromRow);
  return {
    app: 'trippack',
    version: 1,
    exportedAt: now,
    settings: settingsFromRows(settings.results),
    owners: owners.results.map((o) => ({ id: String(o.id), name: String(o.name) })),
    modules: modules.results.map((m) => ({
      ...moduleFromRow(m),
      deletedAt: deletedAtOf(m),
      items: moduleItems.results
        .filter((i) => i.module_id === m.id)
        .map((i) => ({ ...moduleItemFromRow(i), deletedAt: deletedAtOf(i) })),
    })),
    trips: trips.results.map((row) => {
      const trip = tripFromRow(row);
      const tripItems = allItems.filter((i) => i.tripId === trip.id);
      const itemIds = new Set(tripItems.map((i) => i.id));
      return {
        trip,
        travelers: travelers.results.map(travelerFromRow).filter((t) => t.tripId === trip.id),
        legs: legs.results.map(legFromRow).filter((l) => l.tripId === trip.id),
        itinerary: itinerary.results.map(itineraryFromRow).filter((i) => i.tripId === trip.id),
        items: tripItems,
        checks: allChecks.filter((c) => itemIds.has(c.tripItemId)),
      };
    }),
  };
}

/** The first broken reference, described for a person, or null when the file hangs together. */
function brokenReference(doc: ExportDoc): string | null {
  for (const m of doc.modules) {
    if (m.items.some((i) => i.moduleId !== m.id)) return `模块「${m.name}」里有不属于它的东西`;
  }
  for (const { trip, travelers, legs, itinerary, items, checks } of doc.trips) {
    const label = `行程「${trip.name}」`;
    const belongs = [...travelers, ...legs, ...itinerary, ...items].every((x) => x.tripId === trip.id);
    if (!belongs) return `${label}的数据对不上`;
    const legIds = new Set(legs.map((l) => l.id));
    const travelerIds = new Set(travelers.map((t) => t.id));
    const itemIds = new Set(items.map((i) => i.id));
    for (const item of items) {
      if (!legIds.has(item.legId)) return `${label}里「${item.name}」所在的段不存在`;
      if (item.assigneeId !== null && !travelerIds.has(item.assigneeId)) return `${label}里「${item.name}」分给了不存在的人`;
    }
    if (checks.some((c) => !itemIds.has(c.tripItemId) || !legIds.has(c.legId))) return `${label}的勾选记录对不上`;
  }
  return null;
}

/** Replace modules, trips and settings in one atomic batch; owners and passkeys are never touched. */
export async function importAll(db: D1Database, doc: ExportDoc, now: string): Promise<{ modules: number; trips: number }> {
  const broken = brokenReference(doc);
  if (broken) throw badRequest(`备份文件内容不完整：${broken}`);

  const { results: owners } = await db.prepare('SELECT id, name FROM owners').all<{ id: string; name: string }>();
  const known = new Set(owners.map((o) => o.id));
  const mapOwner = (ownerId: string | null): string | null => {
    if (ownerId === null || known.has(ownerId)) return ownerId;
    const name = doc.owners.find((o) => o.id === ownerId)?.name;
    return owners.find((o) => o.name === name)?.id ?? null;
  };

  const stmts: D1PreparedStatement[] = [
    'DELETE FROM checks',
    'DELETE FROM trip_items',
    'DELETE FROM itinerary_items',
    'DELETE FROM legs',
    'DELETE FROM travelers',
    'DELETE FROM trips',
    'DELETE FROM module_items',
    'DELETE FROM modules',
    'DELETE FROM settings',
  ].map((sql) => db.prepare(sql));
  stmts.push(...putSettingsStmts(db, doc.settings));

  for (const { items, deletedAt, ...module } of doc.modules) {
    stmts.push(insertModuleStmt(db, module, now));
    if (deletedAt) stmts.push(setModuleDeletedStmt(db, module.id, deletedAt));
    for (const { deletedAt: itemDeletedAt, ...item } of items) {
      stmts.push(insertModuleItemStmt(db, item, now));
      if (itemDeletedAt) stmts.push(setModuleItemDeletedStmt(db, item.id, itemDeletedAt));
    }
  }
  for (const t of doc.trips) {
    stmts.push(
      insertTripStmt(db, t.trip),
      ...t.travelers.map((x) => insertTravelerStmt(db, { ...x, ownerId: mapOwner(x.ownerId) })),
      ...t.legs.map((l) => insertLegStmt(db, l)),
      ...t.itinerary.map((i) => insertItineraryStmt(db, i, now)),
      ...t.items.map((i) => insertTripItemStmt(db, i, now)),
      ...t.checks.map((c) => insertCheckStmt(db, c)),
    );
  }

  try {
    await runBatch(db, stmts);
  } catch {
    // D1 rolls the whole batch back, deletes included.
    throw badRequest('导入失败，数据没有改动');
  }
  return { modules: doc.modules.length, trips: doc.trips.length };
}
