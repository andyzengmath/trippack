import { describe, expect, it } from 'vitest';
import type { ModuleItem, ModuleWithItems } from '../../src/shared/types';
import { makeApp, ownerClient } from './helpers';

const app = makeApp();

describe('modules api', () => {
  it('种子模块按顺序返回，内裤按天数', async () => {
    const api = await ownerClient(app);
    const mods = await api.json<ModuleWithItems[]>('/api/modules');
    expect(mods.map((m) => m.name).slice(0, 3)).toEqual(['常备', '坐飞机', '长途飞行']);
    expect(mods[0].items.find((i) => i.name === '内裤')!.qty).toEqual({ type: 'per_day', k: 0 });
  });

  it('新建模块排在最后；不认识的条件返回 400', async () => {
    const api = await ownerClient(app);
    const res = await api.post('/api/modules', {
      name: '海边',
      rule: { mode: 'any', conditions: [{ fact: 'tag', value: '海边' }] },
      defaultPer: 'each',
      defaultVisibility: 'public',
    });
    expect(res.status).toBe(200);
    expect((await api.json<ModuleWithItems[]>('/api/modules')).at(-1)!.name).toBe('海边');
    const bad = await api.post('/api/modules', {
      name: 'x',
      rule: { mode: 'any', conditions: [{ fact: 'weather' }] },
      defaultPer: 'each',
      defaultVisibility: 'public',
    });
    expect([bad.status, (await bad.json<{ code: string }>()).code]).toEqual([400, 'invalid']);
    const clash = await api.post('/api/modules', {
      name: 'y',
      rule: { mode: 'any', conditions: [] },
      defaultPer: 'each',
      defaultVisibility: 'public',
      customCategories: ['电子'],
    });
    expect(clash.status).toBe(400);
  });

  it('改规则、加 item、改 item 都能读回来；id 不存在返回 404', async () => {
    const api = await ownerClient(app);
    const [base] = await api.json<ModuleWithItems[]>('/api/modules');
    const rule = { mode: 'all', conditions: [{ fact: 'min_days', value: 2 }] };
    expect((await api.patch(`/api/modules/${base.id}`, { rule })).status).toBe(200);

    const added = await api.post(`/api/modules/${base.id}/items`, { name: '海盐', category: '食材' });
    expect(added.status).toBe(200);
    const salt = await added.json<ModuleItem>();
    expect(salt).toMatchObject({ kind: 'pack', per: null, visibility: null, qty: { type: 'fixed', n: 1 }, phase: 'outbound', noReturn: null });
    expect(salt.sort).toBe(Math.max(...base.items.map((i) => i.sort)) + 1);

    const pants = base.items.find((i) => i.name === '内裤')!;
    expect((await api.patch(`/api/module-items/${pants.id}`, { qty: { type: 'per_day', k: 1 } })).status).toBe(200);

    const after = (await api.json<ModuleWithItems[]>('/api/modules'))[0];
    expect(after.rule).toEqual(rule);
    expect(after.items.find((i) => i.id === pants.id)!.qty).toEqual({ type: 'per_day', k: 1 });
    expect(after.items.at(-1)!.name).toBe('海盐');
    expect((await api.patch('/api/modules/nope', { name: 'x' })).status).toBe(404);
    expect((await api.patch('/api/module-items/nope', { name: 'x' })).status).toBe(404);
    expect((await api.post('/api/modules/nope/items', { name: 'x', category: '其他' })).status).toBe(404);
  });

  it('删模块后列表里没有，恢复后连 item 一起回来', async () => {
    const api = await ownerClient(app);
    const [base] = await api.json<ModuleWithItems[]>('/api/modules');
    expect((await api.del(`/api/modules/${base.id}`)).status).toBe(204);
    expect((await api.json<ModuleWithItems[]>('/api/modules')).some((m) => m.id === base.id)).toBe(false);
    expect((await api.patch(`/api/modules/${base.id}`, { name: 'x' })).status).toBe(404);
    expect((await api.del(`/api/modules/${base.id}`)).status).toBe(404);
    const restored = await api.post(`/api/modules/${base.id}/restore`);
    expect(restored.status).toBe(200);
    expect((await restored.json<ModuleWithItems>()).items).toHaveLength(27);
    expect((await api.json<ModuleWithItems[]>('/api/modules'))[0].id).toBe(base.id);
  });

  it('删模块 item 后不见，恢复后回来', async () => {
    const api = await ownerClient(app);
    const [base] = await api.json<ModuleWithItems[]>('/api/modules');
    const item = base.items[0];
    expect((await api.del(`/api/module-items/${item.id}`)).status).toBe(204);
    expect((await api.json<ModuleWithItems[]>('/api/modules'))[0].items.some((i) => i.id === item.id)).toBe(false);
    expect((await api.del(`/api/module-items/${item.id}`)).status).toBe(404);
    const back = await api.post(`/api/module-items/${item.id}/restore`);
    expect(back.status).toBe(200);
    expect((await back.json<ModuleItem>()).id).toBe(item.id);
    expect((await api.json<ModuleWithItems[]>('/api/modules'))[0].items.some((i) => i.id === item.id)).toBe(true);
  });
});
