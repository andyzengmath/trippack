import { isoToZonedLocal } from '../../shared/time';
import type { ItineraryItem } from '../../shared/types';
import { monthDay } from './format';

const DAY_MS = 86_400_000;
const WEEKDAYS = '日一二三四五六';
const ISO_OFFSET = /([+-])(\d{2}):(\d{2})$/;

export type StayStatus = { kind: 'tonight'; night: number; nights: number } | { kind: 'checkout' } | { kind: 'next' };
export interface FeaturedStay {
  stay: ItineraryItem;
  status: StayStatus;
}

/** A stay with both times set; the only kind that has nights or a place on the card. */
type TimedStay = ItineraryItem & { startAt: string; endAt: string };
const isTimed = (i: ItineraryItem): i is TimedStay => i.type === 'lodging' && i.startAt !== null && i.endAt !== null;

/** Wall-clock "YYYY-MM-DDTHH:mm" in the hotel's zone, or as written in the ISO string when the zone is unknown. */
const localOf = (iso: string, tz: string | null) => (tz ? isoToZonedLocal(iso, tz) : iso.slice(0, 16));
const dateOf = (iso: string, tz: string | null) => localOf(iso, tz).slice(0, 10);

/** Today's date at the hotel; without a zone, uses the offset `ref` was written with. */
function dateThere(now: Date, tz: string | null, ref: string): string {
  if (tz) return dateOf(now.toISOString(), tz);
  const m = ISO_OFFSET.exec(ref);
  const minutes = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  return new Date(now.getTime() + minutes * 60_000).toISOString().slice(0, 10);
}

/** Calendar days between two dates, so a daylight-saving switch doesn't change the count. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export function nightsOf(i: ItineraryItem): number | null {
  return isTimed(i) ? daysBetween(dateOf(i.startAt, i.startTz), dateOf(i.endAt, i.endTz)) : null;
}

/** "2/13 → 2/16 · 3 晚", or null when a time is missing. */
export function stayDates(i: ItineraryItem): string | null {
  if (!isTimed(i)) return null;
  const start = monthDay(dateOf(i.startAt, i.startTz));
  const nights = nightsOf(i)!;
  return nights > 0 ? `${start} → ${monthDay(dateOf(i.endAt, i.endTz))} · ${nights} 晚` : start;
}

/** A check-in or check-out in the hotel's own time: { day: "2/13 周六", time: "15:00" }. */
export function stayMoment(iso: string, tz: string | null): { day: string; time: string } {
  const [date, time] = localOf(iso, tz).split('T');
  return { day: `${monthDay(date)} 周${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}`, time };
}

/** The stay the trip page puts on top: the one you're in (the latest checked into), else the next one, else none. */
export function featuredStay(items: ItineraryItem[], now: Date): FeaturedStay | null {
  const byStart = items.filter(isTimed).sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const t = now.getTime();
  const current = byStart.findLast((i) => Date.parse(i.startAt) <= t && t < Date.parse(i.endAt));
  if (current) {
    if (dateThere(now, current.endTz, current.endAt) === dateOf(current.endAt, current.endTz)) {
      return { stay: current, status: { kind: 'checkout' } };
    }
    const night = daysBetween(dateOf(current.startAt, current.startTz), dateThere(now, current.startTz, current.startAt)) + 1;
    return { stay: current, status: { kind: 'tonight', night, nights: nightsOf(current)! } };
  }
  const next = byStart.find((i) => Date.parse(i.startAt) > t);
  return next ? { stay: next, status: { kind: 'next' } } : null;
}

/** Null without an address: a name alone can land on the wrong hotel. */
export function mapsUrl(stay: Pick<ItineraryItem, 'title' | 'vendor' | 'address'>, apple: boolean): string | null {
  if (!stay.address) return null;
  const name = stay.title || stay.vendor;
  if (!apple) {
    const query = [name, stay.address].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  return `https://maps.apple.com/?q=${encodeURIComponent(name || stay.address)}&address=${encodeURIComponent(stay.address)}`;
}

export function telUrl(phone: string): string | null {
  const dialed = phone.replace(/[^+\d]/g, '');
  return /\d/.test(dialed) ? `tel:${dialed}` : null;
}
