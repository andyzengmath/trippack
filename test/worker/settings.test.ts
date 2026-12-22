import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { AuthState, TripDetail, TripSummary } from '../../src/shared/api';
import { client, countingD1, makeApp, ownerClient } from './helpers';

const app = makeApp();

describe('settings', () => {
  it('默认设置；阈值超出范围返回 400', async () => {
    const api = await ownerClient(app);
    expect(await api.json('/api/settings')).toEqual({ longFlightHours: 5, homeCountry: 'US' });
    expect((await api.patch('/api/settings', { longFlightHours: 0 })).status).toBe(400);
    expect((await api.patch('/api/settings', { longFlightHours: 25 })).status).toBe(400);
    expect((await api.patch('/api/settings', { homeCountry: 'cn' })).status).toBe(200);
    expect(await api.json('/api/settings')).toEqual({ longFlightHours: 5, homeCountry: 'CN' });
  });

  it('阈值改成 4 小时后重新套用：4.5 小时的国内航班也算长途', async () => {
    const api = await ownerClient(app);
    const me = (await api.json<AuthState>('/api/auth/state')).owner!.id;
    const t = await (
      await api.post('/api/trips', {
        name: 'Denver',
        startDate: '2027-02-13',
        endDate: '2027-02-16',
        destinations: [{ city: 'Denver', country: 'US' }],
        travelers: [{ name: 'Andy', ownerId: me }],
      })
    ).json<TripDetail>();
    const withFlight = await (
      await api.post(`/api/trips/${t.trip.id}/itinerary`, {
        type: 'flight',
        startAt: '2027-02-13T08:00:00-05:00',
        endAt: '2027-02-13T10:30:00-07:00',
        fromCountry: 'US',
        toCountry: 'US',
      })
    ).json<TripDetail>();
    expect(withFlight.modules.find((m) => m.name === '长途飞行')!.active).toBe(false);
    expect(withFlight.items.some((i) => i.name === 'U 型枕')).toBe(false);
    expect(await (await api.patch('/api/settings', { longFlightHours: 4 })).json()).toEqual({
      longFlightHours: 4,
      homeCountry: 'US',
    });
    const regen = await (await api.post(`/api/trips/${t.trip.id}/regenerate`)).json<TripDetail>();
    expect(regen.modules.find((m) => m.name === '长途飞行')!.active).toBe(true);
    expect(regen.items.some((i) => i.name === 'U 型枕')).toBe(true);
  });
});

describe('sample data', () => {
  it('样例数据：三趟、三种主题，可以反复生成；没有 DEV_MODE 返回 404', async () => {
    const counter = countingD1(env.DB);
    const api = await ownerClient(app, { DB: counter.db });
    counter.reset();
    const first = await api.post('/api/dev/sample-data');
    expect(first.status).toBe(200);
    expect(counter.count()).toBeLessThanOrEqual(20);
    const ids = await (await api.post('/api/dev/sample-data')).json<{ ski: string; home: string; default: string }>();
    const list = await api.json<TripSummary[]>('/api/trips');
    expect(list.map((t) => t.theme).sort()).toEqual(['default', 'home', 'ski']);

    const ski = await api.json<TripDetail>(`/api/trips/${ids.ski}`);
    expect(ski.travelers.map((x) => x.name)).toEqual(['Andy', 'Mia', 'Leo']);
    expect(ski.items.find((i) => i.name === '雪杖')).toMatchObject({ toBuy: true, undecided: true, note: '买一个短一点的？' });
    expect(ski.items.find((i) => i.name === 'HDMI 线')!.skip).toBe(true);
    const lin = ski.travelers.find((x) => x.name === 'Mia')!.id;
    expect(ski.items.find((i) => i.name === '火锅底料')!.assigneeId).toBe(lin);
    expect(ski.checks.length).toBeGreaterThan(10);
    const home = await api.json<TripDetail>(`/api/trips/${ids.home}`);
    expect(home.facts).toMatchObject({ international: true, longFlight: true });

    const prod = client(app, { cookie: api.cookie, env: { DEV_MODE: undefined } });
    expect((await prod.post('/api/dev/sample-data')).status).toBe(404);
  });
});
