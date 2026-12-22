import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ModuleItem, ModuleWithItems } from '../../src/shared/types';
import { fakeApi } from './fakeApi';
import { renderApp } from './render';

const moduleItem = (over: Partial<ModuleItem> & Pick<ModuleItem, 'id' | 'name' | 'category'>): ModuleItem => ({
  moduleId: 'm-core',
  kind: 'pack',
  per: null,
  visibility: null,
  qty: { type: 'fixed', n: 1 },
  phase: 'outbound',
  noReturn: null,
  note: '',
  sort: 0,
  ...over,
});

const core = (): ModuleWithItems => ({
  id: 'm-core',
  name: '常备',
  description: '每趟都带',
  rule: { mode: 'any', conditions: [{ fact: 'always' }] },
  defaultPer: 'each',
  defaultVisibility: 'private',
  customCategories: [],
  sort: 0,
  items: [
    moduleItem({ id: 'mi-toothpaste', name: '牙膏', category: '洗漱', sort: 1 }),
    moduleItem({ id: 'mi-plug', name: '1 转多插座', category: '电子', per: 'group', visibility: 'public', sort: 2 }),
  ],
});

const editApi = (over = {}) =>
  fakeApi({
    listModules: vi.fn(async () => [core()]),
    deleteModuleItem: vi.fn(async () => undefined),
    restoreModuleItem: vi.fn(async (id: string) => core().items.find((i) => i.id === id)!),
    patchModuleItem: vi.fn(async (id: string, patch: Partial<ModuleItem>) => ({ ...core().items.find((i) => i.id === id)!, ...patch })),
    ...over,
  });

describe('模块编辑', () => {
  it('删除模块 item 后可以撤销', async () => {
    const api = editApi();
    renderApp('/modules/m-core', api);
    fireEvent.click(await screen.findByRole('button', { name: /牙膏/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '删除' }));
    expect(await screen.findByText('已删除「牙膏」')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /牙膏/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    expect(await screen.findByRole('button', { name: /牙膏/ })).toBeTruthy();
    expect(api.restoreModuleItem).toHaveBeenCalledWith('mi-toothpaste');
  });

  it('item 的份数选"跟随默认"时存成 null', async () => {
    const api = editApi();
    renderApp('/modules/m-core', api);
    fireEvent.click(await screen.findByRole('button', { name: /1 转多插座/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(within(dialog).getByRole('radiogroup', { name: '份数' })).getByRole('radio', { name: /跟随默认/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));
    await waitFor(() => expect(api.patchModuleItem).toHaveBeenCalledWith('mi-plug', { per: null }));
  });

  it('名称失焦时保存', async () => {
    const api = editApi({ patchModule: vi.fn(async () => ({ ...core(), name: '常备品' })) });
    renderApp('/modules/m-core', api);
    const name = await screen.findByLabelText('模块名称');
    fireEvent.change(name, { target: { value: '常备品' } });
    fireEvent.blur(name);
    await waitFor(() => expect(api.patchModule).toHaveBeenCalledWith('m-core', { name: '常备品' }));
  });

  it('删除模块：回到列表，可以撤销', async () => {
    const api = editApi({ deleteModule: vi.fn(async () => undefined), restoreModule: vi.fn(async () => core()) });
    const { router } = renderApp('/modules/m-core', api);
    fireEvent.click(await screen.findByRole('button', { name: '删除模块' }));
    expect(await screen.findByText('已删除「常备」')).toBeTruthy();
    await waitFor(() => expect(router.state.location.pathname).toBe('/modules'));
    await screen.findByRole('link', { name: /常备/ });
    const before = vi.mocked(api.listModules).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    await waitFor(() => expect(api.restoreModule).toHaveBeenCalledWith('m-core'));
    await waitFor(() => expect(vi.mocked(api.listModules).mock.calls.length).toBeGreaterThan(before));
  });
});

describe('模块列表', () => {
  it('卡片写明规则、件数、默认份数和可见；新建模块后进入编辑', async () => {
    const created = { ...core(), id: 'm-new', name: '新模块', rule: { mode: 'any' as const, conditions: [] }, items: [] };
    const api = fakeApi({ listModules: vi.fn(async () => [core()]), createModule: vi.fn(async () => created) });
    const { router } = renderApp('/modules', api);
    const card = await screen.findByRole('link', { name: /常备/ });
    expect(card.textContent).toContain('总是');
    expect(card.textContent).toContain('2 样');
    expect(card.textContent).toContain('每人 · 私人');
    fireEvent.click(screen.getByRole('button', { name: '新建模块' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/modules/m-new'));
    expect(api.createModule).toHaveBeenCalledWith({
      name: '新模块',
      rule: { mode: 'any', conditions: [] },
      defaultPer: 'each',
      defaultVisibility: 'private',
    });
  });
});

const beachModule = (): ModuleWithItems => ({
  ...core(),
  id: 'm-beach',
  name: '海边',
  sort: 1,
  items: [moduleItem({ id: 'mi-goggles', moduleId: 'm-beach', name: '泳镜', category: '运动娱乐', sort: 1 })],
});

const quickModuleApi = () =>
  editApi({
    listModules: vi.fn(async () => [core(), beachModule()]),
    addModuleItem: vi.fn(async (_m: string, body: Omit<ModuleItem, 'id' | 'moduleId' | 'sort'>) => ({
      ...body,
      id: `mi-${body.name}`,
      moduleId: 'm-core',
      sort: 9,
    })),
  });

async function openQuick() {
  fireEvent.click(await screen.findByRole('button', { name: '添加' }));
  const dialog = await screen.findByRole('dialog');
  return { dialog, box: within(dialog).getByLabelText('名称') as HTMLInputElement };
}
const typeIn = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
const pressEnter = (box: HTMLElement) => fireEvent.keyDown(box, { key: 'Enter' });

describe('模块里快速添加', () => {
  it('模块里回车连着加，面板不关', async () => {
    const api = quickModuleApi();
    renderApp('/modules/m-core', api);
    const { dialog, box } = await openQuick();
    typeIn(box, '拖鞋');
    pressEnter(box);
    await waitFor(() => expect(box.value).toBe(''));
    typeIn(box, '眼罩');
    pressEnter(box);
    await waitFor(() => expect(api.addModuleItem).toHaveBeenCalledTimes(2));
    expect(api.addModuleItem).toHaveBeenNthCalledWith(1, 'm-core', expect.objectContaining({ name: '拖鞋', category: '其他', per: null }));
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(screen.getByRole('button', { name: /^拖鞋/, hidden: true })).toBeTruthy();
  });

  it('建议来自别的模块，份数跟随本模块默认', async () => {
    const api = quickModuleApi();
    renderApp('/modules/m-core', api);
    const { dialog, box } = await openQuick();
    typeIn(box, '泳');
    const list = await within(dialog).findByRole('list', { name: '建议' });
    fireEvent.click(within(list).getByRole('button', { name: /泳镜/ }));
    await waitFor(() =>
      expect(api.addModuleItem).toHaveBeenCalledWith(
        'm-core',
        expect.objectContaining({ name: '泳镜', category: '运动娱乐', per: null, visibility: null }),
      ),
    );
  });

  it('本模块已有的不重复加，也不出现在建议里', async () => {
    const api = quickModuleApi();
    renderApp('/modules/m-core', api);
    const { dialog, box } = await openQuick();
    typeIn(box, '牙膏');
    pressEnter(box);
    expect(await within(await within(dialog).findByRole('region', { name: '刚加的' })).findByText('「牙膏」已经有了')).toBeTruthy();
    expect(api.addModuleItem).not.toHaveBeenCalled();
    typeIn(box, '牙');
    expect(within(dialog).queryByRole('button', { name: /牙膏/ })).toBeNull();
  });

  it('刚加的可以撤销', async () => {
    const api = quickModuleApi();
    renderApp('/modules/m-core', api);
    const { dialog, box } = await openQuick();
    typeIn(box, '拖鞋');
    pressEnter(box);
    fireEvent.click(await within(dialog).findByRole('button', { name: '撤销「拖鞋」' }));
    await waitFor(() => expect(api.deleteModuleItem).toHaveBeenCalledWith('mi-拖鞋'));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^拖鞋/, hidden: true })).toBeNull());
  });

  it('撤销失败：原因显示在面板里', async () => {
    const api = quickModuleApi();
    vi.mocked(api.deleteModuleItem).mockRejectedValue(new Error('offline'));
    renderApp('/modules/m-core', api);
    const { dialog, box } = await openQuick();
    typeIn(box, '拖鞋');
    pressEnter(box);
    fireEvent.click(await within(dialog).findByRole('button', { name: '撤销「拖鞋」' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('撤销没成功，再试一次');
  });
});
