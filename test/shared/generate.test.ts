import { describe, expect, it } from 'vitest';
import { type RegenInput, type RegenPlan, appliesTo, planRegeneration } from '../../src/shared/generate';
import type { ModuleItem, ModuleWithItems, Per, TripItem, Visibility } from '../../src/shared/types';

type Tpl = Omit<ModuleItem, 'moduleId' | 'sort'>;

const tpl = (id: string, name: string, category: string, extra: Partial<Tpl> = {}): Tpl => ({
  id,
  name,
  category,
  kind: 'pack',
  per: null,
  visibility: null,
  qty: { type: 'fixed', n: 1 },
  phase: 'outbound',
  noReturn: null,
  note: '',
  ...extra,
});

const mod = (id: string, sort: number, defaultPer: Per, defaultVisibility: Visibility, templates: Tpl[]): ModuleWithItems => ({
  id,
  name: id,
  description: '',
  rule: { mode: 'any', conditions: [] },
  defaultPer,
  defaultVisibility,
  customCategories: [],
  sort,
  items: templates.map((t, i) => ({ ...t, moduleId: id, sort: i })),
});

const existing = (p: Partial<TripItem> & { id: string }): TripItem => ({
  tripId: 'trip',
  legId: 'out',
  sourceModuleId: null,
  sourceItemId: null,
  name: '某物',
  category: '其他',
  kind: 'pack',
  per: 'each',
  visibility: 'private',
  qty: { type: 'fixed', n: 1 },
  phase: 'outbound',
  noReturn: false,
  note: '',
  assigneeId: null,
  toBuy: false,
  undecided: false,
  skip: false,
  edited: false,
  stale: false,
  sort: 0,
  deletedAt: null,
  ...p,
});

function applyPlan(items: TripItem[], plan: RegenPlan): TripItem[] {
  const removed = new Set(plan.remove);
  const stale = new Set(plan.markStale);
  const unstale = new Set(plan.unstale);
  const kept = items
    .filter((i) => !removed.has(i.id))
    .map((i) => (stale.has(i.id) ? { ...i, stale: true } : unstale.has(i.id) ? { ...i, stale: false } : i));
  return [...kept, ...plan.add.map((a, n) => ({ ...a, id: `new-${n}`, tripId: 'trip' }))];
}

const legs = [
  { id: 'out', kind: 'outbound' as const },
  { id: 'ret', kind: 'return' as const },
];
const base = mod('base', 0, 'each', 'private', [
  tpl('t-bank', '充电宝', '电子'),
  tpl('t-pants', '内裤', '衣物', { qty: { type: 'per_day', k: 0 } }),
]);
const trav = mod('trav', 3, 'each', 'private', [tpl('t-bank2', '充电宝', '电子'), tpl('t-bank3', '充电宝', '路上用')]);
const pot = mod('pot', 9, 'group', 'public', [
  tpl('t-base', '火锅底料', '食材'),
  tpl('t-sauce', '带回的调料', '食材', { phase: 'return' }),
]);
const gen = (over: Partial<RegenInput>) =>
  planRegeneration({
    legs,
    modules: [base, trav, pot],
    activeModuleIds: new Set(['base', 'pot']),
    items: [],
    checkedItemIds: new Set(),
    ...over,
  });

describe('planRegeneration', () => {
  it('活跃模块的模板都加进来，字段按默认补齐', () => {
    expect(gen({}).add.map((i) => [i.name, i.per, i.visibility, i.noReturn, i.legId, i.sort])).toEqual([
      ['充电宝', 'each', 'private', false, 'out', 0],
      ['内裤', 'each', 'private', false, 'out', 1],
      ['火锅底料', 'group', 'public', true, 'out', 9000],
      ['带回的调料', 'group', 'public', true, 'ret', 9001],
    ]);
  });

  it('跨模块同名同类别只加一个；类别不同就都加', () => {
    expect(gen({ activeModuleIds: new Set(['base', 'trav']) }).add.map((i) => i.sourceItemId)).toEqual([
      't-bank',
      't-pants',
      't-bank3',
    ]);
  });

  it('删掉的 item 不复活，也挡住别的模块里的同名项', () => {
    const deleted = existing({
      id: 'x',
      sourceModuleId: 'base',
      sourceItemId: 't-bank',
      name: '充电宝',
      category: '电子',
      deletedAt: '2027-01-01T00:00:00Z',
    });
    expect(gen({ activeModuleIds: new Set(['base', 'trav']), items: [deleted] }).add.map((i) => i.sourceItemId)).toEqual([
      't-pants',
      't-bank3',
    ]);
  });

  it('模块不活跃：没动过的删；勾过或改过的标 stale；已经 stale 的不重复标', () => {
    const items = [
      existing({ id: 'a', sourceModuleId: 'pot', sourceItemId: 't-base' }),
      existing({ id: 'b', sourceModuleId: 'pot', sourceItemId: 't-sauce', edited: true }),
      existing({ id: 'c', sourceModuleId: 'pot', sourceItemId: 'gone' }),
      existing({ id: 'd', sourceModuleId: 'pot', sourceItemId: 'gone2', edited: true, stale: true }),
    ];
    const plan = gen({ activeModuleIds: new Set(['base']), items, checkedItemIds: new Set(['c']) });
    expect([plan.remove, plan.markStale, plan.unstale]).toEqual([['a'], ['b', 'c'], []]);
  });

  it('模块重新活跃：stale 的恢复，不重复添加', () => {
    const items = [
      existing({ id: 'b', sourceModuleId: 'pot', sourceItemId: 't-sauce', name: '带回的调料', category: '食材', stale: true }),
    ];
    const plan = gen({ activeModuleIds: new Set(['pot']), items });
    expect(plan.unstale).toEqual(['b']);
    expect(plan.add.map((i) => i.sourceItemId)).toEqual(['t-base']);
  });

  it('手动 item 和记进模块的 item 不受影响', () => {
    const items = [
      existing({ id: 'm' }),
      existing({ id: 'p', sourceItemId: 't-base', name: '火锅底料', category: '食材' }), // 已记进模块
    ];
    const plan = gen({ activeModuleIds: new Set(['pot']), items });
    expect([plan.remove, plan.markStale]).toEqual([[], []]);
    expect(plan.add.map((i) => i.sourceItemId)).toEqual(['t-sauce']);
  });

  it('连跑两次，第二次的计划是空的', () => {
    const input: RegenInput = {
      legs,
      modules: [base, trav, pot],
      activeModuleIds: new Set(['base', 'pot']),
      items: [existing({ id: 'z', sourceModuleId: 'trav', sourceItemId: 't-bank3' })],
      checkedItemIds: new Set(),
    };
    const first = planRegeneration(input);
    expect(planRegeneration({ ...input, items: applyPlan(input.items, first) })).toEqual({
      add: [],
      remove: [],
      markStale: [],
      unstale: [],
    });
  });

  it('这次要删掉的同名项，不会挡住活跃模块里的那一个', () => {
    // trav 关掉了，它没动过的"充电宝（电子）"会被删；base 里的同名同类别模板应该补上，而不是一起消失
    const input: RegenInput = {
      legs,
      modules: [base, trav, pot],
      activeModuleIds: new Set(['base']),
      items: [existing({ id: 'z', sourceModuleId: 'trav', sourceItemId: 't-bank2', name: '充电宝', category: '电子' })],
      checkedItemIds: new Set(),
    };
    const plan = planRegeneration(input);
    expect(plan.remove).toEqual(['z']);
    expect(plan.add.map((i) => i.sourceItemId)).toEqual(['t-bank', 't-pants']);
    expect(planRegeneration({ ...input, items: applyPlan(input.items, plan) }).add).toEqual([]);
  });
});

describe('appliesTo', () => {
  it('适用的人：私人每人一份的只给主人', () => {
    const people = [
      { id: 'tA', ownerId: 'o1' },
      { id: 'tL', ownerId: null },
    ];
    expect(appliesTo({ per: 'each', visibility: 'private' }, people)).toEqual(['tA']);
    expect(appliesTo({ per: 'each', visibility: 'public' }, people)).toEqual(['tA', 'tL']);
    expect(appliesTo({ per: 'group', visibility: 'private' }, people)).toEqual(['*']);
  });
});
