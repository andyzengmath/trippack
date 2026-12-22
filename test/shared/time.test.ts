import { describe, expect, it } from 'vitest';
import {
  ISO_WITH_OFFSET,
  durationHours,
  isValidTimeZone,
  isoToZonedLocal,
  zonedLocalToIso,
} from '../../src/shared/time';

describe('time', () => {
  it('跨时区航班时长', () => {
    expect(durationHours('2026-02-13T13:00:00-05:00', '2026-02-14T17:30:00+08:00')).toBe(15.5);
  });

  it('本地时间加时区，换成带偏移的 ISO（含夏令时切换）', () => {
    expect(zonedLocalToIso('2026-02-13T13:00', 'America/New_York')).toBe('2026-02-13T13:00:00-05:00');
    expect(zonedLocalToIso('2026-03-07T12:00', 'America/New_York')).toBe('2026-03-07T12:00:00-05:00');
    expect(zonedLocalToIso('2026-03-08T12:00', 'America/New_York')).toBe('2026-03-08T12:00:00-04:00');
    expect(zonedLocalToIso('2026-07-01T09:30', 'Asia/Shanghai')).toBe('2026-07-01T09:30:00+08:00');
    expect(isoToZonedLocal('2026-02-14T17:30:00+08:00', 'America/New_York')).toBe('2026-02-14T04:30');
  });

  it('没有偏移的时间不合格', () => {
    expect(ISO_WITH_OFFSET.test('2026-02-13T13:00:00')).toBe(false);
    expect(ISO_WITH_OFFSET.test('2026-02-13T13:00:00Z')).toBe(true);
    expect([isValidTimeZone('Asia/Shanghai'), isValidTimeZone('Mars/Base')]).toEqual([true, false]);
  });
});
