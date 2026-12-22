import { type RegenPlan, planRegeneration } from '../../shared/generate';
import { deriveFacts, moduleStates } from '../../shared/rules';
import type { Check, ItineraryItem, Leg, ModuleWithItems, Settings, Trip, TripItem } from '../../shared/types';
import { newId, runBatch } from '../db/core';
import { loadModules } from '../db/modules';
import { loadSettings } from '../db/settings';
import { insertTripItemStmt, loadTripBundle, updateTripItemStmt } from '../db/trips';

export interface RegenState {
  trip: Trip;
  legs: Leg[];
  itinerary: ItineraryItem[];
  items: TripItem[];
  checks: Check[];
}

/** Which items to add, remove or (un)mark stale, given the trip as it stands now. */
export function planFor(state: RegenState, modules: ModuleWithItems[], settings: Settings): RegenPlan {
  const facts = deriveFacts({ trip: state.trip, itinerary: state.itinerary, longFlightHours: settings.longFlightHours });
  const active = moduleStates(modules, facts, state.trip.moduleOverrides).filter((m) => m.active);
  return planRegeneration({
    legs: state.legs,
    modules,
    activeModuleIds: new Set(active.map((m) => m.id)),
    items: state.items,
    checkedItemIds: new Set(state.checks.map((c) => c.tripItemId)),
  });
}

/** Give planned additions their ids. */
export function materialize(plan: RegenPlan, tripId: string): TripItem[] {
  return plan.add.map((item) => ({ ...item, id: newId(), tripId }));
}

/** Re-apply module rules to a trip: three reads, one write batch. */
export async function regenerateTrip(db: D1Database, tripId: string, now: string): Promise<void> {
  const [bundle, modules, settings] = await Promise.all([loadTripBundle(db, tripId), loadModules(db), loadSettings(db)]);
  if (!bundle) return;
  const plan = planFor(bundle, modules, settings);
  await runBatch(db, [
    ...materialize(plan, tripId).map((item) => insertTripItemStmt(db, item, now)),
    ...plan.remove.map((id) => db.prepare('DELETE FROM trip_items WHERE id = ?').bind(id)),
    ...plan.markStale.map((id) => updateTripItemStmt(db, id, { stale: true }, now)),
    ...plan.unstale.map((id) => updateTripItemStmt(db, id, { stale: false }, now)),
  ]);
}
