import type {
  Check,
  ItineraryItem,
  ItineraryType,
  Kind,
  Leg,
  Module,
  ModuleItem,
  ModuleOverride,
  Per,
  Phase,
  Qty,
  Rule,
  ThemeId,
  Traveler,
  Trip,
  TripItem,
  Visibility,
} from '../../shared/types';
import { fromDb, fromDbOrNull, parseJson } from './core';

type Row = Record<string, unknown>;

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const num = (v: unknown): number => Number(v ?? 0);

const MANUAL_RULE: Rule = { mode: 'any', conditions: [] };
const ONE: Qty = { type: 'fixed', n: 1 };

export function moduleFromRow(r: Row): Module {
  return {
    id: str(r.id),
    name: str(r.name),
    description: str(r.description),
    rule: parseJson(r.rule, MANUAL_RULE),
    defaultPer: r.default_per as Per,
    defaultVisibility: r.default_visibility as Visibility,
    customCategories: parseJson<string[]>(r.custom_categories, []),
    sort: num(r.sort),
  };
}

export function moduleItemFromRow(r: Row): ModuleItem {
  return {
    id: str(r.id),
    moduleId: str(r.module_id),
    name: str(r.name),
    category: str(r.category),
    kind: r.kind as Kind,
    per: strOrNull(r.per) as Per | null,
    visibility: strOrNull(r.visibility) as Visibility | null,
    qty: parseJson(r.qty, ONE),
    phase: r.phase as Phase,
    noReturn: fromDbOrNull(r.no_return),
    note: str(r.note),
    sort: num(r.sort),
  };
}

export function tripFromRow(r: Row): Trip {
  return {
    id: str(r.id),
    name: str(r.name),
    startDate: str(r.start_date),
    endDate: str(r.end_date),
    destinations: parseJson(r.destinations, []),
    homeCountry: str(r.home_country),
    tags: parseJson<string[]>(r.tags, []),
    theme: strOrNull(r.theme) as ThemeId | null,
    moduleOverrides: parseJson<Record<string, ModuleOverride>>(r.module_overrides, {}),
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

export function travelerFromRow(r: Row): Traveler {
  return {
    id: str(r.id),
    tripId: str(r.trip_id),
    name: str(r.name),
    ownerId: strOrNull(r.owner_id),
    sort: num(r.sort),
  };
}

export function legFromRow(r: Row): Leg {
  return {
    id: str(r.id),
    tripId: str(r.trip_id),
    kind: r.kind as Leg['kind'],
    name: str(r.name),
    sort: num(r.sort),
  };
}

export function itineraryFromRow(r: Row): ItineraryItem {
  return {
    id: str(r.id),
    tripId: str(r.trip_id),
    type: r.type as ItineraryType,
    title: str(r.title),
    startAt: strOrNull(r.start_at),
    endAt: strOrNull(r.end_at),
    startTz: strOrNull(r.start_tz),
    endTz: strOrNull(r.end_tz),
    fromPlace: str(r.from_place),
    toPlace: str(r.to_place),
    fromCountry: strOrNull(r.from_country),
    toCountry: strOrNull(r.to_country),
    address: str(r.address),
    vendor: str(r.vendor),
    confirmation: str(r.confirmation),
    travelerIds: parseJson<string[] | null>(r.traveler_ids, null),
    hasKitchen: fromDbOrNull(r.has_kitchen),
    note: str(r.note),
    externalRef: strOrNull(r.external_ref),
    imageUrl: strOrNull(r.image_url),
    phone: str(r.phone),
    website: str(r.website),
  };
}

export function tripItemFromRow(r: Row): TripItem {
  return {
    id: str(r.id),
    tripId: str(r.trip_id),
    legId: str(r.leg_id),
    sourceModuleId: strOrNull(r.source_module_id),
    sourceItemId: strOrNull(r.source_item_id),
    name: str(r.name),
    category: str(r.category),
    kind: r.kind as Kind,
    per: r.per as Per,
    visibility: r.visibility as Visibility,
    qty: parseJson(r.qty, ONE),
    phase: r.phase as Phase,
    noReturn: fromDb(r.no_return),
    note: str(r.note),
    assigneeId: strOrNull(r.assignee_id),
    toBuy: fromDb(r.to_buy),
    undecided: fromDb(r.undecided),
    skip: fromDb(r.skip),
    edited: fromDb(r.edited),
    stale: fromDb(r.stale),
    sort: num(r.sort),
    deletedAt: strOrNull(r.deleted_at),
  };
}

export function checkFromRow(r: Row): Check {
  return {
    tripItemId: str(r.trip_item_id),
    travelerKey: str(r.traveler_key),
    legId: str(r.leg_id),
    checkedBy: strOrNull(r.checked_by),
    checkedAt: str(r.checked_at),
  };
}
