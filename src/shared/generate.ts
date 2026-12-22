import { defaultNoReturn, normalizeName } from './categories';
import type { Leg, Module, ModuleItem, ModuleWithItems, Traveler, TripItem } from './types';

/** A freshly generated item: flags are all false, assigneeId and deletedAt are null. */
export type NewTripItem = Omit<TripItem, 'id' | 'tripId'>;

export interface RegenInput {
  legs: Pick<Leg, 'id' | 'kind'>[];
  /** Live modules only; their items are live templates only. */
  modules: ModuleWithItems[];
  activeModuleIds: ReadonlySet<string>;
  /** Every item on the trip, soft-deleted ones included. */
  items: TripItem[];
  /** Items that carry at least one check. */
  checkedItemIds: ReadonlySet<string>;
}

export interface RegenPlan {
  add: NewTripItem[];
  remove: string[];
  markStale: string[];
  unstale: string[];
}

export function templateToTripItem(m: Module, t: ModuleItem, legId: string): NewTripItem {
  return {
    legId,
    sourceModuleId: m.id,
    sourceItemId: t.id,
    name: t.name,
    category: t.category,
    kind: t.kind,
    per: t.per ?? m.defaultPer,
    visibility: t.visibility ?? m.defaultVisibility,
    qty: t.qty,
    phase: t.phase,
    noReturn: t.noReturn ?? defaultNoReturn(t.category),
    note: t.note,
    assigneeId: null,
    toBuy: false,
    undecided: false,
    skip: false,
    edited: false,
    stale: false,
    sort: m.sort * 1000 + t.sort,
    deletedAt: null,
  };
}

const dedupeKey = (name: string, category: string) => `${normalizeName(name)}\u0000${category}`;

export function planRegeneration({ legs, modules, activeModuleIds, items, checkedItemIds }: RegenInput): RegenPlan {
  const liveModuleIds = new Set(modules.map((m) => m.id));
  const remove: string[] = [];
  const markStale: string[] = [];
  const unstale: string[] = [];

  for (const item of items) {
    if (item.deletedAt !== null || item.sourceModuleId === null) continue;
    const active = liveModuleIds.has(item.sourceModuleId) && activeModuleIds.has(item.sourceModuleId);
    if (active) {
      if (item.stale) unstale.push(item.id);
      continue;
    }
    const touched = item.edited || checkedItemIds.has(item.id);
    if (!touched) remove.push(item.id);
    else if (!item.stale) markStale.push(item.id);
  }

  // Dedupe only against items that survive this pass; an item removed now must not block its replacement.
  const removed = new Set(remove);
  const kept = items.filter((i) => !removed.has(i.id));
  const represented = new Set(kept.map((i) => i.sourceItemId).filter((id): id is string => id !== null));
  const seen = new Set(kept.map((i) => dedupeKey(i.name, i.category)));
  const legFor = {
    outbound: legs.find((l) => l.kind === 'outbound')?.id,
    return: legs.find((l) => l.kind === 'return')?.id,
  };

  const add: NewTripItem[] = [];
  const activeModules = modules.filter((m) => activeModuleIds.has(m.id)).sort((a, b) => a.sort - b.sort);
  for (const m of activeModules) {
    for (const t of [...m.items].sort((a, b) => a.sort - b.sort)) {
      const key = dedupeKey(t.name, t.category);
      const legId = legFor[t.phase];
      if (represented.has(t.id) || seen.has(key) || !legId) continue;
      seen.add(key);
      add.push(templateToTripItem(m, t, legId));
    }
  }

  return { add, remove, markStale, unstale };
}

/** group → ['*']; each + private → owner travelers only; each + public → everyone. */
export function appliesTo(
  item: Pick<TripItem, 'per' | 'visibility'>,
  travelers: Pick<Traveler, 'id' | 'ownerId'>[],
): string[] {
  if (item.per === 'group') return ['*'];
  const people = item.visibility === 'private' ? travelers.filter((t) => t.ownerId !== null) : travelers;
  return people.map((t) => t.id);
}
