import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthState } from '../../src/shared/api';
import { ApiError } from '../../src/web/api/client';
import { UNAVAILABLE, clock, guessDeviceName } from '../../src/web/lib/passkey';
import { ANDY, fakeApi } from './fakeApi';
import { MAC_UA, WECHAT_UA } from './fixtures';
import { renderApp } from './render';

vi.mock('@simplewebauthn/browser', () => ({ startAuthentication: vi.fn(), startRegistration: vi.fn() }));

const loggedOut: AuthState = { needsSetup: false, owner: null };
const someOptions = { challengeId: 'c1', options: {} as never };
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';

beforeEach(() => {
  vi.mocked(startAuthentication).mockReset();
  vi.mocked(startRegistration).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('登录', () => {
  it('没登录访问 / 会跳到登录页', async () => {
    const { router } = renderApp('/', fakeApi({ authState: async () => loggedOut }));
    expect(await screen.findByRole('button', { name: '用 passkey 登录' })).toBeTruthy();
    expect(router.state.location.search).toBe('?next=%2F');
  });

  it('还没有主人时，登录页提示用 setup 链接', async () => {
    renderApp('/login', fakeApi({ authState: async () => ({ needsSetup: true, owner: null }) }));
    expect(await screen.findByText(/setup 链接/)).toBeTruthy();
  });

  it('登录成功后回到 next 指定的页面', async () => {
    let state: AuthState = loggedOut;
    const api = fakeApi({
      authState: async () => state,
      loginOptions: async () => someOptions,
      loginVerify: async () => {
        state = { needsSetup: false, owner: ANDY };
        return { owner: ANDY };
      },
    });
    vi.mocked(startAuthentication).mockResolvedValue({ id: 'cred-1' } as never);
    const { router } = renderApp('/login?next=%2F%3Ffrom%3Dlogin', api);
    fireEvent.click(await screen.findByRole('button', { name: '用 passkey 登录' }));
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/?from=login'));
    expect(api.loginVerify).toHaveBeenCalledWith({ challengeId: 'c1', response: { id: 'cred-1' } });
  });

  it('next 不是站内路径时回首页', async () => {
    const api = fakeApi({ authState: async () => loggedOut, loginOptions: async () => someOptions });
    api.loginVerify = vi.fn(async () => {
      vi.mocked(api.authState).mockResolvedValue({ needsSetup: false, owner: ANDY });
      return { owner: ANDY };
    });
    vi.mocked(startAuthentication).mockResolvedValue({ id: 'cred-1' } as never);
    const { router } = renderApp('/login?next=%2F%2Fevil.example', api);
    fireEvent.click(await screen.findByRole('button', { name: '用 passkey 登录' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('用户取消 passkey：只显示"已取消"', async () => {
    // Seeing the passkey sheet and tapping 取消 takes a person seconds.
    let t = 0;
    vi.spyOn(clock, 'now').mockImplementation(() => (t += 2000));
    const api = fakeApi({ authState: async () => loggedOut, loginOptions: async () => someOptions });
    vi.mocked(startAuthentication).mockRejectedValue(new DOMException('The operation was not allowed.', 'NotAllowedError'));
    renderApp('/login', api);
    fireEvent.click(await screen.findByRole('button', { name: '用 passkey 登录' }));
    expect(await screen.findByText('已取消')).toBeTruthy();
    expect(screen.queryByText(/not allowed/)).toBeNull();
    expect(api.loginVerify).not.toHaveBeenCalled();
  });
});

describe('setup 和邀请', () => {
  it('setup：填名字创建 passkey，然后进入首页', async () => {
    let state: AuthState = { needsSetup: true, owner: null };
    const api = fakeApi({
      authState: async () => state,
      setupOptions: async () => someOptions,
      setupVerify: async () => {
        state = { needsSetup: false, owner: ANDY };
        return { owner: ANDY };
      },
    });
    vi.mocked(startRegistration).mockResolvedValue({ id: 'cred-1' } as never);
    const { router } = renderApp('/setup?token=t1', api);
    fireEvent.change(await screen.findByLabelText('你的名字'), { target: { value: ' Andy ' } });
    fireEvent.click(screen.getByRole('button', { name: '创建 passkey' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(api.setupOptions).toHaveBeenCalledWith({ token: 't1', name: 'Andy' });
    // jsdom's user agent is neither an Apple phone, tablet nor Mac.
    expect(api.setupVerify).toHaveBeenCalledWith({ challengeId: 'c1', response: { id: 'cred-1' }, deviceName: '这台设备' });
  });

  it('邀请链接无效或已用过', async () => {
    renderApp('/invite/bad', fakeApi({ inviteInfo: async () => ({ valid: false, forOwnerName: null }) }));
    expect(await screen.findByText('链接无效或已用过')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '创建 passkey' })).toBeNull();
  });

  it('设备链接：写明给谁添加，不用填名字', async () => {
    const api = fakeApi({
      inviteInfo: async () => ({ valid: true, forOwnerName: 'Andy' }),
      inviteOptions: async () => someOptions,
      inviteVerify: async () => ({ owner: ANDY }),
    });
    vi.mocked(startRegistration).mockResolvedValue({ id: 'cred-2' } as never);
    const { router } = renderApp('/invite/tok', api);
    expect(await screen.findByText('给 Andy 添加这台设备')).toBeTruthy();
    expect(screen.queryByLabelText('你的名字')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '创建 passkey' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(api.inviteOptions).toHaveBeenCalledWith({ token: 'tok' });
  });

  it('浏览器里的设备链接：passkey 为主，用不了也能直接登录', async () => {
    const api = fakeApi({
      inviteInfo: async () => ({ valid: true, forOwnerName: 'Andy' }),
      inviteSession: vi.fn(async () => ({ owner: ANDY })),
    });
    const { router } = renderApp(`/invite/${TOKEN}`, api);
    expect(await screen.findByRole('button', { name: '创建 passkey' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '这台设备用不了 passkey？直接登录' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(api.inviteSession).toHaveBeenCalledWith({ token: TOKEN });
  });

  it('按 UA 猜设备名', () => {
    expect(guessDeviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('iPhone');
    expect(guessDeviceName('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 5)).toBe('iPad');
    // iPadOS Safari reports a Mac user agent; only touch support tells them apart.
    expect(guessDeviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('iPad');
    expect(guessDeviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('Mac');
    expect(guessDeviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('这台设备');
  });
});

describe('浏览器用不了 passkey', () => {
  const ownerInvite = () =>
    fakeApi({
      inviteInfo: async () => ({ valid: true, forOwnerName: null }),
      inviteOptions: async () => someOptions,
      inviteVerify: async () => ({ owner: ANDY }),
    });

  async function tapCreate() {
    fireEvent.change(await screen.findByLabelText('你的名字'), { target: { value: 'Mia' } });
    fireEvent.click(screen.getByRole('button', { name: '创建 passkey' }));
  }

  it('微信里打开邀请链接：不给创建按钮，直接说用浏览器打开', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(WECHAT_UA);
    renderApp(`/invite/${TOKEN}`, ownerInvite());
    expect(await screen.findByText('请用浏览器打开')).toBeTruthy();
    expect(screen.getByText(/「微信」里的网页用不了 passkey/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '创建 passkey' })).toBeNull();
  });

  it('点了立刻被浏览器拒绝（没弹出 Face ID）：提示换浏览器，而不是"已取消"', async () => {
    vi.spyOn(clock, 'now').mockReturnValue(0);
    vi.mocked(startRegistration).mockRejectedValue(new DOMException('The operation is not allowed.', 'NotAllowedError'));
    const api = ownerInvite();
    renderApp(`/invite/${TOKEN}`, api);
    await tapCreate();
    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy();
    expect(screen.queryByText('已取消')).toBeNull();
    expect(api.inviteVerify).not.toHaveBeenCalled();
  });

  it('浏览器没有 WebAuthn：提示换浏览器，而不是"再试一次"', async () => {
    vi.stubGlobal('PublicKeyCredential', undefined);
    vi.mocked(startRegistration).mockRejectedValue(new Error('WebAuthn is not supported in this browser'));
    renderApp(`/invite/${TOKEN}`, ownerInvite());
    await tapCreate();
    expect(await screen.findByText(UNAVAILABLE)).toBeTruthy();
  });
});

describe('Mac app', () => {
  const asMacApp = () => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(MAC_UA);
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('登录页：不显示 passkey，粘贴设备链接登录，回到 next', async () => {
    asMacApp();
    let state: AuthState = loggedOut;
    const api = fakeApi({
      authState: async () => state,
      inviteSession: vi.fn(async () => {
        state = { needsSetup: false, owner: ANDY };
        return { owner: ANDY };
      }),
    });
    const { router } = renderApp('/login?next=%2Fmodules', api);
    fireEvent.change(await screen.findByLabelText('设备链接'), {
      target: { value: `https://trippack.example.workers.dev/invite/${TOKEN}` },
    });
    expect(screen.queryByRole('button', { name: '用 passkey 登录' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '登录' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/modules'));
    expect(api.inviteSession).toHaveBeenCalledWith({ token: TOKEN });
  });

  it('登录页：认不出链接就提示，不调接口', async () => {
    asMacApp();
    const api = fakeApi({ authState: async () => loggedOut });
    renderApp('/login', api);
    fireEvent.change(await screen.findByLabelText('设备链接'), { target: { value: '你好' } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));
    expect(await screen.findByText('这不像设备链接，请复制完整的链接')).toBeTruthy();
    expect(api.inviteSession).not.toHaveBeenCalled();
  });

  it('登录页：链接用过了，显示接口的提示', async () => {
    asMacApp();
    const api = fakeApi({
      authState: async () => loggedOut,
      inviteSession: vi.fn(async () => {
        throw new ApiError(403, '链接无效或已用过', 'forbidden');
      }),
    });
    renderApp('/login', api);
    fireEvent.change(await screen.findByLabelText('设备链接'), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));
    expect(await screen.findByText('链接无效或已用过')).toBeTruthy();
  });

  it('邀请页：设备链接一键登录这台 Mac，不弹 passkey', async () => {
    asMacApp();
    const api = fakeApi({
      inviteInfo: async () => ({ valid: true, forOwnerName: 'Andy' }),
      inviteSession: vi.fn(async () => ({ owner: ANDY })),
    });
    const { router } = renderApp(`/invite/${TOKEN}`, api);
    fireEvent.click(await screen.findByRole('button', { name: '登录这台 Mac' }));
    expect(screen.queryByRole('button', { name: '创建 passkey' })).toBeNull();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(api.inviteSession).toHaveBeenCalledWith({ token: TOKEN });
    expect(startRegistration).not.toHaveBeenCalled();
  });

  it('邀请页：主人邀请在 Mac 上只提示去手机打开', async () => {
    asMacApp();
    renderApp(`/invite/${TOKEN}`, fakeApi({ inviteInfo: async () => ({ valid: true, forOwnerName: null }) }));
    expect(await screen.findByText('新主人请在手机上打开这个链接，用 Face ID 创建 passkey。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '创建 passkey' })).toBeNull();
  });
});

describe('路由', () => {
  it('不存在的地址显示中文提示和回首页的链接', async () => {
    renderApp('/no-such-page', fakeApi());
    expect(await screen.findByText('找不到这个页面')).toBeTruthy();
    expect(screen.getByRole('link', { name: '回到行程' }).getAttribute('href')).toBe('/');
  });
});

describe('一级页面', () => {
  it('有 3 个 tab，当前项标了 aria-current', async () => {
    renderApp('/', fakeApi());
    const current = await screen.findByRole('link', { name: '行程' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: '模块' }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('link', { name: '设置' }).getAttribute('href')).toBe('/settings');
  });
});
