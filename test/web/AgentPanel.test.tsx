import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from './fakeApi';
import { skiDetail } from './fixtures';
import { renderApp } from './render';

type Win = Window & { webkit?: unknown };

const both = [
  { kind: 'claude', label: 'Claude Code', found: true },
  { kind: 'codex', label: 'Codex', found: true },
];

let posted: ReturnType<typeof vi.fn>;

beforeEach(() => {
  posted = vi.fn();
  (window as Win).webkit = { messageHandlers: { tripPackAgent: { postMessage: posted } } };
});

afterEach(() => {
  delete (window as Win).webkit;
});

/** What the Mac app sends to the page. */
const agentEvent = (detail: unknown) =>
  act(() => {
    window.dispatchEvent(new CustomEvent('tp:agent', { detail }));
  });

/** Waits for the page, opens the panel and answers the status request (both agents found, token saved). */
async function open(status: Record<string, unknown> = {}) {
  await screen.findByRole('heading', { level: 1 });
  agentEvent({ type: 'toggle' });
  agentEvent({ type: 'status', agents: both, current: 'claude', hasToken: true, running: false, ...status });
  return screen.getByRole('complementary', { name: '助手' });
}

function send(text: string) {
  const box = screen.getByLabelText('给助手的话');
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: 'Enter' });
}

const sends = () => posted.mock.calls.map(([m]) => m).filter((m) => m.type === 'send');
const noTrips = () => fakeApi({ listTrips: async () => [] });

describe('助手面板', () => {
  it('没有桥接时不显示助手', async () => {
    delete (window as Win).webkit;
    renderApp('/', noTrips());
    await screen.findByRole('heading', { level: 1 });
    agentEvent({ type: 'toggle' });
    expect(screen.queryByRole('complementary', { name: '助手' })).toBeNull();
  });

  it('打开时问状态；没有密钥就建一个交给 Mac', async () => {
    const api = fakeApi({ listTrips: async () => [], createToken: vi.fn(async () => ({ id: 't', token: 'tpk_x' })) });
    renderApp('/', api);
    await screen.findByRole('heading', { level: 1 });
    agentEvent({ type: 'toggle' });
    expect(posted).toHaveBeenCalledWith({ type: 'status' });
    agentEvent({ type: 'status', agents: both, current: 'claude', hasToken: false, running: false });
    await waitFor(() => expect(posted).toHaveBeenCalledWith({ type: 'setToken', token: 'tpk_x' }));
    expect(api.createToken).toHaveBeenCalledWith({ name: 'Mac 聊天框' });
    expect(api.createToken).toHaveBeenCalledTimes(1);
  });

  it('打开时焦点在输入框；Esc 关上，再打开记录还在', async () => {
    renderApp('/', noTrips());
    const panel = await open();
    expect(document.activeElement).toBe(screen.getByLabelText('给助手的话'));
    send('你好');
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(screen.queryByRole('complementary', { name: '助手' })).toBeNull();
    agentEvent({ type: 'toggle' });
    expect(screen.getByText('你好')).toBeTruthy();
  });

  it('在行程页发消息带上当前行程；文字拼成一条；工具一行；写过东西就刷新', async () => {
    const detail = skiDetail();
    renderApp(`/trips/${detail.trip.id}`, fakeApi({ getTrip: async () => detail }));
    await open();
    const refreshed = vi.fn();
    window.addEventListener('tp:refresh', refreshed);
    send('把机票导进来');
    expect(posted).toHaveBeenCalledWith({
      type: 'send',
      prompt: '把机票导进来',
      context: { path: `/trips/${detail.trip.id}`, tripId: detail.trip.id },
    });
    expect(screen.getByText('助手正在处理…')).toBeTruthy();
    agentEvent({ type: 'text', text: '好的，' });
    agentEvent({ type: 'text', text: '正在找' });
    agentEvent({ type: 'tool', summary: '添加或更新行程项「UA 1234」', writes: true });
    agentEvent({ type: 'done' });
    expect(screen.getByText('好的，正在找')).toBeTruthy();
    expect(screen.getByText('添加或更新行程项「UA 1234」')).toBeTruthy();
    expect(screen.queryByText('助手正在处理…')).toBeNull();
    expect(refreshed).toHaveBeenCalledTimes(1);
    window.removeEventListener('tp:refresh', refreshed);
  });

  it('只读的一轮不刷新；只有新对话的第一句带上下文', async () => {
    renderApp('/', noTrips());
    await open();
    const refreshed = vi.fn();
    window.addEventListener('tp:refresh', refreshed);
    send('有几趟行程');
    agentEvent({ type: 'tool', summary: '查看行程列表', writes: false });
    agentEvent({ type: 'done' });
    send('谢谢');
    agentEvent({ type: 'done' });
    fireEvent.click(screen.getByRole('button', { name: '新对话' }));
    send('再来');
    expect(sends()).toEqual([
      { type: 'send', prompt: '有几趟行程', context: { path: '/' } },
      { type: 'send', prompt: '谢谢' },
      { type: 'send', prompt: '再来', context: { path: '/' } },
    ]);
    expect(refreshed).not.toHaveBeenCalled();
    window.removeEventListener('tp:refresh', refreshed);
  });

  it('输入法组字时按回车不发送', async () => {
    renderApp('/', noTrips());
    await open();
    const box = screen.getByLabelText('给助手的话');
    fireEvent.change(box, { target: { value: 'ji' } });
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    // Safari (and so the Mac app's web view) reports the Enter that commits a candidate as keyCode 229, isComposing false.
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(sends()).toEqual([]);
  });

  it('运行中可以停止；新对话清空并通知 Mac', async () => {
    renderApp('/', noTrips());
    await open();
    send('帮我看看');
    fireEvent.click(screen.getByRole('button', { name: '停止' }));
    expect(posted).toHaveBeenCalledWith({ type: 'stop' });
    agentEvent({ type: 'done' });
    expect(screen.getByText('帮我看看')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '新对话' }));
    expect(screen.queryByText('帮我看看')).toBeNull();
    expect(posted).toHaveBeenCalledWith({ type: 'reset' });
  });

  it('出错时显示原因并结束这一轮；写过东西照样刷新', async () => {
    renderApp('/', noTrips());
    await open();
    const refreshed = vi.fn();
    window.addEventListener('tp:refresh', refreshed);
    send('导入');
    agentEvent({ type: 'tool', summary: '新建行程「东京」', writes: true });
    agentEvent({ type: 'error', message: '额度用完了' });
    expect(screen.getByText('出错了：额度用完了')).toBeTruthy();
    expect(screen.getByRole('button', { name: '发送' })).toBeTruthy();
    expect(refreshed).toHaveBeenCalledTimes(1);
    window.removeEventListener('tp:refresh', refreshed);
  });

  it('没找到 agent 时给出提示，输入框禁用', async () => {
    renderApp('/', noTrips());
    await open({ agents: both.map((a) => ({ ...a, found: false })), current: null });
    expect(screen.getByText('没找到 Claude Code 或 Codex。装好其中一个并登录以后，再打开这里。')).toBeTruthy();
    expect((screen.getByLabelText('给助手的话') as HTMLTextAreaElement).disabled).toBe(true);
  });

  it('密钥失效时可以重新连接', async () => {
    const api = fakeApi({ listTrips: async () => [], createToken: vi.fn(async () => ({ id: 't', token: 'tpk_new' })) });
    renderApp('/', api);
    await open();
    send('你好');
    agentEvent({ type: 'needToken' });
    expect(screen.getByText('连接已失效')).toBeTruthy();
    expect(screen.getByRole('button', { name: '发送' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '重新连接' }));
    await waitFor(() => expect(posted).toHaveBeenCalledWith({ type: 'setToken', token: 'tpk_new' }));
    expect(api.createToken).toHaveBeenCalledWith({ name: 'Mac 聊天框' });
    expect(screen.queryByText('连接已失效')).toBeNull();
  });

  it('密钥失效：还没聊起来就重新带上下文，聊到一半就接着聊', async () => {
    renderApp('/', noTrips());
    await open();
    send('第一句');
    agentEvent({ type: 'needToken' });
    send('再试');
    agentEvent({ type: 'text', text: '好的' });
    agentEvent({ type: 'done' });
    send('然后');
    agentEvent({ type: 'needToken' });
    send('接着');
    expect(sends()).toEqual([
      { type: 'send', prompt: '第一句', context: { path: '/' } },
      { type: 'send', prompt: '再试', context: { path: '/' } },
      { type: 'send', prompt: '然后' },
      { type: 'send', prompt: '接着' },
    ]);
  });

  it('切换到 Codex；没找到的那个不能选', async () => {
    renderApp('/', noTrips());
    await open();
    expect(screen.getByRole('button', { name: 'Claude Code' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Codex' }));
    expect(posted).toHaveBeenCalledWith({ type: 'setAgent', agent: 'codex' });
    agentEvent({ type: 'status', agents: [both[0], { ...both[1], found: false }], current: 'claude', hasToken: true, running: false });
    expect((screen.getByRole('button', { name: 'Codex' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('助手改了数据以后页面重新加载', () => {
  it.each([
    ['行程列表', '/', 'listTrips'],
    ['模块', '/modules', 'listModules'],
    ['行程', `/trips/${skiDetail().trip.id}`, 'getTrip'],
  ] as const)('%s', async (_, path, method) => {
    const api = fakeApi({ listTrips: async () => [], listModules: async () => [], getTrip: async () => skiDetail() });
    renderApp(path, api);
    await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(api[method]).toHaveBeenCalledTimes(1));
    act(() => {
      window.dispatchEvent(new Event('tp:refresh'));
    });
    await waitFor(() => expect(api[method]).toHaveBeenCalledTimes(2));
  });
});
