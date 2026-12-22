import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { AuthState, OwnerInfo } from '../../src/shared/api';
import { loadModules } from '../../src/worker/db/modules';
import { type TestClient, client, cookieOf, countingD1, fakeAuthentication, fakeRegistration, makeApp } from './helpers';

const app = makeApp();
const anon = () => client(app);

async function setupOptions(name = 'Andy') {
  const res = await anon().post('/api/auth/setup/options', { token: 'test-setup-token', name });
  return res.json<{ challengeId: string; options: { rp: { id: string } } }>();
}

async function setup(name = 'Andy', credentialId = 'cred-1') {
  const { challengeId } = await setupOptions(name);
  return anon().post('/api/auth/setup/verify', {
    challengeId,
    response: fakeRegistration(credentialId),
    deviceName: 'iPhone',
  });
}

const countRows = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

/** Creates a one-time "add a device" link for the logged-in owner and returns its token. */
async function deviceToken(andy: TestClient) {
  const [me] = (await andy.json<OwnerInfo[]>('/api/owners')).filter((o) => o.isMe);
  return (await (await andy.post('/api/invites', { forOwnerId: me.id })).json<{ url: string }>()).url.split('/invite/')[1];
}

describe('auth', () => {
  it('一开始需要 setup', async () => {
    expect(await anon().json<AuthState>('/api/auth/state')).toEqual({ needsSetup: true, owner: null });
  });

  it('setup：token 错返回 403；对了就建主人、发 cookie、种模块', async () => {
    expect((await anon().post('/api/auth/setup/options', { token: 'wrong', name: 'Andy' })).status).toBe(403);
    const opt = await setupOptions();
    expect(opt.options.rp.id).toBe('localhost'); // 证明真的 generateRegistrationOptions 能在 workerd 里跑
    const res = await anon().post('/api/auth/setup/verify', {
      challengeId: opt.challengeId,
      response: fakeRegistration('cred-1'),
      deviceName: 'iPhone',
    });
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie')!;
    for (const part of ['tp_session=', 'HttpOnly', 'Secure', 'SameSite=Lax']) expect(cookie).toContain(part);
    expect(await loadModules(env.DB)).toHaveLength(13);
    expect(await client(app, { cookie: cookieOf(res) }).json<AuthState>('/api/auth/state')).toMatchObject({
      needsSetup: false,
      owner: { name: 'Andy' },
    });
  });

  it('有主人之后，setup 一律 403', async () => {
    await setup();
    expect((await anon().post('/api/auth/setup/options', { token: 'test-setup-token', name: 'X' })).status).toBe(403);
  });

  it('challenge 只能用一次，5 分钟过期', async () => {
    const opt = await setupOptions();
    const late = makeApp({ now: () => new Date(Date.now() + 6 * 60_000) });
    const verifyBody = { challengeId: opt.challengeId, response: fakeRegistration('c'), deviceName: 'x' };
    expect((await client(late).post('/api/auth/setup/verify', verifyBody)).status).toBe(400);
    expect((await anon().post('/api/auth/setup/verify', verifyBody)).status).toBe(200);
    expect((await anon().post('/api/auth/setup/verify', verifyBody)).status).toBe(400);
  });

  it('发新 challenge 时清掉过期的，公开接口不会让表无限变大', async () => {
    await env.DB.prepare(
      "INSERT INTO auth_challenges (id, challenge, purpose, payload, expires_at) VALUES ('old', 'x', 'login', '{}', '2000-01-01T00:00:00.000Z')",
    ).run();
    expect((await anon().post('/api/auth/login/options', {})).status).toBe(200);
    expect(await countRows("SELECT COUNT(*) AS n FROM auth_challenges WHERE id = 'old'")).toBe(0);
    expect(await countRows('SELECT COUNT(*) AS n FROM auth_challenges')).toBe(1);
  });

  it('passkey 登录：不认识的返回 401；认识的发 cookie，counter 变成 1', async () => {
    await setup();
    const login = async (credentialId: string) => {
      const { challengeId } = await (await anon().post('/api/auth/login/options')).json<{ challengeId: string }>();
      return anon().post('/api/auth/login/verify', { challengeId, response: fakeAuthentication(credentialId) });
    };
    const unknown = await login('nobody');
    expect([unknown.status, (await unknown.json<{ error: string }>()).error]).toEqual([401, '这个 passkey 不认识']);
    const ok = await login('cred-1');
    expect(ok.status).toBe(200);
    expect(cookieOf(ok)).toMatch(/^tp_session=.+/);
    expect(await countRows("SELECT counter AS n FROM passkeys WHERE id = 'cred-1'")).toBe(1);
  });

  it('没登录返回 401；会话过期返回 401', async () => {
    expect((await anon().get('/api/owners')).status).toBe(401);
    const cookie = cookieOf(await setup());
    expect((await client(app, { cookie }).get('/api/owners')).status).toBe(200);
    const later = makeApp({ now: () => new Date(Date.now() + 91 * 86_400_000) });
    expect((await client(later, { cookie }).get('/api/owners')).status).toBe(401);
  });

  it('改数据的请求没带 x-trippack 返回 403', async () => {
    const res = await app.request('http://localhost/api/auth/login/options', { method: 'POST' }, env);
    expect(res.status).toBe(403);
  });

  it('邀请新主人：链接只能用一次；设备链接给自己加 passkey，主人数量不变', async () => {
    const andy = client(app, { cookie: cookieOf(await setup()) });
    const tokenOf = async (body: object) =>
      (await (await andy.post('/api/invites', body)).json<{ url: string }>()).url.split('/invite/')[1];

    const inviteToken = await tokenOf({});
    expect(await anon().json(`/api/auth/invite/${inviteToken}`)).toEqual({ valid: true, forOwnerName: null });
    const opt = await (await anon().post('/api/auth/invite/options', { token: inviteToken, name: 'Mia' })).json<{
      challengeId: string;
    }>();
    const joined = await anon().post('/api/auth/invite/verify', {
      challengeId: opt.challengeId,
      response: fakeRegistration('cred-2'),
      deviceName: 'iPhone',
    });
    expect(joined.status).toBe(200);
    expect(await countRows('SELECT COUNT(*) AS n FROM owners')).toBe(2);
    expect((await anon().post('/api/auth/invite/options', { token: inviteToken, name: 'Mia' })).status).toBe(403);
    expect(await anon().json(`/api/auth/invite/${inviteToken}`)).toEqual({ valid: false, forOwnerName: null });

    const [me] = (await andy.json<OwnerInfo[]>('/api/owners')).filter((o) => o.isMe);
    const deviceToken = await tokenOf({ forOwnerId: me.id });
    expect(await anon().json(`/api/auth/invite/${deviceToken}`)).toEqual({ valid: true, forOwnerName: 'Andy' });
    const dev = await (await anon().post('/api/auth/invite/options', { token: deviceToken })).json<{ challengeId: string }>();
    const added = await anon().post('/api/auth/invite/verify', {
      challengeId: dev.challengeId,
      response: fakeRegistration('cred-3'),
      deviceName: 'Mac',
    });
    expect(added.status).toBe(200);
    expect(await countRows('SELECT COUNT(*) AS n FROM owners')).toBe(2);
    expect(await countRows(`SELECT COUNT(*) AS n FROM passkeys WHERE owner_id = '${me.id}'`)).toBe(2);
  });

  it('不能删自己最后一个 passkey', async () => {
    const api = client(app, { cookie: cookieOf(await setup()) });
    const [me] = await api.json<OwnerInfo[]>('/api/owners');
    const res = await api.del(`/api/passkeys/${me.passkeys[0].id}`);
    expect(res.status).toBe(409);
    expect((await res.json<{ error: string }>()).error).toBe('这是你最后一个 passkey，删了就登录不了');
  });

  it('dev login 只在 DEV_MODE 下可用', async () => {
    expect((await client(app, { env: { DEV_MODE: undefined } }).post('/api/dev/login')).status).toBe(404);
    expect((await client(app).post('/api/dev/login')).status).toBe(200);
  });

  it('退出登录后 cookie 失效', async () => {
    const cookie = cookieOf(await setup());
    const api = client(app, { cookie });
    expect((await api.post('/api/auth/logout')).status).toBe(204);
    expect((await api.get('/api/owners')).status).toBe(401);
  });

  it('D1 查询预算：setup verify（含种模块）不超过 20 次', async () => {
    const counter = countingD1(env.DB);
    const counted = client(app, { env: { DB: counter.db } });
    const opt = await (await counted.post('/api/auth/setup/options', { token: 'test-setup-token', name: 'Andy' })).json<{
      challengeId: string;
    }>();
    counter.reset();
    const res = await counted.post('/api/auth/setup/verify', {
      challengeId: opt.challengeId,
      response: fakeRegistration('cred-1'),
      deviceName: 'iPhone',
    });
    expect(res.status).toBe(200);
    expect(counter.count()).toBeGreaterThan(0);
    expect(counter.count()).toBeLessThanOrEqual(20);
  });

  it('设备链接直接登录：发 cookie、能用，不建 passkey；同一个链接第二次 403', async () => {
    const andy = client(app, { cookie: cookieOf(await setup()) });
    const token = await deviceToken(andy);
    const res = await anon().post('/api/auth/invite/session', { token });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ owner: { name: 'Andy' } });
    expect(await client(app, { cookie: cookieOf(res) }).json<AuthState>('/api/auth/state')).toMatchObject({
      owner: { name: 'Andy' },
    });
    expect(await countRows('SELECT COUNT(*) AS n FROM passkeys')).toBe(1);
    const again = await anon().post('/api/auth/invite/session', { token });
    expect([again.status, (await again.json<{ error: string }>()).error]).toEqual([403, '链接无效或已用过']);
  });

  it('主人邀请不能直接登录，链接也不会被用掉', async () => {
    const andy = client(app, { cookie: cookieOf(await setup()) });
    const token = (await (await andy.post('/api/invites', {})).json<{ url: string }>()).url.split('/invite/')[1];
    expect((await anon().post('/api/auth/invite/session', { token })).status).toBe(403);
    expect(await anon().json(`/api/auth/invite/${token}`)).toEqual({ valid: true, forOwnerName: null });
  });

  it('过期的设备链接 403', async () => {
    const token = await deviceToken(client(app, { cookie: cookieOf(await setup()) }));
    const later = makeApp({ now: () => new Date(Date.now() + 2 * 86_400_000) });
    expect((await client(later).post('/api/auth/invite/session', { token })).status).toBe(403);
  });

  it('同一个设备链接同时用两次，只有一次成功', async () => {
    const token = await deviceToken(client(app, { cookie: cookieOf(await setup()) }));
    const results = await Promise.all([1, 2].map(() => anon().post('/api/auth/invite/session', { token })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 403]);
    expect(await countRows('SELECT COUNT(*) AS n FROM sessions')).toBe(2);
  });

  it('退出其他所有设备：只删自己别的会话，当前的和别的主人的都留着', async () => {
    expect((await anon().del('/api/sessions/others')).status).toBe(401);
    const andy = client(app, { cookie: cookieOf(await setup()) });
    const mac = client(app, {
      cookie: cookieOf(await anon().post('/api/auth/invite/session', { token: await deviceToken(andy) })),
    });
    const linToken = (await (await andy.post('/api/invites', {})).json<{ url: string }>()).url.split('/invite/')[1];
    const opt = await (await anon().post('/api/auth/invite/options', { token: linToken, name: 'Mia' })).json<{
      challengeId: string;
    }>();
    const joined = await anon().post('/api/auth/invite/verify', {
      challengeId: opt.challengeId,
      response: fakeRegistration('cred-lin'),
      deviceName: 'iPhone',
    });
    const lin = client(app, { cookie: cookieOf(joined) });
    expect(await (await andy.del('/api/sessions/others')).json()).toEqual({ revoked: 1 });
    expect((await mac.get('/api/owners')).status).toBe(401);
    expect((await andy.get('/api/owners')).status).toBe(200);
    expect((await lin.get('/api/owners')).status).toBe(200);
  });
});
