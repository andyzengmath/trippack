import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { OwnerInfo } from '../../src/shared/api';
import { ApiError } from '../../src/web/api/client';
import { fakeApi } from './fakeApi';
import { renderApp } from './render';

const owners: OwnerInfo[] = [
  {
    id: 'o1',
    name: 'Andy',
    isMe: true,
    passkeys: [
      { id: 'pk1', deviceName: 'iPhone', createdAt: '2026-12-01T10:00:00Z', lastUsedAt: '2026-12-10T08:00:00Z' },
      { id: 'pk2', deviceName: 'Mac', createdAt: '2026-12-02T10:00:00Z', lastUsedAt: null },
    ],
  },
  { id: 'o2', name: 'Mia', isMe: false, passkeys: [{ id: 'pk3', deviceName: 'iPhone', createdAt: '2026-12-03T10:00:00Z', lastUsedAt: null }] },
];

const settingsApi = (over: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi({
    owners: vi.fn(async () => owners),
    getSettings: vi.fn(async () => ({ longFlightHours: 5, homeCountry: 'US' })),
    importData: vi.fn(async () => ({ modules: 13, trips: 3 })),
    deletePasskey: vi.fn(async () => undefined),
    listTokens: vi.fn(async () => []),
    ...over,
  });

const pick = (input: HTMLElement, file: File) => fireEvent.change(input, { target: { files: [file] } });

describe('设置', () => {
  it('导入的文件不是 JSON：提示，不调接口', async () => {
    const api = settingsApi();
    renderApp('/settings', api);
    pick(await screen.findByLabelText('导入备份'), new File(['oops'], 'x.json', { type: 'application/json' }));
    expect(await screen.findByText('不是有效的备份文件')).toBeTruthy();
    expect(api.importData).not.toHaveBeenCalled();
  });

  it('导入前要确认，确认框写明文件名', async () => {
    const api = settingsApi();
    renderApp('/settings', api);
    const doc = { app: 'trippack', version: 1 };
    pick(await screen.findByLabelText('导入备份'), new File([JSON.stringify(doc)], 'trippack-backup-2026-12-11.json', { type: 'application/json' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/「trippack-backup-2026-12-11\.json」/)).toBeTruthy();
    expect(api.importData).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '替换' }));
    await waitFor(() => expect(api.importData).toHaveBeenCalledWith(doc));
    expect(await screen.findByText('已导入 13 个模块、3 趟行程')).toBeTruthy();
  });

  it('导入被服务端拒绝：显示它给的提示', async () => {
    const api = settingsApi({
      importData: vi.fn(async () => {
        throw new ApiError(400, '备份文件内容不完整：行程「x」的数据对不上', 'invalid');
      }),
    });
    renderApp('/settings', api);
    pick(await screen.findByLabelText('导入备份'), new File(['{}'], 'b.json', { type: 'application/json' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '替换' }));
    expect(await screen.findByText('备份文件内容不完整：行程「x」的数据对不上')).toBeTruthy();
  });

  it('删除 passkey 要确认，写明设备名', async () => {
    const api = settingsApi();
    renderApp('/settings', api);
    fireEvent.click(await screen.findByRole('button', { name: '删除 passkey「iPhone」' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('删除「iPhone」这个 passkey？之后它不能再登录。')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));
    await waitFor(() => expect(api.deletePasskey).toHaveBeenCalledWith('pk1'));
  });

  it('删最后一个 passkey 被拒：显示接口的提示', async () => {
    const api = settingsApi({
      deletePasskey: vi.fn(async () => {
        throw new ApiError(409, '这是你最后一个 passkey，删了就登录不了', 'conflict');
      }),
    });
    renderApp('/settings', api);
    fireEvent.click(await screen.findByRole('button', { name: '删除 passkey「Mac」' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '删除' }));
    expect(await screen.findByText('这是你最后一个 passkey，删了就登录不了')).toBeTruthy();
  });

  it('长途飞行阈值用 ± 调，改了就保存', async () => {
    const api = settingsApi({ patchSettings: vi.fn(async () => ({ longFlightHours: 6, homeCountry: 'US' })) });
    renderApp('/settings', api);
    fireEvent.click(await screen.findByRole('button', { name: '长途飞行多 1 小时' }));
    await waitFor(() => expect(api.patchSettings).toHaveBeenCalledWith({ longFlightHours: 6 }));
    expect(screen.getByText('6 小时')).toBeTruthy();
  });

  it('退出登录回到登录页', async () => {
    const api = settingsApi({ logout: vi.fn(async () => undefined) });
    const { router } = renderApp('/settings', api);
    fireEvent.click(await screen.findByRole('button', { name: '退出登录' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(api.logout).toHaveBeenCalled();
  });

  it('退出其他所有设备：先确认，再提示退出了几台', async () => {
    const api = settingsApi({ revokeOtherSessions: vi.fn(async () => ({ revoked: 2 })) });
    renderApp('/settings', api);
    fireEvent.click(await screen.findByRole('button', { name: '退出其他所有设备' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('其他设备上的 TripPack 都会退出登录，要重新登录。')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '退出' }));
    expect(await screen.findByText('已退出 2 台设备')).toBeTruthy();
    expect(api.revokeOtherSessions).toHaveBeenCalledTimes(1);
  });

  it('Agent 连接：新建后显示一次密钥；撤销要确认', async () => {
    const api = settingsApi({
      listTokens: vi.fn(async () => [{ id: 't1', name: '旧电脑', createdAt: '2026-12-01T10:00:00Z', lastUsedAt: null }]),
      createToken: vi.fn(async () => ({ id: 't2', token: 'tpk_abc' })),
      deleteToken: vi.fn(async () => undefined),
    });
    renderApp('/settings', api);
    expect(await screen.findByText('还没用过')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('密钥名称'), { target: { value: 'Claude Code' } });
    fireEvent.click(screen.getByRole('button', { name: '新建密钥' }));
    expect(await screen.findByText('tpk_abc')).toBeTruthy();
    expect(api.createToken).toHaveBeenCalledWith({ name: 'Claude Code' });
    fireEvent.click(screen.getByRole('button', { name: '撤销密钥「旧电脑」' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('撤销「旧电脑」以后，用它的 agent 就连不上了。')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '撤销' }));
    await waitFor(() => expect(api.deleteToken).toHaveBeenCalledWith('t1'));
  });
});
