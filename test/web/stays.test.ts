import { describe, expect, it } from 'vitest';
import type { ItineraryItem } from '../../src/shared/types';
import { featuredStay, mapsUrl, nightsOf, stayDates, stayMoment, telUrl } from '../../src/web/lib/stays';
import { skiDetail } from './fixtures';

const base = skiDetail().itinerary.find((i) => i.type === 'lodging')!;
const stay = (id: string, startAt: string | null, endAt: string | null, over: Partial<ItineraryItem> = {}): ItineraryItem => ({
  ...base,
  id,
  title: id,
  startAt,
  endAt,
  startTz: 'America/Denver',
  endTz: 'America/Denver',
  ...over,
});

/** Back to back: A 2/13–2/16, then B 2/16–2/18, both in Denver (UTC−7). */
const A = stay('A', '2027-02-13T15:00:00-07:00', '2027-02-16T11:00:00-07:00');
const B = stay('B', '2027-02-16T15:00:00-07:00', '2027-02-18T11:00:00-07:00');
const at = (iso: string, items = [B, A]) => {
  const f = featuredStay(items, new Date(iso));
  return f && { id: f.stay.id, ...f.status };
};

describe('featuredStay：卡片显示哪家酒店', () => {
  it('行程开始前：下一站', () => {
    expect(at('2027-02-01T12:00:00-07:00')).toEqual({ id: 'A', kind: 'next' });
  });

  it('入住当天、还没到入住时间：还是下一站', () => {
    expect(at('2027-02-13T14:59:00-07:00')).toEqual({ id: 'A', kind: 'next' });
  });

  it('住着的时候：今晚，第几晚', () => {
    expect(at('2027-02-13T15:00:00-07:00')).toEqual({ id: 'A', kind: 'tonight', night: 1, nights: 3 });
    expect(at('2027-02-15T23:59:00-07:00')).toEqual({ id: 'A', kind: 'tonight', night: 3, nights: 3 });
  });

  it('退房那天：退房前是今天退房，退房后是下一站', () => {
    expect(at('2027-02-16T00:30:00-07:00')).toEqual({ id: 'A', kind: 'checkout' });
    expect(at('2027-02-16T10:59:00-07:00')).toEqual({ id: 'A', kind: 'checkout' });
    expect(at('2027-02-16T11:00:00-07:00')).toEqual({ id: 'B', kind: 'next' });
  });

  it('最后一次退房之后没有卡片', () => {
    expect(at('2027-02-18T11:00:00-07:00')).toBeNull();
  });

  it('时间重叠：显示最近入住的那家', () => {
    const long = stay('long', '2027-02-13T15:00:00-07:00', '2027-02-20T11:00:00-07:00');
    const side = stay('side', '2027-02-15T15:00:00-07:00', '2027-02-17T11:00:00-07:00');
    expect(at('2027-02-16T20:00:00-07:00', [long, side])?.id).toBe('side');
    expect(at('2027-02-17T20:00:00-07:00', [long, side])).toEqual({ id: 'long', kind: 'tonight', night: 5, nights: 7 });
  });

  it('按酒店当地的日期算，不看设备在哪个时区', () => {
    // 2/16 01:00 in Shanghai is already the check-out day; in UTC it is still 2/15.
    const sh = stay('sh', '2027-02-13T15:00:00+08:00', '2027-02-16T11:00:00+08:00', { startTz: 'Asia/Shanghai', endTz: 'Asia/Shanghai' });
    expect(at('2027-02-15T17:00:00Z', [sh])).toEqual({ id: 'sh', kind: 'checkout' });
    const noZone = { ...sh, startTz: null, endTz: null };
    expect(at('2027-02-15T17:00:00Z', [noZone])).toEqual({ id: 'sh', kind: 'checkout' });
  });

  it('没有入住或退房时间的、不是住宿的，都不上卡片', () => {
    const now = '2027-02-14T12:00:00-07:00';
    expect(at(now, [stay('x', '2027-02-13T15:00:00-07:00', null), stay('y', null, '2027-02-16T11:00:00-07:00')])).toBeNull();
    expect(at(now, [{ ...A, type: 'car' }])).toBeNull();
    expect(at(now, [])).toBeNull();
  });
});

describe('晚数和日期', () => {
  it('跨夏令时也按日期数', () => {
    // US clocks go forward on 2027-03-14.
    expect(nightsOf(stay('dst', '2027-03-13T15:00:00-07:00', '2027-03-15T11:00:00-06:00'))).toBe(2);
  });

  it('缺时间就没有晚数', () => {
    expect(nightsOf(stay('x', null, null))).toBeNull();
  });

  it('行程里的一行：日期和晚数；当天来回不写晚数', () => {
    expect(stayDates(A)).toBe('2/13 → 2/16 · 3 晚');
    expect(stayDates(stay('day', '2027-02-13T09:00:00-07:00', '2027-02-13T18:00:00-07:00'))).toBe('2/13');
    expect(stayDates(stay('x', '2027-02-13T15:00:00-07:00', null))).toBeNull();
  });

  it('住宿页的时间写出星期，用酒店当地时间', () => {
    expect(stayMoment('2027-02-13T22:00:00Z', 'America/Denver')).toEqual({ day: '2/13 周六', time: '15:00' });
    expect(stayMoment('2027-02-16T11:00:00-07:00', null)).toEqual({ day: '2/16 周二', time: '11:00' });
  });
});

describe('地图和电话链接', () => {
  const hotel = { title: 'Example & Co 酒店', vendor: '', address: '1 Main St #5, Denver' };

  it('苹果设备用 Apple 地图，别的用 Google 地图', () => {
    expect(mapsUrl(hotel, true)).toBe(
      `https://maps.apple.com/?q=${encodeURIComponent(hotel.title)}&address=${encodeURIComponent(hotel.address)}`,
    );
    expect(mapsUrl(hotel, false)).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel.title}, ${hotel.address}`)}`,
    );
  });

  it('没有地址就没有地图；电话只留数字和加号，没有数字就没有', () => {
    expect(mapsUrl({ ...hotel, address: '' }, true)).toBeNull();
    expect(telUrl('+1 (303) 555-0100')).toBe('tel:+13035550100');
    expect(telUrl('')).toBeNull();
    expect(telUrl('()')).toBeNull();
  });
});
