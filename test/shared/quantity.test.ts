import { describe, expect, it } from 'vitest';
import { formatDateRange, isValidDate, qtyLabel, resolveQty, tripDays } from '../../src/shared/quantity';

describe('quantity', () => {
  it('天数起止都算', () => {
    expect(tripDays('2026-02-13', '2026-02-23')).toBe(11);
    expect(tripDays('2026-02-13', '2026-02-13')).toBe(1);
    expect(tripDays('2028-02-28', '2028-03-01')).toBe(3); // 闰年
    expect(tripDays('2026-12-30', '2027-01-02')).toBe(4); // 跨年
    expect(() => tripDays('2026-02-23', '2026-02-13')).toThrow(RangeError);
  });

  it('数量和标签', () => {
    expect(resolveQty({ type: 'per_day', k: 0 }, 11)).toBe(11);
    expect(resolveQty({ type: 'per_day', k: -20 }, 11)).toBe(1);
    expect(qtyLabel({ type: 'fixed', n: 2 }, 11, 3)).toBe('×2/人');
    expect(qtyLabel({ type: 'fixed', n: 2 }, 11, 1)).toBe('×2');
    expect(qtyLabel({ type: 'fixed', n: 1 }, 11, 3)).toBe('');
    expect(qtyLabel({ type: 'per_day', k: 0 }, 11, 1)).toBe('×11');
  });

  it('日期区间', () => {
    expect(formatDateRange('2026-02-13', '2026-02-23', 2026)).toBe('2/13–2/23');
    expect(formatDateRange('2026-02-13', '2026-02-13', 2026)).toBe('2/13');
    expect(formatDateRange('2025-02-13', '2025-02-23', 2026)).toBe('2025/2/13–2/23');
    expect(formatDateRange('2026-12-28', '2027-01-03', 2026)).toBe('2026/12/28–2027/1/3');
  });

  it('日期是否合法', () => {
    expect(isValidDate('2026-02-28')).toBe(true);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('2026-2-3')).toBe(false);
  });
});
