import { describe, expect, it } from 'vitest';
import {
  type FactsInput,
  deriveFacts,
  describeRule,
  diffOverrides,
  moduleStates,
  ruleMatches,
} from '../../src/shared/rules';
import type { Rule } from '../../src/shared/types';

type Itin = FactsInput['itinerary'][number];
const blank: Itin = {
  type: 'other',
  startAt: null,
  endAt: null,
  fromCountry: null,
  toCountry: null,
  hasKitchen: null,
  vendor: '',
  title: '',
};
const flight = (p: Partial<Itin> = {}): Itin => ({ ...blank, type: 'flight', ...p });
const lodging = (p: Partial<Itin> = {}): Itin => ({ ...blank, type: 'lodging', ...p });
const car = (p: Partial<Itin> = {}): Itin => ({ ...blank, type: 'car', ...p });
const tagRule = (tag: string): Rule => ({ mode: 'all', conditions: [{ fact: 'tag', value: tag }] });
const manual: Rule = { mode: 'any', conditions: [] };

const colorado: FactsInput = {
  longFlightHours: 5,
  trip: {
    startDate: '2027-02-13',
    endDate: '2027-02-23',
    homeCountry: 'US',
    destinations: [{ city: 'Denver', country: 'US' }],
    tags: ['滑雪'],
  },
  itinerary: [
    // 4.5 小时
    flight({ startAt: '2027-02-13T08:00:00-05:00', endAt: '2027-02-13T10:30:00-07:00', fromCountry: 'US', toCountry: 'US' }),
    lodging({ vendor: 'Airbnb', hasKitchen: null }),
    car(),
  ],
};

describe('deriveFacts', () => {
  it('Colorado 滑雪的事实', () => {
    expect(deriveFacts(colorado)).toEqual({
      hasFlight: true,
      international: false,
      longFlight: false,
      hasCar: true,
      kitchen: true,
      countries: ['US'],
      tags: ['滑雪'],
      days: 11,
    });
    expect(deriveFacts({ ...colorado, longFlightHours: 4 }).longFlight).toBe(true);
  });

  it('回国：国际航班算长途，即使没填时间', () => {
    const f = deriveFacts({
      longFlightHours: 5,
      trip: { ...colorado.trip, destinations: [{ city: '上海', country: 'CN' }], tags: [] },
      itinerary: [flight({ fromCountry: 'US', toCountry: 'CN', startAt: null, endAt: null })],
    });
    expect([f.international, f.longFlight, f.countries]).toEqual([true, true, ['CN']]);
  });

  it('跨时区的长航班，没填国家也算长途', () => {
    const f = deriveFacts({
      ...colorado,
      itinerary: [
        flight({ startAt: '2026-02-13T13:00:00-05:00', endAt: '2026-02-14T17:30:00+08:00', fromCountry: null, toCountry: null }),
      ],
    });
    expect(f.longFlight).toBe(true);
  });

  it('酒店默认没厨房，手动改成有就算有', () => {
    expect(deriveFacts({ ...colorado, itinerary: [lodging({ vendor: 'Marriott', hasKitchen: null })] }).kitchen).toBe(false);
    expect(deriveFacts({ ...colorado, itinerary: [lodging({ vendor: 'Marriott', hasKitchen: true })] }).kitchen).toBe(true);
  });
});

describe('rules', () => {
  it('规则匹配', () => {
    const f = deriveFacts(colorado);
    expect(ruleMatches({ mode: 'any', conditions: [] }, f)).toBe(false);
    expect(
      ruleMatches({ mode: 'all', conditions: [{ fact: 'tag', value: '滑雪' }, { fact: 'min_days', value: 3 }] }, f),
    ).toBe(true);
    expect(ruleMatches({ mode: 'all', conditions: [{ fact: 'tag', value: '滑雪' }, { fact: 'international' }] }, f)).toBe(
      false,
    );
    expect(ruleMatches({ mode: 'any', conditions: [{ fact: 'country', value: 'us' }] }, f)).toBe(true);
  });

  it('手动开关优先于规则', () => {
    const s = moduleStates(
      [
        { id: 'ski', name: '滑雪装备', rule: tagRule('滑雪') },
        { id: 'fun', name: '娱乐健身', rule: manual },
      ],
      deriveFacts(colorado),
      { ski: 'off', fun: 'on' },
    );
    expect(s.map((m) => [m.id, m.suggested, m.active])).toEqual([
      ['ski', true, false],
      ['fun', false, true],
    ]);
  });

  it('规则的中文描述', () => {
    expect(describeRule({ mode: 'all', conditions: [{ fact: 'always' }] })).toBe('总是');
    expect(describeRule({ mode: 'any', conditions: [] })).toBe('手动打开');
    expect(describeRule({ mode: 'any', conditions: [{ fact: 'has_car' }, { fact: 'tag', value: '自驾' }] })).toBe(
      '有租车 或 标签含「自驾」',
    );
    expect(describeRule({ mode: 'all', conditions: [{ fact: 'country', value: 'CN' }] })).toBe('国家是中国');
    expect(
      describeRule({ mode: 'all', conditions: [{ fact: 'tag', value: '滑雪' }, { fact: 'min_days', value: 3 }] }),
    ).toBe('标签含「滑雪」 且 天数 ≥ 3');
  });

  it('只记下和建议不同的开关', () => {
    expect(diffOverrides({ a: true, b: false, c: false }, { a: true, b: true, c: false })).toEqual({ b: 'on' });
    expect(diffOverrides({ a: true }, { a: false })).toEqual({ a: 'off' });
  });
});
