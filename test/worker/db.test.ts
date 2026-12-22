import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { Leg, Trip, TripItem } from '../../src/shared/types';
import { runBatch } from '../../src/worker/db/core';
import { loadModules, setModuleDeletedStmt } from '../../src/worker/db/modules';
import { loadSettings } from '../../src/worker/db/settings';
import { insertLegStmt, insertTripItemStmt, insertTripStmt, loadTripBundle } from '../../src/worker/db/trips';
import { seedModulesIfEmpty } from '../../src/worker/services/seed';

const NOW = '2026-12-11T00:00:00.000Z';

const trip: Trip = {
  id: 'trip-1',
  name: 'Colorado 滑雪',
  startDate: '2027-02-13',
  endDate: '2027-02-23',
  destinations: [{ city: 'Denver', country: 'US' }],
  homeCountry: 'US',
  tags: ['滑雪'],
  theme: null,
  moduleOverrides: { m1: 'off' },
  createdAt: NOW,
  updatedAt: NOW,
};
const leg: Leg = { id: 'leg-out', tripId: 'trip-1', kind: 'outbound', name: '出发', sort: 0 };
const item: TripItem = {
  id: 'item-1',
  tripId: 'trip-1',
  legId: 'leg-out',
  sourceModuleId: 'm1',
  sourceItemId: 't1',
  name: '面罩',
  category: '滑雪',
  kind: 'pack',
  per: 'each',
  visibility: 'public',
  qty: { type: 'fixed', n: 2 },
  phase: 'outbound',
  noReturn: false,
  note: '每人至少两个',
  assigneeId: null,
  toBuy: true,
  undecided: false,
  skip: false,
  edited: true,
  stale: false,
  sort: 6007,
  deletedAt: null,
};

describe('db', () => {
  it('迁移建好全部表', async () => {
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    expect(results.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        'owners',
        'passkeys',
        'sessions',
        'invites',
        'auth_challenges',
        'settings',
        'modules',
        'module_items',
        'trips',
        'travelers',
        'legs',
        'itinerary_items',
        'trip_items',
        'checks',
      ]),
    );
  });

  it('种子只种一次', async () => {
    expect(await seedModulesIfEmpty(env.DB, NOW)).toBe(true);
    expect(await seedModulesIfEmpty(env.DB, NOW)).toBe(false);
    const mods = await loadModules(env.DB);
    expect(mods).toHaveLength(13);
    expect(mods.reduce((n, m) => n + m.items.length, 0)).toBe(97);
    expect(mods[0].name).toBe('常备');
    expect(mods[0].items.find((i) => i.name === '内裤')?.qty).toEqual({ type: 'per_day', k: 0 });
  });

  it('模块全删光以后也不会重新种', async () => {
    await seedModulesIfEmpty(env.DB, NOW);
    await runBatch(
      env.DB,
      (await loadModules(env.DB)).map((m) => setModuleDeletedStmt(env.DB, m.id, NOW)),
    );
    expect(await seedModulesIfEmpty(env.DB, NOW)).toBe(false);
  });

  it('TripItem 写进去再读出来一模一样', async () => {
    await runBatch(env.DB, [insertTripStmt(env.DB, trip), insertLegStmt(env.DB, leg), insertTripItemStmt(env.DB, item, NOW)]);
    expect((await loadTripBundle(env.DB, trip.id))!.items).toEqual([item]);
  });

  it('设置的默认值', async () => {
    expect(await loadSettings(env.DB)).toEqual({ longFlightHours: 5, homeCountry: 'US' });
  });
});
