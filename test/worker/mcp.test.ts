import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { TripDetail } from '../../src/shared/api';
import { appliesTo } from '../../src/shared/generate';
import { type TestClient, countingD1, makeApp, ownerClient } from './helpers';

const app = makeApp();

/** POST /mcp the way an agent does: a Bearer token and a JSON body, no cookie and no x-trippack header. */
function mcp(token: string | null, body: unknown, extra: Record<string, string> = {}, bindings: Env = env) {
  return app.request(
    'http://localhost/mcp',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
      body: JSON.stringify(body),
    },
    bindings,
  );
}

let nextId = 1;
async function call(token: string, name: string, args: unknown, bindings: Env = env) {
  const res = await mcp(token, { jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } }, {}, bindings);
  expect(res.status).toBe(200);
  return res.json<any>();
}

/** A tool's text is the summary line, a blank line, then the data as JSON. */
const dataOf = (reply: any) => JSON.parse(reply.result.content[0].text.split('\n\n')[1]);

const countRows = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

async function connect(bindings: Partial<Env> = {}): Promise<{ andy: TestClient; token: string; tokenId: string }> {
  const andy = await ownerClient(app, bindings);
  const { id, token } = await (await andy.post('/api/tokens', { name: 't' })).json<{ id: string; token: string }>();
  return { andy, token, tokenId: id };
}

async function newTrip(andy: TestClient): Promise<string> {
  const res = await andy.post('/api/trips', {
    name: 'Colorado 滑雪',
    startDate: '2027-02-13',
    endDate: '2027-02-23',
    travelers: [{ name: 'Andy' }],
  });
  return (await res.json<TripDetail>()).trip.id;
}

describe('/mcp', () => {
  it('没有密钥、密钥错、撤销后都是 401；只有 cookie 也是 401', async () => {
    const { andy, token, tokenId } = await connect();
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    expect((await mcp(null, ping)).status).toBe(401);
    expect((await mcp('tpk_wrong', ping)).status).toBe(401);
    expect((await mcp(null, ping, { cookie: andy.cookie! })).status).toBe(401);
    expect((await mcp(token, ping)).status).toBe(200);
    await andy.del(`/api/tokens/${tokenId}`);
    expect((await mcp(token, ping)).status).toBe(401);
  });

  it('initialize 协商版本；不认识的版本用最新的；通知返回 202', async () => {
    const { token } = await connect();
    const init = (v: string) =>
      mcp(token, {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: v, capabilities: {}, clientInfo: { name: 't', version: '1' } },
      });
    expect((await (await init('2025-06-18')).json<any>()).result.protocolVersion).toBe('2025-06-18');
    expect((await (await init('1999-01-01')).json<any>()).result.protocolVersion).toBe('2025-11-25');
    expect((await mcp(token, { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
  });

  it('tools/list 列出 14 个工具，参数都是 object schema', async () => {
    const { token } = await connect();
    const { result } = await (await mcp(token, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json<any>();
    expect(result.tools.map((t: { name: string }) => t.name).sort()).toEqual([
      'add_items',
      'add_module_items',
      'create_trip',
      'get_module',
      'get_trip',
      'list_modules',
      'list_trips',
      'promote_item',
      'regenerate',
      'set_check',
      'update_item',
      'update_trip',
      'upsert_itinerary_item',
      'upsert_module',
    ]);
    for (const t of result.tools) expect(t.inputSchema.type).toBe('object');
  });

  it('create_trip 之后 get_trip 能读回来', async () => {
    const { token } = await connect();
    const created = await call(token, 'create_trip', {
      name: 'Colorado 滑雪',
      startDate: '2027-02-13',
      endDate: '2027-02-23',
      travelers: [{ name: 'Andy' }],
    });
    expect(created.result.content[0].text).toMatch(/^已新建行程「Colorado 滑雪」/);
    const tripId = dataOf(created).trip.id;
    expect((await call(token, 'get_trip', { trip_id: tripId })).result.content[0].text).toMatch(/^Colorado 滑雪（2027-02-13–2027-02-23）/);
  });

  it('get_trip 是精简版：去掉内部字段，勾选并进每一项（一趟真实行程超出 Claude 的工具输出上限）', async () => {
    const { andy, token } = await connect();
    const tripId = await newTrip(andy);
    const full = await andy.json<TripDetail>(`/api/trips/${tripId}`);
    expect(full.items.length).toBeGreaterThan(10);
    const andyId = full.travelers[0]!.id;
    const outbound = full.legs.find((l) => l.kind === 'outbound')!;
    const item = full.items.find((i) => i.sourceModuleId && appliesTo(i, full.travelers).length > 0)!;
    const who = item.per === 'group' ? '全队' : 'Andy';
    const moduleName = full.modules.find((m) => m.id === item.sourceModuleId)!.name;
    const travelerKey = appliesTo(item, full.travelers)[0];
    expect((await andy.put(`/api/items/${item.id}/check`, { travelerKey, legId: outbound.id, checked: true })).status).toBe(204);

    const reply = await call(token, 'get_trip', { trip_id: tripId });
    const d = dataOf(reply);
    expect(d).not.toHaveProperty('checks');
    expect(d.travelers).toEqual([{ id: andyId, name: 'Andy' }]);
    expect(d.legs).toContainEqual({ id: outbound.id, kind: 'outbound', name: outbound.name });
    const got = d.items.find((i: { id: string }) => i.id === item.id);
    expect(got).toMatchObject({ name: item.name, category: item.category, per: item.per, module: moduleName, checked: [`${who}·${outbound.name}`] });
    for (const k of ['tripId', 'legId', 'sourceModuleId', 'sourceItemId', 'visibility', 'sort', 'deletedAt', 'edited', 'stale'])
      expect(got).not.toHaveProperty(k);
    expect(reply.result.content[0].text.length).toBeLessThan(JSON.stringify(full).length / 2);

    expect(dataOf(await call(token, 'regenerate', { trip_id: tripId }))).not.toHaveProperty('checks');
  });

  it('upsert：同一个确认号导两次只有一条，第二次是更新', async () => {
    const { andy, token } = await connect();
    const tripId = await newTrip(andy);
    const item = {
      type: 'flight',
      title: 'UA 1234',
      vendor: 'United',
      confirmation: 'abc123',
      startAt: '2027-02-13T08:00:00-05:00',
      startTz: 'America/New_York',
    };
    const first = await call(token, 'upsert_itinerary_item', { trip_id: tripId, item });
    const second = await call(token, 'upsert_itinerary_item', {
      trip_id: tripId,
      item: { ...item, vendor: ' united ', confirmation: 'ABC123', title: 'UA 1234 改' },
    });
    expect(dataOf(first).action).toBe('created');
    expect(dataOf(second).action).toBe('updated');
    expect(await countRows(`SELECT COUNT(*) AS n FROM itinerary_items WHERE trip_id = '${tripId}'`)).toBe(1);
  });

  it('upsert：往返两段同一个确认号，是两条', async () => {
    const { andy, token } = await connect();
    const tripId = await newTrip(andy);
    const leg = { type: 'flight', vendor: 'United', confirmation: 'ABC123' };
    await call(token, 'upsert_itinerary_item', {
      trip_id: tripId,
      item: { ...leg, title: 'UA 1234', fromPlace: 'EWR 纽约', toPlace: 'DEN 丹佛' },
    });
    const back = await call(token, 'upsert_itinerary_item', {
      trip_id: tripId,
      item: { ...leg, title: 'UA 4321', fromPlace: 'DEN 丹佛', toPlace: 'EWR 纽约' },
    });
    const again = await call(token, 'upsert_itinerary_item', {
      trip_id: tripId,
      item: { ...leg, title: 'UA 4321', fromPlace: 'Denver (DEN)', toPlace: 'Newark (EWR)', note: '改签' },
    });
    expect(dataOf(back).action).toBe('created');
    expect(dataOf(again).action).toBe('updated');
    expect(await countRows(`SELECT COUNT(*) AS n FROM itinerary_items WHERE trip_id = '${tripId}'`)).toBe(2);
  });

  it('upsert 更新时，没给的字段不清掉', async () => {
    const { andy, token } = await connect();
    const tripId = await newTrip(andy);
    const stay = { type: 'lodging', title: 'Lodge', vendor: 'Airbnb', confirmation: 'HM1' };
    await call(token, 'upsert_itinerary_item', {
      trip_id: tripId,
      item: { ...stay, address: '1 Main St', hasKitchen: true, endAt: '2027-02-20T11:00:00-07:00' },
    });
    const updated = dataOf(
      await call(token, 'upsert_itinerary_item', { trip_id: tripId, item: { ...stay, endAt: '2027-02-21T11:00:00-07:00' } }),
    );
    expect(updated.action).toBe('updated');
    expect(updated.item).toMatchObject({ address: '1 Main St', hasKitchen: true, endAt: '2027-02-21T11:00:00-07:00' });
  });

  it('upsert 住宿：照片、电话、网站能写入，再次导入没给就保留', async () => {
    const { andy, token } = await connect();
    const tripId = await newTrip(andy);
    const stay = { type: 'lodging', title: 'Example Grand Hotel', vendor: 'Example', confirmation: 'ABC123XYZ' };
    const media = { imageUrl: 'https://img.example.com/a.jpg', phone: '+1 303-555-0100', website: 'https://www.example.com' };
    const first = dataOf(await call(token, 'upsert_itinerary_item', { trip_id: tripId, item: { ...stay, ...media } }));
    expect(first).toMatchObject({ action: 'created', item: media });
    const again = dataOf(await call(token, 'upsert_itinerary_item', { trip_id: tripId, item: { ...stay, note: '高层' } }));
    expect(again).toMatchObject({ action: 'updated', item: { ...media, note: '高层' } });
  });

  it('参数不对、超过 10 项都返回 isError，不写入', async () => {
    const { andy, token } = await connect();
    const tripId = await newTrip(andy);
    const bad = await call(token, 'add_items', {
      trip_id: tripId,
      items: Array.from({ length: 11 }, (_, i) => ({ name: `x${i}`, category: '其他' })),
    });
    expect(bad.result.isError).toBe(true);
    expect(bad.result.content[0].text).toMatch(/^参数不对：/);
    expect(await countRows(`SELECT COUNT(*) AS n FROM trip_items WHERE trip_id = '${tripId}' AND name LIKE 'x%'`)).toBe(0);
  });

  it('坏 JSON、不认识的方法和工具、接口报错：各自的错误', async () => {
    const { token } = await connect();
    const bad = await app.request(
      'http://localhost/mcp',
      { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: '{' },
      env,
    );
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ id: null, error: { code: -32700 } });
    expect((await (await mcp(token, { jsonrpc: '2.0', id: 3, method: 'nope' })).json<any>()).error.code).toBe(-32601);
    const noTool = { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'delete_trip', arguments: {} } };
    expect((await (await mcp(token, noTool)).json<any>()).error.code).toBe(-32602);
    const missing = await call(token, 'get_trip', { trip_id: 'nope' });
    expect(missing.result).toMatchObject({ isError: true, content: [{ text: '出错了：没有这趟行程' }] });
  });

  it('GET 返回 405', async () => {
    const { token } = await connect();
    const res = await app.request('http://localhost/mcp', { method: 'GET', headers: { authorization: `Bearer ${token}` } }, env);
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST');
  });

  it('D1 查询预算：add_items 10 项不超过 50 次', async () => {
    const counter = countingD1(env.DB);
    const { andy, token } = await connect({ DB: counter.db });
    const tripId = await newTrip(andy);
    counter.reset();
    const items = Array.from({ length: 10 }, (_, i) => ({ name: `x${i}`, category: '其他' }));
    const reply = await call(token, 'add_items', { trip_id: tripId, items }, { ...env, DB: counter.db });
    expect(reply.result.isError).toBeUndefined();
    expect(counter.count()).toBeLessThanOrEqual(50);
  });
});
