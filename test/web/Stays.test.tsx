import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TripDetail } from '../../src/shared/api';
import type { ItineraryItem } from '../../src/shared/types';
import { fakeApi } from './fakeApi';
import { skiDetail } from './fixtures';
import { renderApp } from './render';

const PHOTO = 'https://img.example.com/hotel.jpg';

/** The ski trip with its lodging turned into a hotel, 2/13 15:00 – 2/16 11:00 in Denver. */
function hotelDetail(over: Partial<ItineraryItem> = {}): TripDetail {
  const d = skiDetail();
  Object.assign(d.itinerary.find((i) => i.id === 'it-lodging')!, {
    title: 'Example Grand Hotel',
    vendor: 'Citi Travel',
    address: '1 Example St, Denver, CO',
    startAt: '2027-02-13T15:00:00-07:00',
    endAt: '2027-02-16T11:00:00-07:00',
    confirmation: 'ABC123XYZ',
    imageUrl: PHOTO,
    phone: '+1 (303) 555-0100',
    website: 'https://www.example.com/denver',
    ...over,
  });
  return d;
}
const open = (path: string, d = hotelDetail()) => renderApp(path, fakeApi({ getTrip: vi.fn(async () => d) }));
const setNow = (iso: string) => vi.setSystemTime(new Date(iso));

const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { value, configurable: true });

let copied: string[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow('2027-02-14T12:00:00-07:00');
  copied = [];
  setClipboard({ writeText: async (t: string) => void copied.push(t) });
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('行程页上的酒店卡片', () => {
  const card = () => screen.findByRole('region', { name: 'Example Grand Hotel' });

  it('住着的时候：今晚第几晚、照片、退房时间，点进住宿页', async () => {
    open('/trips/trip1');
    const c = await card();
    expect(within(c).getByText('今晚 · 第 2 晚，共 3 晚')).toBeTruthy();
    expect(within(c).getByText('退房 2/16 11:00')).toBeTruthy();
    expect((within(c).getByRole('img', { name: 'Example Grand Hotel' }) as HTMLImageElement).src).toBe(PHOTO);
    expect(within(c).getByRole('link', { name: /Example Grand Hotel/ }).getAttribute('href')).toBe('/trips/trip1/stays/it-lodging');
  });

  it('退房那天', async () => {
    setNow('2027-02-16T09:00:00-07:00');
    open('/trips/trip1');
    expect(within(await card()).getByText('今天退房 · 11:00')).toBeTruthy();
  });

  it('还没入住：下一站，写入住时间', async () => {
    setNow('2027-02-10T09:00:00-07:00');
    open('/trips/trip1');
    const c = await card();
    expect(within(c).getByText('下一站 · 2/13 入住')).toBeTruthy();
    expect(within(c).getByText('入住 2/13 15:00')).toBeTruthy();
  });

  it('全部退房后没有卡片', async () => {
    setNow('2027-02-20T09:00:00-07:00');
    open('/trips/trip1');
    await screen.findByRole('region', { name: '行程' });
    expect(screen.queryByRole('region', { name: 'Example Grand Hotel' })).toBeNull();
  });

  it('点确认号就复制', async () => {
    open('/trips/trip1');
    fireEvent.click(within(await card()).getByRole('button', { name: '复制确认号 ABC123XYZ' }));
    expect(await screen.findByText('已复制')).toBeTruthy();
    expect(copied).toEqual(['ABC123XYZ']);
  });

  it('复制不了就说没复制上', async () => {
    setClipboard(undefined);
    open('/trips/trip1');
    fireEvent.click(within(await card()).getByRole('button', { name: '复制确认号 ABC123XYZ' }));
    expect(await screen.findByText('没复制上，再试一次')).toBeTruthy();
  });

  it('没有的东西不显示按钮', async () => {
    open('/trips/trip1', hotelDetail({ phone: '', website: '', address: '', confirmation: '' }));
    const c = await card();
    for (const name of ['地图', '电话', '网站']) expect(within(c).queryByRole('link', { name })).toBeNull();
    expect(within(c).queryByRole('button')).toBeNull();
  });

  it('照片打不开：换成占位图，不留坏图', async () => {
    open('/trips/trip1');
    const c = await card();
    fireEvent.error(within(c).getByRole('img', { name: 'Example Grand Hotel' }));
    expect(within(c).queryByRole('img')).toBeNull();
    expect(c.querySelector('.hotel-photo svg')).not.toBeNull();
  });
});

describe('行程里的住宿', () => {
  const row = async () =>
    within(await screen.findByRole('region', { name: '行程' })).getByRole('link', { name: /Example Grand Hotel/ });

  it('有照片、日期和晚数，点进住宿页；别的行还是去编辑', async () => {
    open('/trips/trip1');
    const link = await row();
    expect(link.textContent).toContain('2/13 → 2/16 · 3 晚');
    expect(link.querySelector('img')?.getAttribute('src')).toBe(PHOTO);
    expect(link.getAttribute('href')).toBe('/trips/trip1/stays/it-lodging');
    expect(screen.getByRole('link', { name: /JFK → DEN/ }).getAttribute('href')).toBe('/trips/trip1/itinerary/it-flight');
  });

  it('没有照片：还是床的图标', async () => {
    open('/trips/trip1', hotelDetail({ imageUrl: null }));
    const link = await row();
    expect(link.querySelector('img')).toBeNull();
    expect(link.querySelector('svg')).not.toBeNull();
  });
});

describe('住宿页', () => {
  const path = '/trips/trip1/stays/it-lodging';

  it('照片、入住和退房（带星期）、晚数、平台、确认号、备注', async () => {
    open(path, hotelDetail({ note: '高层，安静的房间' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Example Grand Hotel' })).toBeTruthy();
    const text = document.querySelector('main')!.textContent!;
    for (const part of ['1 Example St, Denver, CO', '2/13 周六', '15:00', '2/16 周二', '11:00', '3 晚 · Citi Travel', 'ABC123XYZ', '高层，安静的房间'])
      expect(text).toContain(part);
    expect((screen.getByRole('img', { name: 'Example Grand Hotel' }) as HTMLImageElement).src).toBe(PHOTO);
  });

  it('地图、电话、网站的链接', async () => {
    open(path);
    const href = async (name: string) => (await screen.findByRole('link', { name })).getAttribute('href');
    expect(await href('地图')).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
    expect(await href('电话')).toBe('tel:+13035550100');
    expect(await href('网站')).toBe('https://www.example.com/denver');
  });

  it('复制确认号', async () => {
    open(path);
    fireEvent.click(await screen.findByRole('button', { name: '复制确认号 ABC123XYZ' }));
    expect(await screen.findByText('已复制')).toBeTruthy();
    expect(copied).toEqual(['ABC123XYZ']);
  });

  it('返回去行程；编辑去表单，保存后回到住宿页', async () => {
    const d = hotelDetail();
    const api = fakeApi({ getTrip: vi.fn(async () => d), patchItinerary: vi.fn(async () => d) });
    const { router } = renderApp(path, api);
    fireEvent.click(await screen.findByRole('link', { name: '编辑' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips/trip1/itinerary/it-lodging'));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
    fireEvent.click(await screen.findByRole('button', { name: '返回' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips/trip1'));
  });

  it('找不到，或者不是住宿', async () => {
    open('/trips/trip1/stays/it-flight');
    expect(await screen.findByText('找不到这个住宿')).toBeTruthy();
  });
});
