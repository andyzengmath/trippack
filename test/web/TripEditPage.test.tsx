import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from './fakeApi';
import { skiDetail, withChecks } from './fixtures';
import { renderApp } from './render';

describe('编辑行程', () => {
  it('模块开关：和建议一样发 auto，不一样发 on/off', async () => {
    const d = skiDetail();
    const ski = d.modules.find((m) => m.id === 'm-ski')!;
    Object.assign(ski, { override: 'off', active: false });
    const api = fakeApi({ getTrip: vi.fn(async () => d), setModuleState: vi.fn(async () => d) });
    renderApp('/trips/trip1/edit', api);
    const modules = await screen.findByRole('region', { name: '套用的模块' });
    expect(within(modules).getByText('手动')).toBeTruthy();
    fireEvent.click(within(modules).getByRole('switch', { name: '回国' }));
    await waitFor(() => expect(api.setModuleState).toHaveBeenCalledWith('trip1', 'm-home', { state: 'on' }));
    fireEvent.click(within(modules).getByRole('switch', { name: '滑雪' }));
    await waitFor(() => expect(api.setModuleState).toHaveBeenCalledWith('trip1', 'm-ski', { state: 'auto' }));
  });

  it('移除勾过东西的人要确认，写明清除几项', async () => {
    const d = withChecks(skiDetail(), [
      ['雪镜', 'tL', 'out'],
      ['面罩', 'tL', 'out'],
    ]);
    const api = fakeApi({ getTrip: vi.fn(async () => d), putTravelers: vi.fn(async () => d) });
    renderApp('/trips/trip1/edit', api);
    const people = await screen.findByRole('region', { name: '同行的人' });
    fireEvent.click(within(people).getByRole('button', { name: '移除 Mia' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('移除 Mia？Ta 勾过的 2 项记录会清除。')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '移除' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(within(people).getByRole('button', { name: '保存' }));
    await waitFor(() =>
      expect(api.putTravelers).toHaveBeenCalledWith('trip1', [
        { id: 'tA', name: 'Andy', ownerId: 'o1' },
        { id: 'tZ', name: 'Leo', ownerId: null },
      ]),
    );
  });

  it('删除行程要确认，确认后回到首页', async () => {
    const api = fakeApi({
      getTrip: vi.fn(async () => skiDetail()),
      deleteTrip: vi.fn(async () => undefined),
      listTrips: vi.fn(async () => []),
    });
    const { router } = renderApp('/trips/trip1/edit', api);
    fireEvent.click(await screen.findByRole('button', { name: '删除行程' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('删除「Colorado 滑雪」？清单和勾选记录都会删掉，不能撤销。')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(api.deleteTrip).toHaveBeenCalledWith('trip1');
  });

  it('基本信息没保存时去开关模块，填了一半的内容还在', async () => {
    const d = skiDetail();
    const later = { ...d, trip: { ...d.trip, updatedAt: '2027-01-02T00:00:00.000Z' } };
    const api = fakeApi({ getTrip: vi.fn(async () => d), setModuleState: vi.fn(async () => later) });
    renderApp('/trips/trip1/edit', api);
    const basics = await screen.findByRole('region', { name: '基本信息' });
    fireEvent.change(within(basics).getByLabelText('名称'), { target: { value: 'Colorado 滑雪（改）' } });
    fireEvent.click(within(screen.getByRole('region', { name: '套用的模块' })).getByRole('switch', { name: '回国' }));
    await waitFor(() => expect(api.setModuleState).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('switch', { name: '回国' }).hasAttribute('disabled')).toBe(false));
    expect((within(screen.getByRole('region', { name: '基本信息' })).getByLabelText('名称') as HTMLInputElement).value).toBe('Colorado 滑雪（改）');
  });

  it('基本信息：结束早于出发不能保存', async () => {
    const api = fakeApi({ getTrip: vi.fn(async () => skiDetail()) });
    renderApp('/trips/trip1/edit', api);
    const basics = await screen.findByRole('region', { name: '基本信息' });
    fireEvent.change(within(basics).getByLabelText('结束'), { target: { value: '2027-02-01' } });
    expect(within(basics).getByText('结束日期不能早于出发日期')).toBeTruthy();
    expect((within(basics).getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
