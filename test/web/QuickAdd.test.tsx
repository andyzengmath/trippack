import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Api } from '../../src/web/api/client';
import { ApiError } from '../../src/web/api/client';
import type { ModuleItem, ModuleWithItems, TripItem } from '../../src/shared/types';
import { fakeApi } from './fakeApi';
import { skiDetail } from './fixtures';
import { renderApp } from './render';

const moduleItem = (moduleId: string, sort: number, over: Partial<ModuleItem> & Pick<ModuleItem, 'name' | 'category'>): ModuleItem => ({
  id: `${moduleId}-${sort}`,
  moduleId,
  kind: 'pack',
  per: null,
  visibility: null,
  qty: { type: 'fixed', n: 1 },
  phase: 'outbound',
  noReturn: null,
  note: '',
  sort,
  ...over,
});

const modules = (): ModuleWithItems[] => [
  {
    id: 'm-core',
    name: '基础必备',
    description: '',
    rule: { mode: 'any', conditions: [{ fact: 'always' }] },
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: [],
    sort: 0,
    items: [moduleItem('m-core', 1, { name: '护照', category: '证件和卡' })],
  },
  {
    id: 'm-beach',
    name: '海边',
    description: '',
    rule: { mode: 'any', conditions: [{ fact: 'always' }] },
    defaultPer: 'each',
    defaultVisibility: 'private',
    customCategories: [],
    sort: 1,
    items: [
      moduleItem('m-beach', 1, { name: '泳镜', category: '运动娱乐' }),
      moduleItem('m-beach', 2, { name: '泳帽', category: '运动娱乐' }),
      moduleItem('m-beach', 3, { name: '防晒霜', category: '药和护肤', qty: { type: 'fixed', n: 2 }, note: '小瓶' }),
    ],
  },
];

const base = skiDetail().items.find((i) => i.id === 'i-passport')!;
const created = (body: Record<string, unknown>): TripItem =>
  ({ ...base, id: `i-${String(body.name)}`, sourceModuleId: null, ...body }) as TripItem;

const quickApi = (over: Partial<Api> = {}) =>
  fakeApi({
    getTrip: vi.fn(async () => skiDetail()),
    listModules: vi.fn(async () => modules()),
    addItem: vi.fn(async (_tripId: string, body: Record<string, unknown>) => created(body)),
    deleteItem: vi.fn(async () => undefined),
    ...over,
  } as Partial<Api>);

async function open() {
  fireEvent.click(await screen.findByRole('button', { name: '添加' }));
  const dialog = await screen.findByRole('dialog');
  const box = within(dialog).getByLabelText('名称') as HTMLInputElement;
  return { dialog, box };
}
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
const enter = (box: HTMLElement) => fireEvent.keyDown(box, { key: 'Enter' });
const addedNames = (api: Api) => vi.mocked(api.addItem).mock.calls.map(([, body]) => body.name);

afterEach(() => {
  sessionStorage.clear();
});

describe('快速添加', () => {
  it('回车添加，输入框清空、面板不关，下一项接着加', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    await waitFor(() => expect(document.activeElement).toBe(box));
    type(box, '车厘子');
    enter(box);
    await waitFor(() => expect(api.addItem).toHaveBeenCalledWith('trip1', { name: '车厘子', category: '其他', phase: 'outbound' }));
    await waitFor(() => expect(box.value).toBe(''));
    expect(screen.getByRole('dialog')).toBe(dialog);
    type(box, '拖鞋');
    enter(box);
    await waitFor(() => expect(api.addItem).toHaveBeenCalledTimes(2));
    const recent = await within(dialog).findByRole('region', { name: '刚加的' });
    await waitFor(() => expect(recent.textContent).toMatch(/拖鞋.*车厘子/));
    const other = screen.getByRole('group', { name: '其他', hidden: true });
    expect(within(other).getByRole('checkbox', { name: /车厘子/, hidden: true })).toBeTruthy();
  });

  it('输入法还在选字时回车不添加', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { box } = await open();
    type(box, '拖鞋');
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 });
    await new Promise((r) => setTimeout(r, 20));
    expect(api.addItem).not.toHaveBeenCalled();
    expect(box.value).toBe('拖鞋');
  });

  it('粘贴多行变成一串，回车一次全加上', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { box } = await open();
    fireEvent.paste(box, { clipboardData: { getData: () => '- 牙刷\n- 拖鞋\n\n3. 眼罩' } });
    expect(box.value).toBe('牙刷、拖鞋、眼罩');
    enter(box);
    await waitFor(() => expect(addedNames(api)).toEqual(['牙刷', '拖鞋', '眼罩']));
  });

  it('认得的名字自动用模块里的类别和设置', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { box } = await open();
    await waitFor(() => expect(api.listModules).toHaveBeenCalled());
    type(box, '防晒霜');
    enter(box);
    await waitFor(() =>
      expect(api.addItem).toHaveBeenCalledWith('trip1', {
        name: '防晒霜',
        category: '药和护肤',
        kind: 'pack',
        per: 'each',
        visibility: 'private',
        qty: { type: 'fixed', n: 2 },
        phase: 'outbound',
        note: '小瓶',
      }),
    );
  });

  it('已经在清单里的不重复加', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '护照');
    enter(box);
    expect(await within(await within(dialog).findByRole('region', { name: '刚加的' })).findByText('「护照」已经有了')).toBeTruthy();
    expect(api.addItem).not.toHaveBeenCalled();
  });

  it('边打字边出建议，点一下就加', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '泳');
    const list = await within(dialog).findByRole('list', { name: '建议' });
    expect(within(list).getByRole('button', { name: /泳镜/ })).toBeTruthy();
    expect(within(list).getByRole('button', { name: /泳帽/ })).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: /泳镜/ }));
    await waitFor(() => expect(api.addItem).toHaveBeenCalledWith('trip1', expect.objectContaining({ name: '泳镜', category: '运动娱乐' })));
    await waitFor(() => expect(box.value).toBe(''));
    type(box, '泳');
    const again = await within(dialog).findByRole('list', { name: '建议' });
    await waitFor(() => expect(within(again).queryByRole('button', { name: /泳镜/ })).toBeNull());
    expect(within(again).getByRole('button', { name: /泳帽/ })).toBeTruthy();
  });

  it('刚加的可以撤销', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '车厘子');
    enter(box);
    fireEvent.click(await within(dialog).findByRole('button', { name: '撤销「车厘子」' }));
    await waitFor(() => expect(api.deleteItem).toHaveBeenCalledWith('i-车厘子'));
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: '撤销「车厘子」' })).toBeNull());
    expect(screen.queryByRole('checkbox', { name: /车厘子/, hidden: true })).toBeNull();
  });

  it('加失败：没加上的名字回到输入框，显示原因', async () => {
    const addItem = vi
      .fn()
      .mockImplementationOnce(async (_t: string, body: Record<string, unknown>) => created(body))
      .mockRejectedValueOnce(new ApiError(400, '名称不能为空', 'bad_request'));
    const api = quickApi({ addItem } as Partial<Api>);
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '牙刷、拖鞋、眼罩');
    enter(box);
    expect((await within(dialog).findByRole('alert')).textContent).toBe('名称不能为空');
    expect(addItem).toHaveBeenCalledTimes(2);
    expect(box.value).toBe('拖鞋、眼罩');
  });

  it('超过 60 个字的跳过并提示', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, `${'长'.repeat(61)}、拖鞋`);
    enter(box);
    expect((await within(dialog).findByRole('alert')).textContent).toContain('太长了，最多 60 个字');
    await waitFor(() => expect(addedNames(api)).toEqual(['拖鞋']));
  });

  it('类别选了以后，下次打开还是它', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    let { dialog, box } = await open();
    expect((within(dialog).getByLabelText('类别') as HTMLSelectElement).value).toBe('其他');
    fireEvent.change(within(dialog).getByLabelText('类别'), { target: { value: '食材' } });
    type(box, '车厘子');
    enter(box);
    await waitFor(() => expect(api.addItem).toHaveBeenCalledWith('trip1', expect.objectContaining({ category: '食材' })));
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    ({ dialog, box } = await open());
    expect((within(dialog).getByLabelText('类别') as HTMLSelectElement).value).toBe('食材');
  });

  it('更多设置：带上输入的名字和类别，打开完整表单', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '车厘子');
    fireEvent.change(within(dialog).getByLabelText('类别'), { target: { value: '食材' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '更多设置' }));
    expect((within(dialog).getByLabelText('名称') as HTMLInputElement).value).toBe('车厘子');
    expect((within(dialog).getByLabelText('类别') as HTMLSelectElement).value).toBe('食材');
    fireEvent.click(within(dialog).getByRole('button', { name: '添加' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.addItem).toHaveBeenCalledTimes(1);
    expect(api.addItem).toHaveBeenCalledWith('trip1', expect.objectContaining({ name: '车厘子', category: '食材' }));
  });

  it('模块没读到也能加', async () => {
    const api = quickApi({ listModules: vi.fn(async () => Promise.reject(new Error('offline'))) });
    renderApp('/trips/trip1', api);
    const { box } = await open();
    type(box, '拖鞋');
    enter(box);
    await waitFor(() => expect(api.addItem).toHaveBeenCalledWith('trip1', expect.objectContaining({ name: '拖鞋', category: '其他' })));
  });

  it('连按两次回车只加一次', async () => {
    const api = quickApi({ addItem: vi.fn(() => new Promise<TripItem>(() => {})) });
    renderApp('/trips/trip1', api);
    const { box } = await open();
    type(box, '拖鞋');
    enter(box);
    enter(box);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.addItem).toHaveBeenCalledTimes(1);
  });

  it('完成：把框里剩下的加上再关', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '拖鞋');
    fireEvent.click(within(dialog).getByRole('button', { name: '完成' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.addItem).toHaveBeenCalledWith('trip1', expect.objectContaining({ name: '拖鞋' }));
  });

  it('空着回车什么都不做', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '  ');
    enter(box);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.addItem).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('添加还没回来时接着打的字不会丢，回车排队接着加', async () => {
    let finish: (item: TripItem) => void = () => {};
    const addItem = vi
      .fn()
      .mockImplementationOnce((_t: string, body: Record<string, unknown>) => new Promise<TripItem>((r) => (finish = () => r(created(body)))))
      .mockImplementation(async (_t: string, body: Record<string, unknown>) => created(body));
    const api = quickApi({ addItem } as Partial<Api>);
    renderApp('/trips/trip1', api);
    const { box } = await open();
    type(box, '拖鞋');
    enter(box);
    await waitFor(() => expect(addItem).toHaveBeenCalledTimes(1));
    type(box, '眼罩');
    enter(box);
    type(box, '雨伞');
    finish(created({ name: '拖鞋' }));
    await waitFor(() => expect(addedNames(api)).toEqual(['拖鞋', '眼罩']));
    await waitFor(() => expect(box.value).toBe('雨伞'));
  });

  it('加失败时，回到输入框的名字不会盖掉之后打的字', async () => {
    let fail: () => void = () => {};
    const addItem = vi.fn(() => new Promise<TripItem>((_r, reject) => (fail = () => reject(new ApiError(500, '出错了', 'error')))));
    const api = quickApi({ addItem } as Partial<Api>);
    renderApp('/trips/trip1', api);
    const { box } = await open();
    type(box, '拖鞋');
    enter(box);
    await waitFor(() => expect(addItem).toHaveBeenCalledTimes(1));
    type(box, '雨伞');
    fail();
    await waitFor(() => expect(box.value).toBe('拖鞋、雨伞'));
  });

  it('撤销失败：原因显示在面板里，这一行留着', async () => {
    const api = quickApi({ deleteItem: vi.fn(async () => Promise.reject(new ApiError(500, '出错了', 'error'))) });
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '车厘子');
    enter(box);
    fireEvent.click(await within(dialog).findByRole('button', { name: '撤销「车厘子」' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('撤销没成功，再试一次');
    expect(within(dialog).getByRole('button', { name: '撤销「车厘子」' })).toBeTruthy();
  });

  it('退房检查页：去程带着的东西也能加进要带回的', async () => {
    const api = quickApi();
    renderApp('/trips/trip1/return', api);
    const { box } = await open();
    type(box, '火锅底料');
    enter(box);
    await waitFor(() => expect(api.addItem).toHaveBeenCalledWith('trip1', { name: '火锅底料', category: '其他', phase: 'return' }));
  });

  it('退房检查页添加默认是回程', async () => {
    const api = quickApi();
    renderApp('/trips/trip1/return', api);
    const { dialog, box } = await open();
    type(box, '拖鞋');
    enter(box);
    await waitFor(() => expect(api.addItem).toHaveBeenCalledWith('trip1', { name: '拖鞋', category: '其他', phase: 'return' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '更多设置' }));
    expect(within(dialog).getByRole('radio', { name: '回程' }).getAttribute('aria-checked')).toBe('true');
  });

  it('更多设置以后焦点在完整表单的名称上', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '车厘子');
    fireEvent.click(within(dialog).getByRole('button', { name: '更多设置' }));
    const name = within(dialog).getByLabelText('名称') as HTMLInputElement;
    expect(name.value).toBe('车厘子');
    await waitFor(() => expect(document.activeElement).toBe(name));
  });

  it('撤销以后焦点回到输入框', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '车厘子');
    enter(box);
    const undo = await within(dialog).findByRole('button', { name: '撤销「车厘子」' });
    undo.focus();
    fireEvent.click(undo);
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: '撤销「车厘子」' })).toBeNull());
    expect(document.activeElement).toBe(box);
  });

  it('框里有好几样时，更多设置不能点，并说明原因', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '牙刷、拖鞋');
    expect((within(dialog).getByRole('button', { name: '更多设置' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(dialog).getByText('更多设置一次只能设一样')).toBeTruthy();
    type(box, '牙刷');
    expect((within(dialog).getByRole('button', { name: '更多设置' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('粘贴插到光标处，选中的字被替换', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { box } = await open();
    const paste = () => fireEvent.paste(box, { clipboardData: { getData: () => '牙刷\n拖鞋' } });
    type(box, '雨伞、帽子');
    box.setSelectionRange(3, 3);
    paste();
    expect(box.value).toBe('雨伞、牙刷、拖鞋、帽子');
    type(box, '旧的');
    box.setSelectionRange(0, 2);
    paste();
    expect(box.value).toBe('牙刷、拖鞋');
  });

  it('刚加的写出每样加进了哪个类别', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    await waitFor(() => expect(api.listModules).toHaveBeenCalled());
    type(box, '防晒霜');
    enter(box);
    const recent = await within(dialog).findByRole('region', { name: '刚加的' });
    await waitFor(() => expect(within(recent).getByText('药和护肤')).toBeTruthy());
  });

  it('已经有了用清单里的写法；标着这次不带的也说出来', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, 'hdmi线');
    enter(box);
    expect(await within(await within(dialog).findByRole('region', { name: '刚加的' })).findByText('「HDMI 线」已经有了，标着这次不带')).toBeTruthy();
  });

  it('加好和已经有了都会读给读屏', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '车厘子');
    enter(box);
    await waitFor(() => expect(within(dialog).getByRole('status').textContent).toBe('已添加「车厘子」'));
    type(box, '护照');
    enter(box);
    await waitFor(() => expect(within(dialog).getByRole('status').textContent).toBe('「护照」已经有了'));
  });

  it('建议按钮的名字、类别和模块分开读', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '泳');
    expect(await within(dialog).findByRole('button', { name: '泳镜，运动娱乐 · 海边' })).toBeTruthy();
  });

  it('还在保存时点完成，加好就关', async () => {
    let finish: () => void = () => {};
    const addItem = vi.fn((_t: string, body: Record<string, unknown>) => new Promise<TripItem>((r) => (finish = () => r(created(body)))));
    const api = quickApi({ addItem } as Partial<Api>);
    renderApp('/trips/trip1', api);
    const { dialog, box } = await open();
    type(box, '拖鞋');
    enter(box);
    fireEvent.click(within(dialog).getByRole('button', { name: '完成' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('dialog')).toBe(dialog);
    finish();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(addItem).toHaveBeenCalledTimes(1);
  });

  it('完整表单里选的类别，下次快速添加也用它', async () => {
    const api = quickApi();
    renderApp('/trips/trip1', api);
    let { dialog } = await open();
    fireEvent.click(within(dialog).getByRole('button', { name: '更多设置' }));
    fireEvent.change(within(dialog).getByLabelText('名称'), { target: { value: '车厘子' } });
    fireEvent.change(within(dialog).getByLabelText('类别'), { target: { value: '食材' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '添加' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    ({ dialog } = await open());
    expect((within(dialog).getByLabelText('类别') as HTMLSelectElement).value).toBe('食材');
  });
});
