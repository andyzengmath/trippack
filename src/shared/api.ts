import type { TripFacts } from './rules';
import type { Check, Destination, ItineraryItem, Leg, ThemeId, Traveler, Trip, TripItem, TripModuleState } from './types';

export interface AuthState {
  needsSetup: boolean;
  owner: { id: string; name: string } | null;
}

export interface OwnerInfo {
  id: string;
  name: string;
  isMe: boolean;
  passkeys: { id: string; deviceName: string; createdAt: string; lastUsedAt: string | null }[];
}

/** An agent's API token as listed in settings; the token itself is only returned when it is created. */
export interface ApiTokenInfo {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface TripDetail {
  trip: Trip;
  travelers: Traveler[];
  legs: Leg[];
  itinerary: ItineraryItem[];
  /** Soft-deleted items are left out. */
  items: TripItem[];
  checks: Check[];
  modules: TripModuleState[];
  facts: TripFacts;
  theme: ThemeId;
  days: number;
  /** The current owner's traveler id on this trip, if they are on it. */
  me: string | null;
}

export interface TripSummary {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  destinations: Destination[];
  tags: string[];
  theme: ThemeId;
  travelerCount: number;
}
