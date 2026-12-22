import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../../src/worker/db/auth';
import { client, makeApp, ownerClient } from './helpers';

const app = makeApp();

/** A second owner, written straight into the database, logged in with its own session cookie. */
async function linClient() {
  const now = new Date();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO owners (id, name, created_at) VALUES (?, ?, ?)').bind('o-lin', 'Mia', now.toISOString()),
    env.DB.prepare('INSERT INTO sessions (token_hash, owner_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(
      await sha256Hex('lin-token'),
      'o-lin',
      new Date(now.getTime() + 90 * 86_400_000).toISOString(),
      now.toISOString(),
    ),
  ]);
  return client(app, { cookie: 'tp_session=lin-token' });
}

describe('API 密钥', () => {
  it('新建密钥：明文只返回这一次，tpk_ 开头；库里只有哈希；列表里没有明文', async () => {
    const andy = await ownerClient(app);
    const { id, token } = await (await andy.post('/api/tokens', { name: 'Claude Code' })).json<{ id: string; token: string }>();
    expect(token).toMatch(/^tpk_[A-Za-z0-9_-]{43}$/);
    const row = await env.DB.prepare('SELECT token_hash FROM api_tokens WHERE id = ?').bind(id).first<{ token_hash: string }>();
    expect(row!.token_hash).toBe(await sha256Hex(token));
    expect(await andy.json('/api/tokens')).toEqual([{ id, name: 'Claude Code', createdAt: expect.any(String), lastUsedAt: null }]);
  });

  it('名称为空返回 400；没登录返回 401', async () => {
    expect((await (await ownerClient(app)).post('/api/tokens', { name: '  ' })).status).toBe(400);
    expect((await client(app).get('/api/tokens')).status).toBe(401);
  });

  it('只能撤销自己的密钥', async () => {
    const andy = await ownerClient(app);
    const { id } = await (await andy.post('/api/tokens', { name: 'x' })).json<{ id: string }>();
    const lin = await linClient();
    expect((await lin.del(`/api/tokens/${id}`)).status).toBe(404);
    expect(await lin.json('/api/tokens')).toEqual([]);
    expect((await andy.del(`/api/tokens/${id}`)).status).toBe(204);
    expect(await andy.json('/api/tokens')).toEqual([]);
  });
});
