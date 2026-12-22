import { describe, expect, it, vi } from 'vitest';
import { createApi } from '../../src/web/api/client';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('接口客户端', () => {
  it('改数据的请求带 x-trippack 和 JSON', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => json({}));
    await createApi(fetchFn).patchItem('i1', { skip: true });
    const [url, init] = fetchFn.mock.calls[0];
    expect([url, init?.method, new Headers(init?.headers).get('x-trippack'), JSON.parse(String(init?.body))]).toEqual([
      '/api/items/i1',
      'PATCH',
      '1',
      { skip: true },
    ]);
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json');
    expect(init?.credentials).toBe('same-origin');
  });

  it('非 2xx 抛 ApiError，带状态码和中文消息', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => json({ error: '这项已被删除', code: 'not_found' }, 404));
    await expect(
      createApi(fetchFn).setCheck('i1', { travelerKey: '*', legId: 'out', checked: true }),
    ).rejects.toMatchObject({ status: 404, message: '这项已被删除', code: 'not_found' });
  });

  it('错误响应不是 JSON 时也给中文消息', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('Bad Gateway', { status: 502 }));
    await expect(createApi(fetchFn).listTrips()).rejects.toMatchObject({ status: 502, message: '出错了' });
  });

  it('网络不通时抛 ApiError，状态码 0，中文消息', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(createApi(fetchFn).getTrip('t1')).rejects.toMatchObject({
      status: 0,
      code: 'network',
      message: '网络不通，请稍后再试',
    });
  });

  it('204 返回 undefined', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    await expect(createApi(fetchFn).deleteItem('i1')).resolves.toBeUndefined();
  });

  it('路径参数会被编码，GET 不带 x-trippack', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => json({ valid: false, forOwnerName: null }));
    await createApi(fetchFn).inviteInfo('a/b?c');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/auth/invite/a%2Fb%3Fc');
    expect(new Headers(init?.headers).has('x-trippack')).toBe(false);
  });
});
