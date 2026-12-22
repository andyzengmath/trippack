import type { Condition, Module, ModuleItem, Rule } from '../../shared/types';

export type SeedItem = Pick<ModuleItem, 'name' | 'category'> &
  Partial<Pick<ModuleItem, 'kind' | 'per' | 'visibility' | 'qty' | 'phase' | 'noReturn' | 'note'>>;
export type SeedModule = Omit<Module, 'id' | 'sort' | 'description'> & { items: SeedItem[] };

type Extra = Omit<SeedItem, 'name' | 'category'>;

const rule = (mode: Rule['mode'], ...conditions: Condition[]): Rule => ({ mode, conditions });
const tag = (value: string): Condition => ({ fact: 'tag', value });
const MANUAL: Rule = { mode: 'any', conditions: [] };

const perDay: Extra = { qty: { type: 'per_day', k: 0 } };
const times = (n: number): Extra => ({ qty: { type: 'fixed', n } });
const group: Extra = { per: 'group' };
const each: Extra = { per: 'each' };
const todo: Extra = { kind: 'todo' };

/** Items of one category; a [name, extra] pair overrides the defaults for that item. */
const cat = (category: string, ...entries: (string | [string, Extra])[]): SeedItem[] =>
  entries.map((e) => (typeof e === 'string' ? { name: e, category } : { name: e[0], category, ...e[1] }));

/** Starter modules for a new database; edit them in the app. Order here is the module sort order. */
export const SEED_MODULES: SeedModule[] = [
  {
    name: '常备',
    rule: rule('all', { fact: 'always' }),
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: [],
    items: [
      ...cat('洗漱', '牙刷', '牙膏', '牙线', '漱口水', '洗面奶', '折叠杯', '剃须刀+充电器', '梳子'),
      ...cat('电子', '充电头', 'USB-C 线', 'Lightning 线', '手表充电线', '充电宝', '耳机', ['1 转多插座', group], ['HDMI 线', group]),
      ...cat('衣物', '拖鞋', '睡衣', ['内裤', perDay], ['袜子', perDay]),
      ...cat('药和护肤', '常用药', '创可贴'),
      ...cat('证件和卡', '驾照', '信用卡'),
      ...cat('厨房和生活', '水壶'),
      ...cat('其他', '指甲刀', '墨镜'),
    ],
  },
  {
    name: '坐飞机',
    rule: rule('all', { fact: 'has_flight' }),
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: [],
    items: [...cat('其他', ['线上值机', todo])],
  },
  {
    name: '长途飞行',
    rule: rule('all', { fact: 'long_flight' }),
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: [],
    items: [...cat('路上用', 'U 型枕', '眼罩', '降噪耳机'), ...cat('证件和卡', '贵宾厅卡')],
  },
  {
    name: '出国',
    rule: rule('all', { fact: 'international' }),
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: [],
    items: [...cat('证件和卡', '护照', '签证文件'), ...cat('电子', '转换插头')],
  },
  {
    name: '回国（中国）',
    rule: rule('all', { fact: 'country', value: 'CN' }),
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: ['带给家里', '带去修'],
    items: [
      ...cat('电子', '备用手机'),
      ...cat('证件和卡', ['电话卡', times(2)]),
      ...cat('带给家里', '礼物', '保健品', ['零食', times(3)]),
    ],
  },
  {
    name: '租车自驾',
    rule: rule('any', { fact: 'has_car' }, tag('自驾')),
    defaultPer: 'group',
    defaultVisibility: 'private',
    customCategories: [],
    items: [...cat('证件和卡', '租车用信用卡', '过路费卡')],
  },
  {
    name: '滑雪装备',
    rule: rule('all', tag('滑雪')),
    defaultPer: 'each',
    defaultVisibility: 'public',
    customCategories: [],
    items: [
      ...cat('滑雪', '雪板', '雪鞋', '雪杖', '头盔', '雪镜', '防雾喷雾', '手套', ['面罩', times(2)], '头套', '雪裤', '滑雪服/厚外套', '保暖层', '内胆', ['滑雪袜', times(2)]),
      ...cat('证件和卡', '雪票'),
      ...cat('药和护肤', '防晒霜', '防冻贴', '唇膏', '润肤乳'),
    ],
  },
  {
    name: '滑雪·保暖保养',
    rule: rule('all', tag('滑雪')),
    defaultPer: 'group',
    defaultVisibility: 'private',
    customCategories: [],
    items: [
      ...cat('滑雪', '加热鞋垫', '加热手套', '干鞋器', '打蜡套装', ['给加热手套/鞋垫的电池充电', todo]),
      ...cat('运动娱乐', '泡沫轴', '筋膜枪'),
    ],
  },
  {
    name: '做饭',
    rule: rule('all', { fact: 'kitchen' }),
    defaultPer: 'group',
    defaultVisibility: 'public',
    customCategories: [],
    items: [...cat('厨房和生活', '滤水壶', '烧水壶', '保温壶', '削皮器', '开罐器')],
  },
  {
    name: '火锅食材',
    rule: rule('all', tag('火锅')),
    defaultPer: 'group',
    defaultVisibility: 'public',
    customCategories: [],
    items: [
      ...cat('食材', '火锅底料', '清汤底料', '响铃卷', '豆皮', '海带结', '木耳', '莴笋头', '肥牛', '午餐肉', '贡丸', '白菜', '豆苗', '鸡蛋', '速热米饭', '螺蛳粉', '酸汤粉', '干辣椒蘸料'),
    ],
  },
  {
    name: '工作出差',
    rule: rule('all', tag('工作')),
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: [],
    items: [...cat('工作', '工作电脑', '工牌', '笔记本支架')],
  },
  {
    name: '娱乐健身',
    rule: MANUAL,
    defaultPer: 'group',
    defaultVisibility: 'private',
    customCategories: [],
    items: [...cat('运动娱乐', 'Switch+充电器', '健身环'), ...cat('衣物', ['泳裤', each])],
  },
  {
    name: '国家公园',
    rule: rule('all', tag('国家公园')),
    defaultPer: 'group',
    defaultVisibility: 'private',
    customCategories: [],
    items: [...cat('证件和卡', '国家公园年卡')],
  },
];
