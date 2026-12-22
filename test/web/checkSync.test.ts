import { describe, expect, it, vi } from 'vitest';
import { createCheckSync } from '../../src/web/lib/checkSync';

function deferred() {
  let resolve!: () => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('打勾同步', () => {
  it('请求在路上时连点：最后的状态和已发的一样，就不补发', async () => {
    const d1 = deferred();
    const send = vi.fn((_key: string, _checked: boolean) => d1.promise);
    const s = createCheckSync(send, vi.fn());
    s.set('k', true);
    s.set('k', false);
    s.set('k', true);
    d1.resolve();
    await flush();
    expect(send.mock.calls).toEqual([['k', true]]);
  });

  it('最后的状态不一样：结束后补发一次', async () => {
    const d1 = deferred();
    const send = vi.fn<(key: string, checked: boolean) => Promise<void>>().mockReturnValueOnce(d1.promise).mockResolvedValue(undefined);
    const s = createCheckSync(send, vi.fn());
    s.set('k', true);
    s.set('k', false);
    d1.resolve();
    await flush();
    expect(send.mock.calls).toEqual([
      ['k', true],
      ['k', false],
    ]);
  });

  it('失败时回调 onError', async () => {
    const err = new Error('x');
    const onError = vi.fn();
    const s = createCheckSync(vi.fn<(key: string, checked: boolean) => Promise<void>>().mockRejectedValue(err), onError);
    s.set('k', true);
    await flush();
    expect(onError).toHaveBeenCalledWith('k', err);
  });

  it('失败后清掉排队：再点会重新发', async () => {
    const d1 = deferred();
    const send = vi.fn<(key: string, checked: boolean) => Promise<void>>().mockReturnValueOnce(d1.promise).mockResolvedValue(undefined);
    const onError = vi.fn();
    const s = createCheckSync(send, onError);
    s.set('k', true);
    s.set('k', false);
    d1.reject(new Error('offline'));
    await flush();
    expect(send.mock.calls).toEqual([['k', true]]);
    s.set('k', true);
    await flush();
    expect(send.mock.calls).toEqual([
      ['k', true],
      ['k', true],
    ]);
  });

  it('不同的 key 各发各的', () => {
    const send = vi.fn((_key: string, _checked: boolean) => new Promise<void>(() => {}));
    const s = createCheckSync(send, vi.fn());
    s.set('a', true);
    s.set('b', true);
    expect(send.mock.calls).toEqual([
      ['a', true],
      ['b', true],
    ]);
  });
});
