import { appliesTo } from '../../shared/generate';
import type { Check, TripItem } from '../../shared/types';
import { runBatch } from '../db/core';
import { loadModules } from '../db/modules';
import { loadSettings } from '../db/settings';
import { deleteTripStmts, insertCheckStmt } from '../db/trips';
import { type BuiltTrip, type NewItinerary, buildTrip, tripInsertStatements } from './trips';

export const SAMPLE_IDS = { ski: 'sample-ski', home: 'sample-home', default: 'sample-default' } as const;

const itinerary = (partial: Partial<NewItinerary> & Pick<NewItinerary, 'type'>): NewItinerary => ({
  title: '',
  startAt: null,
  endAt: null,
  startTz: null,
  endTz: null,
  fromPlace: '',
  toPlace: '',
  fromCountry: null,
  toCountry: null,
  address: '',
  vendor: '',
  confirmation: '',
  hasKitchen: null,
  note: '',
  externalRef: null,
  imageUrl: null,
  phone: '',
  website: '',
  ...partial,
});

function edit(built: BuiltTrip, name: string, patch: Partial<TripItem>): void {
  const item = built.items.find((i) => i.name === name);
  if (item) Object.assign(item, patch, { edited: true });
}

/** Check the first `share` of what `travelerId` packs on the way out. */
function checkShare(built: BuiltTrip, travelerId: string, share: number, ownerId: string, now: string): Check[] {
  const outbound = built.legs.find((l) => l.kind === 'outbound')!.id;
  const mine = built.items
    .filter((i) => i.kind === 'pack' && i.phase === 'outbound' && !i.toBuy && !i.skip)
    .filter((i) => appliesTo(i, built.travelers).some((k) => k === '*' || k === travelerId))
    .sort((a, b) => a.sort - b.sort);
  return mine.slice(0, Math.round(mine.length * share)).map((i) => ({
    tripItemId: i.id,
    travelerKey: i.per === 'group' ? '*' : travelerId,
    legId: outbound,
    checkedBy: ownerId,
    checkedAt: now,
  }));
}

/** Three realistic trips (ski / home / a past work trip) for screenshots; rebuilt from scratch on every call. */
export async function createSampleData(
  db: D1Database,
  ownerId: string,
  now: Date,
): Promise<{ ski: string; home: string; default: string }> {
  const nowIso = now.toISOString();
  const [settings, modules] = await Promise.all([loadSettings(db), loadModules(db)]);
  const ctx = { settings, modules };
  const day = (offset: number) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset)).toISOString().slice(0, 10);
  const andy = { name: 'Andy', ownerId };
  const base = { theme: null, moduleOverrides: {} };

  const ski = buildTrip(
    {
      ...base,
      name: 'Colorado 滑雪',
      startDate: day(20),
      endDate: day(30),
      destinations: [{ city: 'Denver', country: 'US' }],
      tags: ['滑雪', '火锅'],
      travelers: [andy, { name: 'Mia' }, { name: 'Leo' }],
    },
    ctx,
    nowIso,
    {
      id: SAMPLE_IDS.ski,
      itinerary: [
        itinerary({
          type: 'flight',
          title: 'UA 1234',
          fromPlace: 'JFK',
          toPlace: 'DEN',
          fromCountry: 'US',
          toCountry: 'US',
          startAt: `${day(20)}T08:00:00-05:00`,
          endAt: `${day(20)}T10:30:00-07:00`,
          startTz: 'America/New_York',
          endTz: 'America/Denver',
          confirmation: 'K7Q2PX',
        }),
        itinerary({
          type: 'car',
          title: '租车',
          vendor: 'Hertz',
          fromPlace: 'DEN',
          startAt: `${day(20)}T11:30:00-07:00`,
          endAt: `${day(30)}T13:00:00-07:00`,
          startTz: 'America/Denver',
          endTz: 'America/Denver',
        }),
        itinerary({
          type: 'lodging',
          title: 'Breckenridge 小木屋',
          vendor: 'Airbnb',
          address: 'Breckenridge, CO',
          startAt: `${day(20)}T16:00:00-07:00`,
          endAt: `${day(30)}T10:00:00-07:00`,
          startTz: 'America/Denver',
          endTz: 'America/Denver',
        }),
      ],
    },
  );
  const andyOnSki = ski.travelers[0].id;
  edit(ski, '雪杖', { toBuy: true, undecided: true, note: '买一个短一点的？' });
  edit(ski, 'HDMI 线', { skip: true });
  edit(ski, '火锅底料', { assigneeId: ski.travelers[1].id });

  const home = buildTrip(
    {
      ...base,
      name: '回国 · 上海',
      startDate: day(60),
      endDate: day(80),
      destinations: [{ city: '上海', country: 'CN' }],
      tags: [],
      travelers: [andy],
    },
    ctx,
    nowIso,
    {
      id: SAMPLE_IDS.home,
      itinerary: [
        itinerary({
          type: 'flight',
          title: 'UA 857',
          fromPlace: 'JFK',
          toPlace: 'PVG',
          fromCountry: 'US',
          toCountry: 'CN',
          startAt: `${day(60)}T13:00:00-05:00`,
          endAt: `${day(61)}T17:30:00+08:00`,
          startTz: 'America/New_York',
          endTz: 'Asia/Shanghai',
        }),
      ],
    },
  );

  const past = buildTrip(
    {
      ...base,
      name: 'Seattle 出差',
      startDate: day(-40),
      endDate: day(-36),
      destinations: [{ city: 'Seattle', country: 'US' }],
      tags: ['工作'],
      travelers: [andy],
    },
    ctx,
    nowIso,
    {
      id: SAMPLE_IDS.default,
      itinerary: [
        itinerary({
          type: 'flight',
          title: 'AS 25',
          fromPlace: 'JFK',
          toPlace: 'SEA',
          fromCountry: 'US',
          toCountry: 'US',
          startAt: `${day(-40)}T08:00:00-05:00`,
          endAt: `${day(-40)}T11:00:00-08:00`,
          startTz: 'America/New_York',
          endTz: 'America/Los_Angeles',
        }),
        itinerary({ type: 'lodging', title: 'Hyatt Regency', vendor: 'Hyatt', address: 'Seattle, WA' }),
      ],
    },
  );

  const checks = [
    ...checkShare(ski, andyOnSki, 0.6, ownerId, nowIso),
    ...checkShare(home, home.travelers[0].id, 0.15, ownerId, nowIso),
    ...checkShare(past, past.travelers[0].id, 0.9, ownerId, nowIso),
  ];

  await runBatch(db, [
    ...Object.values(SAMPLE_IDS).flatMap((id) => deleteTripStmts(db, id)),
    ...[ski, home, past].flatMap((built) => tripInsertStatements(db, built, nowIso)),
    ...checks.map((c) => insertCheckStmt(db, c)),
  ]);
  return { ...SAMPLE_IDS };
}
