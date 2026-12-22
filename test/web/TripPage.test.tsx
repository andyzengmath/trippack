import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/web/api/client';
import { fakeApi } from './fakeApi';
import { homeDetail, skiDetail, withChecks } from './fixtures';
import { renderApp } from './render';

const ok = () =>
  fakeApi({ getTrip: vi.fn(async () => skiDetail()), setCheck: vi.fn(() => new Promise<void>(() => {})) });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('行程页', () => {
  it('点一行马上就勾上，不等接口', async () => {
    const api = ok();
    renderApp('/trips/trip1', api);
    const row = await screen.findByRole('checkbox', { name: /雪镜/ });
    fireEvent.click(row);
    expect(row.getAttribute('aria-checked')).toBe('true');
    expect(api.setCheck).toHaveBeenCalledWith('i-goggles', { travelerKey: 'tA', legId: 'out', checked: true });
    expect(screen.getByLabelText('行李进度').textContent).toBe('1/6');
  });

  it('只看没装的：已勾的行藏起来', async () => {
    renderApp('/trips/trip1', ok());
    fireEvent.click(await screen.findByRole('checkbox', { name: /雪镜/ }));
    fireEvent.click(screen.getByRole('switch', { name: '只看没装的' }));
    expect(screen.queryByRole('checkbox', { name: /雪镜/ })).toBeNull();
  });

  it('只看没装的：全部勾完显示"都装好了"', async () => {
    const all = withChecks(skiDetail(), [
      ['护照', 'tA', 'out'],
      ['内裤', 'tA', 'out'],
      ['雪镜', 'tA', 'out'],
      ['面罩', 'tA', 'out'],
      ['火锅底料', '*', 'out'],
      ['鸡蛋', '*', 'out'],
    ]);
    renderApp('/trips/trip1', fakeApi({ getTrip: vi.fn(async () => all) }));
    fireEvent.click(await screen.findByRole('switch', { name: '只看没装的' }));
    expect(screen.getByText('都装好了')).toBeTruthy();
  });

  it('接口说这项已被删除：这一行消失，并提示', async () => {
    const api = fakeApi({
      getTrip: vi.fn(async () => skiDetail()),
      setCheck: vi.fn(async () => {
        throw new ApiError(404, '这项已被删除', 'not_found');
      }),
    });
    renderApp('/trips/trip1', api);
    fireEvent.click(await screen.findByRole('checkbox', { name: /雪镜/ }));
    expect(await screen.findByText('这项已被删除')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /雪镜/ })).toBeNull();
  });

  it('其他错误：勾还原，并提示没保存上', async () => {
    const api = fakeApi({
      getTrip: vi.fn(async () => skiDetail()),
      setCheck: vi.fn(async () => {
        throw new ApiError(0, '网络不通，请稍后再试', 'network');
      }),
    });
    renderApp('/trips/trip1', api);
    const row = await screen.findByRole('checkbox', { name: /雪镜/ });
    fireEvent.click(row);
    expect(await screen.findByText('没保存上，再试一次')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /雪镜/ }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByLabelText('行李进度').textContent).toBe('0/6');
  });

  it('切换"我是 Mia"：护照不见了', async () => {
    renderApp('/trips/trip1', ok());
    fireEvent.click(await screen.findByRole('button', { name: 'Mia' }));
    expect(screen.queryByRole('checkbox', { name: /护照/ })).toBeNull();
  });

  it('主题跟着行程走', async () => {
    const { container } = renderApp('/trips/trip1', ok());
    await screen.findByText('Colorado 滑雪');
    expect(container.querySelector('[data-theme="ski"]')).not.toBeNull();
    renderApp('/trips/trip2', fakeApi({ getTrip: vi.fn(async () => homeDetail()) }));
    expect(await screen.findByText('JFK')).toBeTruthy();
    expect(screen.getByText('PVG')).toBeTruthy();
  });

  it('行程卡：按时间排，点一行去编辑；最后一行是添加', async () => {
    renderApp('/trips/trip1', ok());
    const links = (await screen.findAllByRole('link')).filter((a) => a.getAttribute('href')?.includes('/itinerary/'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/trips/trip1/itinerary/it-flight',
      '/trips/trip1/itinerary/it-lodging',
      '/trips/trip1/itinerary/new',
    ]);
    expect(links[0].textContent).toContain('JFK → DEN');
    expect(links[2].textContent).toContain('添加行程项');
  });

  it('回到前台时重新拉取行程', async () => {
    const api = ok();
    renderApp('/trips/trip1', api);
    await screen.findByRole('checkbox', { name: /雪镜/ });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(api.getTrip).toHaveBeenCalledTimes(2));
  });
});
