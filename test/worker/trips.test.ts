import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { AuthState, TripDetail, TripSummary } from '../../src/shared/api';
import type { ModuleWithItems } from '../../src/shared/types';
import { type TestClient, client, countingD1, makeApp, ownerClient } from './helpers';

const app = makeApp();

const threePeopleSki = (me: string) => ({
  name: 'Colorado 滑雪',
  startDate: '2027-02-13',
  endDate: '2027-02-23',
  destinations: [{ city: 'Denver', country: 'US' }],
  tags: ['滑雪'],
  travelers: [{ name: 'Andy', ownerId: me }, { name: 'Mia' }, { name: 'Leo' }],
});

async function login(): Promise<{ api: TestClient; me: string }> {
  const api = await ownerClient(app);
  const me = (await api.json<AuthState>('/api/auth/state')).owner!.id;
  return { api, me };
}

async function createSki(api: TestClient, me: string, extra: object = {}): Promise<TripDetail> {
  const res = await api.post('/api/trips', { ...threePeopleSki(me), ...extra });
  expect(res.status).toBe(200);
  return res.json<TripDetail>();
}

/** The check endpoint arrives in Task 9; these tests only need a check row to exist. */
async function check(itemId: string, travelerKey: string, legId: string) {
  await env.DB.prepare('INSERT INTO checks (trip_item_id, traveler_key, leg_id, checked_by, checked_at) VALUES (?, ?, ?, ?, ?)')
    .bind(itemId, travelerKey, legId, 'test', '2027-01-01T00:00:00.000Z')
    .run();
}

const outLeg = (d: TripDetail) => d.legs.find((l) => l.kind === 'outbound')!.id;
const count = async (sql: string, ...args: unknown[]) =>
  (await env.DB.prepare(sql).bind(...args).first<{ n: number }>())!.n;

describe('trips api', () => {
  it('验收：3 人滑雪，加上 Airbnb 和租车', async () => {
    const { api, me } = await login();
    const t = await createSki(api, me);
    await api.post(`/api/trips/${t.trip.id}/itinerary`, { type: 'lodging', title: 'Breckenridge', vendor: 'Airbnb' });
    const d = await (await api.post(`/api/trips/${t.trip.id}/itinerary`, { type: 'car', vendor: 'Hertz' })).json<TripDetail>();
    const active = d.modules.filter((m) => m.active).map((m) => m.name);
    expect(active).toEqual(expect.arrayContaining(['常备', '滑雪装备', '滑雪·保暖保养', '做饭', '租车自驾']));
    expect(active).not.toContain('出国');
    const names = d.items.map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(['雪镜', '烧水壶', '过路费卡']));
    expect(names).not.toContain('护照');
    expect(d.items.find((i) => i.name === '内裤')!.qty).toEqual({ type: 'per_day', k: 0 });
    expect(d.days).toBe(11);
    expect(d.theme).toBe('ski');
    expect(d.me).toBe(d.travelers.find((x) => x.name === 'Andy')!.id);
  });

  it('加国际航班后，出国和长途飞行的东西出现；删航班后，没动过的消失、勾过的标 stale', async () => {
    const { api, me } = await login();
    const t = await createSki(api, me);
    const withFlight = await (
      await api.post(`/api/trips/${t.trip.id}/itinerary`, {
        type: 'flight',
        title: 'UA 857',
        fromPlace: 'JFK',
        toPlace: 'PVG',
        fromCountry: 'US',
        toCountry: 'CN',
      })
    ).json<TripDetail>();
    expect(withFlight.items.map((i) => i.name)).toEqual(expect.arrayContaining(['护照', 'U 型枕']));
    const passport = withFlight.items.find((i) => i.name === '护照')!;
    await check(passport.id, withFlight.me!, outLeg(withFlight));
    const flight = withFlight.itinerary.find((i) => i.type === 'flight')!;
    const after = await (await api.del(`/api/itinerary/${flight.id}`)).json<TripDetail>();
    expect(after.items.some((i) => i.name === 'U 型枕')).toBe(false);
    expect(after.items.find((i) => i.name === '护照')).toMatchObject({ stale: true });
  });

  it('新建时只记下手动改过的开关，之后加航班会自动带上"坐飞机"', async () => {
    const { api, me } = await login();
    const cook = (await api.json<ModuleWithItems[]>('/api/modules')).find((m) => m.name === '做饭')!;
    const t = await createSki(api, me, { moduleOverrides: { [cook.id]: 'on' } });
    expect(t.items.some((i) => i.name === '烧水壶')).toBe(true);
    expect(t.trip.moduleOverrides).toEqual({ [cook.id]: 'on' });
    expect(t.items.some((i) => i.name === '线上值机')).toBe(false);
    const d = await (
      await api.post(`/api/trips/${t.trip.id}/itinerary`, {
        type: 'flight',
        fromPlace: 'JFK',
        toPlace: 'DEN',
        fromCountry: 'US',
        toCountry: 'US',
      })
    ).json<TripDetail>();
    expect(d.items.some((i) => i.name === '线上值机')).toBe(true);
  });

  it('强制关掉滑雪装备再改回自动：没动过的删掉；恢复后不重复，勾过的那项不再是 stale', async () => {
    const { api, me } = await login();
    const t = await createSki(api, me);
    const ski = t.modules.find((m) => m.name === '滑雪装备')!;
    const gloves = t.items.find((i) => i.name === '手套')!;
    await check(gloves.id, t.me!, outLeg(t));

    const off = await (await api.put(`/api/trips/${t.trip.id}/modules/${ski.id}`, { state: 'off' })).json<TripDetail>();
    expect(off.items.some((i) => i.name === '雪镜')).toBe(false);
    expect(off.items.find((i) => i.name === '手套')).toMatchObject({ stale: true });
    expect(off.modules.find((m) => m.id === ski.id)).toMatchObject({ override: 'off', active: false, suggested: true });

    const auto = await (await api.put(`/api/trips/${t.trip.id}/modules/${ski.id}`, { state: 'auto' })).json<TripDetail>();
    expect(auto.items.some((i) => i.name === '雪镜')).toBe(true);
    expect(auto.items.filter((i) => i.name === '手套')).toHaveLength(1);
    expect(auto.items.find((i) => i.name === '手套')!.stale).toBe(false);
    expect(auto.trip.moduleOverrides).toEqual({});
    expect((await api.put(`/api/trips/${t.trip.id}/modules/nope`, { state: 'on' })).status).toBe(404);
  });

  it('结束日期早于出发日期被拒，数据不变', async () => {
    const { api, me } = await login();
    const bad = await api.post('/api/trips', { ...threePeopleSki(me), endDate: '2027-02-10' });
    expect([bad.status, (await bad.json<{ error: string }>()).error]).toEqual([400, '结束日期不能早于出发日期']);
    const t = await createSki(api, me);
    const patched = await api.patch(`/api/trips/${t.trip.id}`, { endDate: '2027-02-10' });
    expect([patched.status, (await patched.json<{ error: string }>()).error]).toEqual([400, '结束日期不能早于出发日期']);
    expect((await api.json<TripDetail>(`/api/trips/${t.trip.id}`)).trip.endDate).toBe('2027-02-23');
    expect((await api.post('/api/trips', { ...threePeopleSki(me), startDate: '2027-02-30' })).status).toBe(400);
  });

  it('出发和结束是同一天：天数是 1', async () => {
    const { api, me } = await login();
    const t = await createSki(api, me, { startDate: '2027-03-01', endDate: '2027-03-01' });
    expect(t.days).toBe(1);
  });

  it('住宿的照片、电话、网站：能存、能改、能清掉', async () => {
    const api = await ownerClient(app);
    const t = await (
      await api.post('/api/trips', { name: 'Denver', startDate: '2027-02-13', endDate: '2027-02-16', travelers: [{ name: 'Andy' }] })
    ).json<TripDetail>();
    const media = { imageUrl: 'https://img.example.com/a.jpg', phone: '+1 303-555-0100', website: 'https://www.example.com' };
    const added = await (
      await api.post(`/api/trips/${t.trip.id}/itinerary`, { type: 'lodging', title: 'Example Grand Hotel', ...media })
    ).json<TripDetail>();
    expect(added.itinerary[0]).toMatchObject(media);
    const { id } = added.itinerary[0];
    const patched = await (await api.patch(`/api/itinerary/${id}`, { imageUrl: null, phone: '+1 303-555-0199' })).json<TripDetail>();
    expect(patched.itinerary[0]).toMatchObject({ imageUrl: null, phone: '+1 303-555-0199', website: media.website });
    expect((await api.patch(`/api/itinerary/${id}`, { imageUrl: 'http://img.example.com/a.jpg' })).status).toBe(400);
  });

  it('行程项的时间没有偏移返回 400；结束早于开始返回 400', async () => {
    const { api, me } = await login();
    const t = await createSki(api, me);
    const url = `/api/trips/${t.trip.id}/itinerary`;
    expect((await api.post(url, { type: 'flight', startAt: '2027-02-13T13:00:00' })).status).toBe(400);
    expect(
      (await api.post(url, { type: 'flight', startAt: '2027-02-14T10:00:00-05:00', endAt: '2027-02-14T09:00:00-05:00' }))
        .status,
    ).toBe(400);
    const ok = await (await api.post(url, { type: 'flight', startAt: '2027-02-14T10:00:00-05:00' })).json<TripDetail>();
    const flight = ok.itinerary[0];
    expect((await api.patch(`/api/itinerary/${flight.id}`, { endAt: '2027-02-14T09:00:00-05:00' })).status).toBe(400);
    expect((await api.patch(`/api/itinerary/${flight.id}`, { startTz: 'Mars/Base' })).status).toBe(400);
  });

  it('移除同行的人：删掉他的勾，分给他的东西变成没人认领', async () => {
    const { api, me } = await login();
    const t = await createSki(api, me);
    const lin = t.travelers.find((x) => x.name === 'Mia')!;
    const goggles = t.items.find((i) => i.name === '雪镜')!;
    const plug = t.items.find((i) => i.name === '1 转多插座')!;
    await check(goggles.id, lin.id, outLeg(t));
    await env.DB.prepare('UPDATE trip_items SET assignee_id = ? WHERE id = ?').bind(lin.id, plug.id).run();
    const kept = t.travelers.filter((x) => x.id !== lin.id).map((x) => ({ id: x.id, name: x.name, ownerId: x.ownerId }));
    const d = await (await api.put(`/api/trips/${t.trip.id}/travelers`, [...kept, { name: 'Kai' }])).json<TripDetail>();
    expect(d.travelers.map((x) => x.name)).toEqual(['Andy', 'Leo', 'Kai']);
    expect(d.checks.some((c) => c.travelerKey === lin.id)).toBe(false);
    expect(d.items.find((i) => i.id === plug.id)!.assigneeId).toBeNull();
  });

  it('删除行程，连带清掉 item 和勾', async () => {
    const { api, me } = await login();
    const t = await createSki(api, me);
    await check(t.items[0].id, t.me!, outLeg(t));
    expect((await api.del(`/api/trips/${t.trip.id}`)).status).toBe(204);
    expect((await api.get(`/api/trips/${t.trip.id}`)).status).toBe(404);
    expect(await count('SELECT COUNT(*) AS n FROM trip_items WHERE trip_id = ?', t.trip.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM checks')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM travelers WHERE trip_id = ?', t.trip.id)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM legs WHERE trip_id = ?', t.trip.id)).toBe(0);
  });

  it('行程列表带主题', async () => {
    const { api, me } = await login();
    await createSki(api, me);
    await api.post('/api/trips', {
      name: '回国 · 上海',
      startDate: '2027-05-01',
      endDate: '2027-05-20',
      destinations: [{ city: '上海', country: 'CN' }],
      travelers: [{ name: 'Andy', ownerId: me }],
    });
    const list = await api.json<TripSummary[]>('/api/trips');
    expect(list.map((t) => [t.name, t.theme, t.travelerCount])).toEqual([
      ['Colorado 滑雪', 'ski', 3],
      ['回国 · 上海', 'home', 1],
    ]);
  });

  it('D1 查询预算：全模块的新建和读取都不超过 20 次', async () => {
    const counter = countingD1(env.DB);
    const api = await ownerClient(app, { DB: counter.db });
    const me = (await api.json<AuthState>('/api/auth/state')).owner!.id;
    const mods = await api.json<ModuleWithItems[]>('/api/modules');
    counter.reset();
    const res = await api.post('/api/trips', {
      ...threePeopleSki(me),
      moduleOverrides: Object.fromEntries(mods.map((m) => [m.id, 'on'])),
    });
    expect(res.status).toBe(200);
    const created = await res.json<TripDetail>();
    expect(created.items.length).toBeGreaterThan(90);
    expect(counter.count()).toBeLessThanOrEqual(20);
    counter.reset();
    expect((await api.get(`/api/trips/${created.trip.id}`)).status).toBe(200);
    expect(counter.count()).toBeLessThanOrEqual(20);
  });

  it('没登录访问 /api/trips 返回 401', async () => {
    expect((await client(app).get('/api/trips')).status).toBe(401);
    expect((await client(app).post('/api/trips', threePeopleSki('x'))).status).toBe(401);
  });
});
