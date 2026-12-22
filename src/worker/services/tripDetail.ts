import type { TripDetail } from '../../shared/api';
import { deriveFacts, moduleStates } from '../../shared/rules';
import { pickTheme } from '../../shared/themes';
import { loadModules } from '../db/modules';
import { loadSettings } from '../db/settings';
import { loadTripBundle } from '../db/trips';
import { notFound } from '../http';

export async function getTripDetail(db: D1Database, tripId: string, ownerId: string): Promise<TripDetail | null> {
  const [bundle, modules, settings] = await Promise.all([loadTripBundle(db, tripId), loadModules(db), loadSettings(db)]);
  if (!bundle) return null;
  const facts = deriveFacts({ trip: bundle.trip, itinerary: bundle.itinerary, longFlightHours: settings.longFlightHours });
  const items = bundle.items.filter((i) => i.deletedAt === null);
  const liveIds = new Set(items.map((i) => i.id));
  return {
    trip: bundle.trip,
    travelers: bundle.travelers,
    legs: bundle.legs,
    itinerary: bundle.itinerary,
    items,
    checks: bundle.checks.filter((c) => liveIds.has(c.tripItemId)),
    modules: moduleStates(modules, facts, bundle.trip.moduleOverrides),
    facts,
    theme: pickTheme(facts, bundle.trip.theme),
    days: facts.days,
    me: bundle.travelers.find((t) => t.ownerId === ownerId)?.id ?? null,
  };
}

export async function tripDetailOr404(db: D1Database, tripId: string, ownerId: string): Promise<TripDetail> {
  const detail = await getTripDetail(db, tripId, ownerId);
  if (!detail) throw notFound('没有这趟行程');
  return detail;
}
