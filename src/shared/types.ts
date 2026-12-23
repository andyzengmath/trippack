export type Per = 'each' | 'group';
export type Visibility = 'private' | 'public';
export type Kind = 'pack' | 'todo';
export type Phase = 'outbound' | 'return';
export type Qty = { type: 'fixed'; n: number } | { type: 'per_day'; k: number };
export type ThemeId = 'ski' | 'home' | 'default';
export type ModuleOverride = 'on' | 'off';

export type Condition =
  | { fact: 'always' | 'has_flight' | 'international' | 'long_flight' | 'has_car' | 'kitchen' }
  | { fact: 'country' | 'tag'; value: string }
  | { fact: 'min_days'; value: number };

/** An empty `conditions` list means the module can only be switched on by hand. */
export interface Rule {
  mode: 'all' | 'any';
  conditions: Condition[];
}

export interface Module {
  id: string;
  name: string;
  description: string;
  rule: Rule;
  defaultPer: Per;
  defaultVisibility: Visibility;
  customCategories: string[];
  sort: number;
}

export interface ModuleItem {
  id: string;
  moduleId: string;
  name: string;
  category: string;
  kind: Kind;
  /** null = use the module default */
  per: Per | null;
  /** null = use the module default */
  visibility: Visibility | null;
  qty: Qty;
  phase: Phase;
  /** null = use the category default */
  noReturn: boolean | null;
  note: string;
  sort: number;
}

export interface ModuleWithItems extends Module {
  items: ModuleItem[];
}

/** `country` is an ISO 3166-1 alpha-2 code in upper case. */
export interface Destination {
  city: string;
  country: string;
}

export interface Trip {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  endDate: string;
  destinations: Destination[];
  homeCountry: string;
  tags: string[];
  /** null = pick automatically */
  theme: ThemeId | null;
  moduleOverrides: Record<string, ModuleOverride>;
  createdAt: string;
  updatedAt: string;
}

export interface Traveler {
  id: string;
  tripId: string;
  name: string;
  ownerId: string | null;
  sort: number;
}

export interface Leg {
  id: string;
  tripId: string;
  kind: 'outbound' | 'move' | 'return';
  name: string;
  sort: number;
}

export type ItineraryType = 'flight' | 'lodging' | 'car' | 'train' | 'ticket' | 'other';

export interface ItineraryItem {
  id: string;
  tripId: string;
  type: ItineraryType;
  title: string;
  startAt: string | null;
  endAt: string | null;
  startTz: string | null;
  endTz: string | null;
  fromPlace: string;
  toPlace: string;
  fromCountry: string | null;
  toCountry: string | null;
  address: string;
  vendor: string;
  confirmation: string;
  /** null = everyone on the trip */
  travelerIds: string[] | null;
  hasKitchen: boolean | null;
  note: string;
  externalRef: string | null;
  /** Hotel photo, an https link; the UI shows it for lodging. */
  imageUrl: string | null;
  phone: string;
  website: string;
}

export interface TripItem {
  id: string;
  tripId: string;
  legId: string;
  /** null = added by hand; regeneration never removes it */
  sourceModuleId: string | null;
  /** Source template; also set on a manual item once it has been promoted into a module. */
  sourceItemId: string | null;
  name: string;
  category: string;
  kind: Kind;
  per: Per;
  visibility: Visibility;
  qty: Qty;
  phase: Phase;
  noReturn: boolean;
  note: string;
  assigneeId: string | null;
  toBuy: boolean;
  undecided: boolean;
  skip: boolean;
  edited: boolean;
  stale: boolean;
  sort: number;
  deletedAt: string | null;
}

/** `travelerKey` is a traveler id, or '*' for items the whole group shares. */
export interface Check {
  tripItemId: string;
  travelerKey: string;
  legId: string;
  checkedBy: string | null;
  checkedAt: string;
}

export interface Settings {
  longFlightHours: number;
  homeCountry: string;
}

export interface TripModuleState {
  id: string;
  name: string;
  suggested: boolean;
  override: ModuleOverride | null;
  active: boolean;
}
