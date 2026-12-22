import { vi } from 'vitest';
import { type Api, createApi } from '../../src/web/api/client';

export const ANDY = { id: 'o1', name: 'Andy' };

/**
 * Every Api method is a vi.fn. Methods not overridden reject with `not mocked: <name>`,
 * except authState, which defaults to Andy being logged in (protected pages need it).
 */
export function fakeApi(over: Partial<Api> = {}): Api {
  const names = Object.keys(createApi(async () => Promise.reject(new Error('no network in tests')))) as (keyof Api)[];
  const defaults: Partial<Api> = { authState: async () => ({ needsSetup: false, owner: ANDY }) };
  const api: Record<string, unknown> = {};
  for (const name of names) {
    const impl = (over[name] ?? defaults[name]) as ((...args: unknown[]) => unknown) | undefined;
    api[name] = impl
      ? vi.isMockFunction(impl)
        ? impl
        : vi.fn(impl)
      : vi.fn(async () => Promise.reject(new Error(`not mocked: ${name}`)));
  }
  return api as unknown as Api;
}
