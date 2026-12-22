import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import worker from '../../src/worker/index';

it('GET /api/health 返回 ok', async () => {
  const res = await worker.fetch(new Request('http://localhost/api/health'), env, createExecutionContext());
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
