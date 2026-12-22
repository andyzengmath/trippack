import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TripSummary } from '../../src/shared/api';
import { fakeApi } from './fakeApi';
import { renderApp } from './render';

const summary = (over: Partial<TripSummary> & Pick<TripSummary, 'id' | 'name' | 'startDate' | 'endDate'>): TripSummary => ({
  destinations: [{ city: 'Denver', country: 'US' }],
  tags: [],
  theme: 'default',
  travelerCount: 1,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 1, 12, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('行程列表', () => {
  it('分成"接下来"和"过去的"', async () => {
    const trips = [
      summary({ id: 'past', name: 'Seattle 出差', startDate: '2026-11-02', endDate: '2026-11-06' }),
      summary({ id: 'ski', name: 'Colorado 滑雪', startDate: '2027-02-13', endDate: '2027-02-23', theme: 'ski', travelerCount: 3 }),
      summary({ id: 'now', name: '跨年', startDate: '2026-12-30', endDate: '2027-01-02' }),
    ];
    renderApp('/', fakeApi({ listTrips: vi.fn(async () => trips) }));
    const upcoming = await screen.findByRole('region', { name: '接下来' });
    const past = screen.getByRole('region', { name: '过去的' });
    expect(within(upcoming).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/trips/now', '/trips/ski']);
    expect(within(past).getByRole('link').getAttribute('href')).toBe('/trips/past');
    expect(within(upcoming).getByText('进行中')).toBeTruthy();
    expect(within(upcoming).getByText('还有 43 天')).toBeTruthy();
    expect(within(past).getByText('已结束')).toBeTruthy();
    expect(within(upcoming).getByText('2/13–2/23 · 3 人')).toBeTruthy();
  });

  it('没有行程时提示新建', async () => {
    renderApp('/', fakeApi({ listTrips: vi.fn(async () => []) }));
    expect(await screen.findByText('还没有行程')).toBeTruthy();
    expect(screen.getByRole('link', { name: '新建行程' }).getAttribute('href')).toBe('/trips/new');
  });
});
