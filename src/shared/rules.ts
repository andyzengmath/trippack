import { normalizeName } from './categories';
import { tripDays } from './quantity';
import { durationHours } from './time';
import type { Condition, ItineraryItem, Module, ModuleOverride, Rule, Trip, TripModuleState } from './types';

export interface TripFacts {
  hasFlight: boolean;
  international: boolean;
  longFlight: boolean;
  hasCar: boolean;
  kitchen: boolean;
  countries: string[];
  tags: string[];
  days: number;
}

export interface FactsInput {
  trip: Pick<Trip, 'startDate' | 'endDate' | 'destinations' | 'homeCountry' | 'tags'>;
  itinerary: Pick<
    ItineraryItem,
    'type' | 'startAt' | 'endAt' | 'fromCountry' | 'toCountry' | 'hasKitchen' | 'vendor' | 'title'
  >[];
  longFlightHours: number;
}

const countryCode = (c: string | null | undefined): string | null => c?.trim().toUpperCase() || null;

export function defaultHasKitchen(vendor: string, title: string): boolean {
  return /airbnb|vrbo/i.test(`${vendor} ${title}`);
}

export function deriveFacts({ trip, itinerary, longFlightHours }: FactsInput): TripFacts {
  const home = countryCode(trip.homeCountry);
  const flights = itinerary.filter((i) => i.type === 'flight');

  const countries: string[] = [];
  const addCountry = (c: string | null | undefined) => {
    const code = countryCode(c);
    if (code && !countries.includes(code)) countries.push(code);
  };
  trip.destinations.forEach((d) => addCountry(d.country));
  flights.forEach((f) => addCountry(f.toCountry));

  const international =
    countries.some((c) => c !== home) ||
    flights.some((f) => [f.fromCountry, f.toCountry].some((c) => countryCode(c) !== null && countryCode(c) !== home));

  const longFlight = flights.some((f) => {
    const from = countryCode(f.fromCountry);
    const to = countryCode(f.toCountry);
    const crossesBorder = from !== null && to !== null && from !== to;
    const longEnough = f.startAt !== null && f.endAt !== null && durationHours(f.startAt, f.endAt) >= longFlightHours;
    return crossesBorder || longEnough;
  });

  const tags: string[] = [];
  for (const raw of trip.tags) {
    const tag = raw.trim();
    if (tag && !tags.some((t) => normalizeName(t) === normalizeName(tag))) tags.push(tag);
  }

  return {
    hasFlight: flights.length > 0,
    international,
    longFlight,
    hasCar: itinerary.some((i) => i.type === 'car'),
    kitchen: itinerary.some((i) => i.type === 'lodging' && (i.hasKitchen ?? defaultHasKitchen(i.vendor, i.title))),
    countries,
    tags,
    days: tripDays(trip.startDate, trip.endDate),
  };
}

function conditionHolds(c: Condition, f: TripFacts): boolean {
  switch (c.fact) {
    case 'always':
      return true;
    case 'has_flight':
      return f.hasFlight;
    case 'international':
      return f.international;
    case 'long_flight':
      return f.longFlight;
    case 'has_car':
      return f.hasCar;
    case 'kitchen':
      return f.kitchen;
    case 'country':
      return f.countries.includes(countryCode(c.value) ?? '');
    case 'tag':
      return f.tags.some((t) => normalizeName(t) === normalizeName(c.value));
    case 'min_days':
      return f.days >= c.value;
  }
}

/** A rule with no conditions never matches: such modules are switched on by hand. */
export function ruleMatches(rule: Rule, facts: TripFacts): boolean {
  if (rule.conditions.length === 0) return false;
  return rule.mode === 'all'
    ? rule.conditions.every((c) => conditionHolds(c, facts))
    : rule.conditions.some((c) => conditionHolds(c, facts));
}

export function moduleStates(
  modules: Pick<Module, 'id' | 'name' | 'rule'>[],
  facts: TripFacts,
  overrides: Record<string, ModuleOverride>,
): TripModuleState[] {
  return modules.map((m) => {
    const suggested = ruleMatches(m.rule, facts);
    const override = overrides[m.id] ?? null;
    return { id: m.id, name: m.name, suggested, override, active: override === null ? suggested : override === 'on' };
  });
}

let regionNames: Intl.DisplayNames | undefined;

export function countryName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(['zh-CN'], { type: 'region' });
    return regionNames.of(code.trim().toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

const FACT_LABEL = {
  always: '总是',
  has_flight: '有航班',
  international: '出国',
  long_flight: '长途飞行',
  has_car: '有租车',
  kitchen: '住处有厨房',
} as const;

function describeCondition(c: Condition): string {
  switch (c.fact) {
    case 'country':
      return `国家是${countryName(c.value)}`;
    case 'tag':
      return `标签含「${c.value}」`;
    case 'min_days':
      return `天数 ≥ ${c.value}`;
    default:
      return FACT_LABEL[c.fact];
  }
}

export function describeRule(rule: Rule): string {
  if (rule.conditions.length === 0) return '手动打开';
  return rule.conditions.map(describeCondition).join(rule.mode === 'all' ? ' 且 ' : ' 或 ');
}

/** Only modules the user switched away from the suggestion become overrides. */
export function diffOverrides(
  suggested: Record<string, boolean>,
  chosen: Record<string, boolean>,
): Record<string, ModuleOverride> {
  const overrides: Record<string, ModuleOverride> = {};
  for (const [id, on] of Object.entries(chosen)) {
    if ((suggested[id] ?? false) !== on) overrides[id] = on ? 'on' : 'off';
  }
  return overrides;
}
