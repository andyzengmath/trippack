import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TripDetail } from '../../src/shared/api';
import type { TripItem } from '../../src/shared/types';
import { fakeApi } from './fakeApi';
import { skiDetail, withChecks } from './fixtures';
import { renderApp } from './render';

const itemOf = (d: TripDetail, id: string) => d.items.find((i) => i.id === id)!;
const patched = (d: TripDetail) =>
  vi.fn(async (id: string, patch: Partial<TripItem>) => ({ ...itemOf(d, id), ...patch, edited: true }));

afterEach(() => {
  sessionStorage.clear();
});

describe('编辑 item', () => {
  it('打开"编辑"开关后点一行，打开编辑面板', async () => {
    const api = fakeApi({ getTrip: vi.fn(async () => skiDetail()) });
    renderApp('/trips/trip1', api);
    fireEvent.click(await screen.findByRole('button', { name: '编辑' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /雪镜/ }));
    const dialog = await screen.findByRole('dialog');
    expect((within(dialog).getByLabelText('名称') as HTMLInputElement).value).toBe('雪镜');
    expect(api.setCheck).not.toHaveBeenCalled();
  });

  it('删除之后可以撤销', async () => {
    const api = fakeApi({
      getTrip: vi.fn(async () => skiDetail()),
      deleteItem: vi.fn(async () => undefined),
      restoreItem: vi.fn(async () => skiDetail().items.find((i) => i.id === 'i-goggles')!),
    });
    renderApp('/trips/trip1', api);
    fireEvent.contextMenu(await screen.findByRole('checkbox', { name: /雪镜/ }));
    fireEvent.click(await screen.findByRole('button', { name: '删除' }));
    expect(await screen.findByText('已删除「雪镜」')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /雪镜/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    expect(await screen.findByRole('checkbox', { name: /雪镜/ })).toBeTruthy();
    expect(api.restoreItem).toHaveBeenCalledWith('i-goggles');
  });

  it('标"这次不带"：保存后提示，可以撤销', async () => {
    const d = skiDetail();
    const api = fakeApi({ getTrip: vi.fn(async () => skiDetail()), patchItem: patched(d) });
    renderApp('/trips/trip1', api);
    fireEvent.contextMenu(await screen.findByRole('checkbox', { name: /雪镜/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('switch', { name: '这次不带' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));
    expect(await screen.findByText('这次不带「雪镜」')).toBeTruthy();
    expect(api.patchItem).toHaveBeenCalledWith('i-goggles', { skip: true });
    expect(screen.getByLabelText('行李进度').textContent).toBe('0/5');
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    await waitFor(() => expect(api.patchItem).toHaveBeenLastCalledWith('i-goggles', { skip: false }));
    await waitFor(() => expect(screen.getByLabelText('行李进度').textContent).toBe('0/6'));
  });

  it('出发前点"买"的行：买好了，回到行李里，可以撤销', async () => {
    const d = skiDetail();
    const api = fakeApi({ getTrip: vi.fn(async () => skiDetail()), patchItem: patched(d) });
    renderApp('/trips/trip1', api);
    fireEvent.click(await screen.findByRole('checkbox', { name: /买：雪杖/ }));
    expect(await screen.findByText('「雪杖」买好了')).toBeTruthy();
    expect(api.patchItem).toHaveBeenCalledWith('i-poles', { toBuy: false });
    expect(within(screen.getByRole('group', { name: '滑雪' })).getByRole('checkbox', { name: /雪杖/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    await waitFor(() => expect(api.patchItem).toHaveBeenLastCalledWith('i-poles', { toBuy: true }));
    expect(await screen.findByRole('checkbox', { name: /买：雪杖/ })).toBeTruthy();
  });

  it('名称为空：提示，焦点回到名称，不调接口', async () => {
    const api = fakeApi({ getTrip: vi.fn(async () => skiDetail()) });
    renderApp('/trips/trip1', api);
    fireEvent.click(await screen.findByRole('button', { name: '添加' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '更多设置' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '添加' }));
    expect(within(dialog).getByText('名称不能为空')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByLabelText('名称')));
    expect(api.addItem).not.toHaveBeenCalled();
  });

  it('手动 item 可以记进模块', async () => {
    const d = skiDetail();
    d.modules[0].name = '常备';
    const manual: TripItem = {
      ...itemOf(d, 'i-hotpot'),
      id: 'i-cherry',
      name: '车厘子',
      sourceModuleId: null,
      sourceItemId: null,
      assigneeId: null,
    };
    d.items.push(manual);
    const api = fakeApi({
      getTrip: vi.fn(async () => d),
      promote: vi.fn(async () => ({
        item: { ...manual, sourceItemId: 'mi-1' },
        moduleItem: {
          id: 'mi-1',
          moduleId: 'm-core',
          name: '车厘子',
          category: '食材',
          kind: 'pack' as const,
          per: null,
          visibility: null,
          qty: { type: 'fixed' as const, n: 1 },
          phase: 'outbound' as const,
          noReturn: null,
          note: '',
          sort: 99,
        },
        created: true,
      })),
    });
    renderApp('/trips/trip1', api);
    fireEvent.contextMenu(await screen.findByRole('checkbox', { name: /车厘子/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('记进哪个模块'), { target: { value: 'm-core' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '记进' }));
    expect(await screen.findByText(/已记进「常备」/)).toBeTruthy();
    expect(api.promote).toHaveBeenCalledWith('i-cherry', { moduleId: 'm-core' });
  });

  it('模块带来的 item 没有"记进模块"', async () => {
    renderApp('/trips/trip1', fakeApi({ getTrip: vi.fn(async () => skiDetail()) }));
    fireEvent.contextMenu(await screen.findByRole('checkbox', { name: /雪镜/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText('记进哪个模块')).toBeNull();
  });
});

describe('退房检查页', () => {
  it('退房检查页只列带回去的', async () => {
    renderApp(
      '/trips/trip1/return',
      fakeApi({ getTrip: vi.fn(async () => withChecks(skiDetail(), [['护照', 'tA', 'out'], ['鸡蛋', '*', 'out']])) }),
    );
    expect(await screen.findByRole('checkbox', { name: /护照/ })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /鸡蛋/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /带回的调料/ })).toBeTruthy();
  });

  it('退房检查页的勾记在回程段上', async () => {
    const api = fakeApi({
      getTrip: vi.fn(async () => withChecks(skiDetail(), [['护照', 'tA', 'out']])),
      setCheck: vi.fn(() => new Promise<void>(() => {})),
    });
    renderApp('/trips/trip1/return', api);
    fireEvent.click(await screen.findByRole('checkbox', { name: /护照/ }));
    expect(api.setCheck).toHaveBeenCalledWith('i-passport', { travelerKey: 'tA', legId: 'ret', checked: true });
  });
});
