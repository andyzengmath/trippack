import { describe, expect, it } from 'vitest';
import { buildCatalog, findExact, moduleItemBody, splitNames, suggest, tripItemBody } from '../../src/shared/quickAdd';
import type { ModuleItem, ModuleWithItems } from '../../src/shared/types';

const item = (moduleId: string, sort: number, over: Partial<ModuleItem> & Pick<ModuleItem, 'name' | 'category'>): ModuleItem => ({
  id: `${moduleId}-${sort}`,
  moduleId,
  kind: 'pack',
  per: null,
  visibility: null,
  qty: { type: 'fixed', n: 1 },
  phase: 'outbound',
  noReturn: null,
  note: '',
  sort,
  ...over,
});

const mod = (id: string, name: string, sort: number, over: Partial<ModuleWithItems>, items: ModuleItem[]): ModuleWithItems => ({
  id,
  name,
  description: '',
  rule: { mode: 'any', conditions: [{ fact: 'always' }] },
  defaultPer: 'each',
  defaultVisibility: 'private',
  customCategories: [],
  sort,
  ...over,
  items,
});

const beach = mod('m-beach', '海边', 1, {}, [
  item('m-beach', 2, { name: '泳帽', category: '运动娱乐' }),
  item('m-beach', 1, { name: '泳镜', category: '运动娱乐' }),
  item('m-beach', 3, { name: '防晒霜', category: '药和护肤', qty: { type: 'fixed', n: 2 }, note: '小瓶' }),
]);
const core = mod('m-core', '基础必备', 0, { defaultPer: 'group', defaultVisibility: 'public' }, [
  item('m-core', 1, { name: 'HDMI 线', category: '电子' }),
  item('m-core', 2, { name: '护照', category: '证件和卡', per: 'each' }),
]);
const swim = mod('m-swim', '游泳', 2, {}, [
  item('m-swim', 1, { name: '泳镜', category: '运动娱乐' }),
  item('m-swim', 2, { name: '儿童泳衣', category: '衣物' }),
]);

describe('splitNames', () => {
  it('按换行和中英文标点拆开，去掉列表符号、空项和重复', () => {
    expect(splitNames('- 牙刷\n• 拖鞋\n\n3. 眼罩、充电宝，耳塞,牙刷；袜子;[ ] 帽子\n☐ 围巾')).toEqual([
      '牙刷',
      '拖鞋',
      '眼罩',
      '充电宝',
      '耳塞',
      '袜子',
      '帽子',
      '围巾',
    ]);
  });

  it('不吃掉名字里的数字', () => {
    expect(splitNames('1 转多插座\n2.5mm 转接头\n1、雨伞')).toEqual(['1 转多插座', '2.5mm 转接头', '雨伞']);
  });

  it('编号后面没有空格、全角编号、括号编号、圈号和勾号也去掉', () => {
    expect(splitNames('1.护照\n2.身份证\n3)充电宝\n4．雨伞\n（5）耳塞\n(6)袜子\n⑦帽子\n✔️ 眼罩\n✅围巾')).toEqual([
      '护照',
      '身份证',
      '充电宝',
      '雨伞',
      '耳塞',
      '袜子',
      '帽子',
      '眼罩',
      '围巾',
    ]);
    expect(splitNames('2.5mm 转接头')).toEqual(['2.5mm 转接头']);
  });

  it('空白输入是空数组', () => {
    expect(splitNames('  、\n ')).toEqual([]);
  });

  it('写法不同的同一个名字只留第一个', () => {
    expect(splitNames('HDMI 线、hdmi线')).toEqual(['HDMI 线']);
  });
});

describe('buildCatalog', () => {
  it('按模块顺序、模块内顺序排，可以排除一个模块', () => {
    expect(buildCatalog([beach, core]).map((e) => e.name)).toEqual(['HDMI 线', '护照', '泳镜', '泳帽', '防晒霜']);
    expect(buildCatalog([beach, core], 'm-core').map((e) => e.moduleName)).toEqual(['海边', '海边', '海边']);
  });
});

describe('findExact', () => {
  it('忽略空格、全半角和大小写', () => {
    expect(findExact(buildCatalog([core]), 'hdmi线')?.name).toBe('HDMI 线');
    expect(findExact(buildCatalog([core]), 'ＨＤＭＩ 线')?.name).toBe('HDMI 线');
  });

  it('没有就是 undefined', () => {
    expect(findExact(buildCatalog([core]), '车厘子')).toBeUndefined();
  });
});

describe('suggest', () => {
  const cat = buildCatalog([beach, core, swim]);

  it('开头匹配的在前，排除已有的名字，同名只出一次', () => {
    expect(suggest(cat, '泳', ['泳帽']).map((e) => e.name)).toEqual(['泳镜', '儿童泳衣']);
  });

  it('排除时也忽略写法差异', () => {
    expect(suggest(cat, 'hd', ['hdmi线'])).toEqual([]);
  });

  it('空的查询没有建议', () => {
    expect(suggest(cat, '  ', [])).toEqual([]);
  });

  it('最多 5 个', () => {
    const bags = mod('m-bags', '包', 0, {}, ['包1', '包2', '包3', '包4', '包5', '包6'].map((n, i) => item('m-bags', i, { name: n, category: '其他' })));
    expect(suggest(buildCatalog([bags]), '包', []).length).toBe(5);
  });
});

describe('tripItemBody', () => {
  it('不认得的名字只带名称、类别、阶段', () => {
    expect(tripItemBody('车厘子', undefined, '食材', 'outbound')).toEqual({ name: '车厘子', category: '食材', phase: 'outbound' });
  });

  it('认得的用模块里的写法和设置，份数和可见跟模块默认', () => {
    const e = findExact(buildCatalog([beach]), '防晒霜');
    expect(tripItemBody('防晒霜', e, '其他', 'return')).toEqual({
      name: '防晒霜',
      category: '药和护肤',
      kind: 'pack',
      per: 'each',
      visibility: 'private',
      qty: { type: 'fixed', n: 2 },
      phase: 'return',
      note: '小瓶',
    });
    expect(tripItemBody('hdmi线', findExact(buildCatalog([core]), 'hdmi线'), '其他', 'outbound')).toMatchObject({
      name: 'HDMI 线',
      per: 'group',
      visibility: 'public',
    });
  });

  it('来源写明的份数优先于模块默认，写明的带回也带上', () => {
    const withReturn = mod('m-x', 'X', 0, { defaultPer: 'group' }, [
      item('m-x', 1, { name: '护照', category: '证件和卡', per: 'each', noReturn: true }),
    ]);
    expect(tripItemBody('护照', findExact(buildCatalog([withReturn]), '护照'), '其他', 'outbound')).toMatchObject({
      per: 'each',
      noReturn: true,
    });
  });
});

describe('moduleItemBody', () => {
  it('认得的保留来源的 null（跟随本模块默认）', () => {
    expect(moduleItemBody('泳镜', findExact(buildCatalog([beach]), '泳镜'), '其他')).toMatchObject({
      name: '泳镜',
      category: '运动娱乐',
      per: null,
      visibility: null,
    });
  });

  it('不认得的用空白默认', () => {
    expect(moduleItemBody('拖鞋', undefined, '衣物')).toEqual({
      name: '拖鞋',
      category: '衣物',
      kind: 'pack',
      per: null,
      visibility: null,
      qty: { type: 'fixed', n: 1 },
      phase: 'outbound',
      noReturn: null,
      note: '',
    });
  });
});
