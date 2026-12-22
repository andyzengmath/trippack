import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { AuthState, TripDetail } from '../../src/shared/api';
import type { ModuleItem, ModuleWithItems, TripItem } from '../../src/shared/types';
import { makeApp, ownerClient } from './helpers';

const app = makeApp();

async function setupTrip() {
  const api = await ownerClient(app);
  const owner = (await api.json<AuthState>('/api/auth/state')).owner!.id;
  const res = await api.post('/api/trips', {
    name: 'Colorado 滑雪',
    startDate: '2027-02-13',
    endDate: '2027-02-23',
    destinations: [{ city: 'Denver', country: 'US' }],
    tags: ['滑雪'],
    travelers: [{ name: 'Andy', ownerId: owner }, { name: 'Mia' }],
  });
  const t = await res.json<TripDetail>();
  return {
    api,
    owner,
    t,
    me: t.me!,
    out: t.legs.find((l) => l.kind === 'outbound')!.id,
    lin: t.travelers.find((x) => x.name === 'Mia')!.id,
    base: t.modules.find((m) => m.name === '常备')!,
  };
}

const byName = (d: TripDetail, name: string) => d.items.find((i) => i.name === name)!;
const countChecks = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM checks').first<{ n: number }>())!.n;
type Promoted = { item: TripItem; moduleItem: ModuleItem; created: boolean };

describe('trip items api', () => {
  it('手动加的 item，重新生成也不删', async () => {
    const { api, t, out } = await setupTrip();
    const res = await api.post(`/api/trips/${t.trip.id}/items`, { name: '车厘子', category: '食材' });
    expect(res.status).toBe(200);
    const item = await res.json<TripItem>();
    expect(item).toMatchObject({
      sourceModuleId: null,
      sourceItemId: null,
      noReturn: true,
      legId: out,
      per: 'each',
      visibility: 'private',
      kind: 'pack',
    });
    expect(item.sort).toBeGreaterThanOrEqual(1_000_000);
    const d = await (await api.post(`/api/trips/${t.trip.id}/regenerate`)).json<TripDetail>();
    expect(d.items.some((i) => i.id === item.id)).toBe(true);
  });

  it('改过的生成 item：模块关掉后保留，标 stale', async () => {
    const { api, t } = await setupTrip();
    const goggles = byName(t, '雪镜');
    const patched = await api.patch(`/api/items/${goggles.id}`, { note: '带黄色镜片' });
    expect(patched.status).toBe(200);
    expect((await patched.json<TripItem>()).edited).toBe(true);
    const ski = t.modules.find((m) => m.name === '滑雪装备')!;
    const off = await (await api.put(`/api/trips/${t.trip.id}/modules/${ski.id}`, { state: 'off' })).json<TripDetail>();
    expect(off.items.find((i) => i.id === goggles.id)).toMatchObject({ stale: true, note: '带黄色镜片' });
  });

  it('删除是软删除：重新生成不会复活，恢复后回来', async () => {
    const { api, t } = await setupTrip();
    const goggles = byName(t, '雪镜');
    expect((await api.del(`/api/items/${goggles.id}`)).status).toBe(204);
    expect((await api.json<TripDetail>(`/api/trips/${t.trip.id}`)).items.some((i) => i.id === goggles.id)).toBe(false);
    const regen = await (await api.post(`/api/trips/${t.trip.id}/regenerate`)).json<TripDetail>();
    expect(regen.items.some((i) => i.name === '雪镜')).toBe(false);
    expect((await api.del(`/api/items/${goggles.id}`)).status).toBe(404);
    const back = await api.post(`/api/items/${goggles.id}/restore`);
    expect(back.status).toBe(200);
    expect((await back.json<TripItem>()).deletedAt).toBeNull();
    expect((await api.json<TripDetail>(`/api/trips/${t.trip.id}`)).items.some((i) => i.id === goggles.id)).toBe(true);
  });

  it('打勾是幂等的', async () => {
    const { api, t, me, out } = await setupTrip();
    const goggles = byName(t, '雪镜');
    const body = { travelerKey: me, legId: out, checked: true };
    expect((await api.put(`/api/items/${goggles.id}/check`, body)).status).toBe(204);
    expect((await api.put(`/api/items/${goggles.id}/check`, body)).status).toBe(204);
    expect(await countChecks()).toBe(1);
    expect((await api.put(`/api/items/${goggles.id}/check`, { ...body, checked: false })).status).toBe(204);
    expect((await api.put(`/api/items/${goggles.id}/check`, { ...body, checked: false })).status).toBe(204);
    expect(await countChecks()).toBe(0);
  });

  it('打勾参数校验', async () => {
    const { api, owner, t, me, out, lin } = await setupTrip();
    const plug = byName(t, '1 转多插座'); // 全队一份
    const pants = byName(t, '内裤'); // 每人一份、私人
    const goggles = byName(t, '雪镜'); // 每人一份、公开
    const put = (id: string, travelerKey: string, legId = out) =>
      api.put(`/api/items/${id}/check`, { travelerKey, legId, checked: true });
    expect((await put(plug.id, me)).status).toBe(400);
    expect((await put(plug.id, '*')).status).toBe(204);
    expect((await put(pants.id, lin)).status).toBe(400);
    expect((await put(goggles.id, lin)).status).toBe(204);
    const other = await (
      await api.post('/api/trips', {
        name: '别的',
        startDate: '2027-04-01',
        endDate: '2027-04-02',
        travelers: [{ name: 'Andy', ownerId: owner }],
      })
    ).json<TripDetail>();
    expect((await put(goggles.id, me, other.legs[0].id)).status).toBe(400);
  });

  it('对已删除的 item 打勾，返回 404"这项已被删除"', async () => {
    const { api, t, me, out } = await setupTrip();
    const goggles = byName(t, '雪镜');
    await api.del(`/api/items/${goggles.id}`);
    const res = await api.put(`/api/items/${goggles.id}/check`, { travelerKey: me, legId: out, checked: true });
    expect([res.status, (await res.json<{ error: string }>()).error]).toEqual([404, '这项已被删除']);
    expect((await api.put('/api/items/nope/check', { travelerKey: me, legId: out, checked: true })).status).toBe(404);
  });

  it('分配：只有全队一份的东西能分给这趟的人', async () => {
    const { api, t, lin } = await setupTrip();
    const plug = byName(t, '1 转多插座');
    const assigned = await api.patch(`/api/items/${plug.id}`, { assigneeId: lin });
    expect(assigned.status).toBe(200);
    expect((await assigned.json<TripItem>()).assigneeId).toBe(lin);
    expect((await api.patch(`/api/items/${byName(t, '雪镜').id}`, { assigneeId: lin })).status).toBe(400);
    expect((await api.patch(`/api/items/${plug.id}`, { assigneeId: 'nobody' })).status).toBe(400);
  });

  it('验收：记进模块后，下一趟自动带上，这一趟不重复', async () => {
    const { api, owner, t, base } = await setupTrip();
    const manual = await (await api.post(`/api/trips/${t.trip.id}/items`, { name: 'HDMI 转接头', category: '电子' })).json<TripItem>();
    const res = await api.post(`/api/items/${manual.id}/promote`, { moduleId: base.id });
    expect(res.status).toBe(200);
    const promoted = await res.json<Promoted>();
    expect(promoted.created).toBe(true);
    expect(promoted.item).toMatchObject({ sourceModuleId: null, sourceItemId: promoted.moduleItem.id });
    expect(promoted.moduleItem).toMatchObject({
      name: 'HDMI 转接头',
      category: '电子',
      per: 'each',
      visibility: 'private',
      noReturn: false,
    });
    const next = await (
      await api.post('/api/trips', {
        name: '下一趟',
        startDate: '2027-04-01',
        endDate: '2027-04-03',
        travelers: [{ name: 'Andy', ownerId: owner }],
      })
    ).json<TripDetail>();
    expect(next.items.some((i) => i.name === 'HDMI 转接头')).toBe(true);
    const again = await (await api.post(`/api/trips/${t.trip.id}/regenerate`)).json<TripDetail>();
    expect(again.items.filter((i) => i.name === 'HDMI 转接头')).toHaveLength(1);
  });

  it('模块里已有同名的，就直接关联，不新增', async () => {
    const { api, t, base } = await setupTrip();
    const countBase = async () =>
      (await api.json<ModuleWithItems[]>('/api/modules')).find((m) => m.id === base.id)!.items.length;
    const before = await countBase();
    const dup = await (await api.post(`/api/trips/${t.trip.id}/items`, { name: '充电宝', category: '电子' })).json<TripItem>();
    const res = await (await api.post(`/api/items/${dup.id}/promote`, { moduleId: base.id })).json<Promoted>();
    expect(res.created).toBe(false);
    expect(res.moduleItem.name).toBe('充电宝');
    expect(res.item.sourceItemId).toBe(res.moduleItem.id);
    expect(await countBase()).toBe(before);
  });

  it('只有手动 item 能记进模块；已删除的返回 404', async () => {
    const { api, t, base } = await setupTrip();
    expect((await api.post(`/api/items/${byName(t, '雪镜').id}/promote`, { moduleId: base.id })).status).toBe(409);
    const manual = await (await api.post(`/api/trips/${t.trip.id}/items`, { name: '车厘子', category: '食材' })).json<TripItem>();
    expect((await api.post(`/api/items/${manual.id}/promote`, { moduleId: 'nope' })).status).toBe(404);
    expect((await api.post(`/api/items/${manual.id}/promote`, { moduleId: base.id })).status).toBe(200);
    const twice = await api.post(`/api/items/${manual.id}/promote`, { moduleId: base.id });
    expect([twice.status, (await twice.json<{ error: string }>()).error]).toEqual([409, '已经记进模块了']);
    const gone = await (await api.post(`/api/trips/${t.trip.id}/items`, { name: '樱桃', category: '食材' })).json<TripItem>();
    await api.del(`/api/items/${gone.id}`);
    expect((await api.post(`/api/items/${gone.id}/promote`, { moduleId: base.id })).status).toBe(404);
  });
});
