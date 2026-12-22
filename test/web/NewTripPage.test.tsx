import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModuleWithItems, Rule } from '../../src/shared/types';
import { fakeApi } from './fakeApi';
import { skiDetail } from './fixtures';
import { renderApp } from './render';

const mod = (id: string, name: string, rule: Rule, n = 2): ModuleWithItems => ({
  id,
  name,
  description: '',
  rule,
  defaultPer: 'each',
  defaultVisibility: 'private',
  customCategories: [],
  sort: 0,
  items: Array.from({ length: n }, (_, i) => ({
    id: `${id}-${i}`,
    moduleId: id,
    name: `${name}${i}`,
    category: '其他',
    kind: 'pack' as const,
    per: null,
    visibility: null,
    qty: { type: 'fixed' as const, n: 1 },
    phase: 'outbound' as const,
    noReturn: null,
    note: '',
    sort: i,
  })),
});

const seedLikeModules = () => [
  mod('m-core', '常备', { mode: 'any', conditions: [{ fact: 'always' }] }),
  mod('m-ski', '滑雪装备', { mode: 'any', conditions: [{ fact: 'tag', value: '滑雪' }] }),
  mod('m-cook', '做饭', { mode: 'any', conditions: [{ fact: 'kitchen' }] }),
  mod('m-intl', '出国', { mode: 'any', conditions: [{ fact: 'international' }] }),
];

const newTripApi = () =>
  fakeApi({
    authState: vi.fn(async () => ({ needsSetup: false, owner: { id: 'o1', name: 'Andy' } })),
    owners: vi.fn(async () => [{ id: 'o1', name: 'Andy', isMe: true, passkeys: [] }]),
    listModules: vi.fn(async () => seedLikeModules()),
    getSettings: vi.fn(async () => ({ longFlightHours: 5, homeCountry: 'US' })),
    createTrip: vi.fn(async () => skiDetail()),
  });

afterEach(() => {
  sessionStorage.clear();
});

describe('新建行程', () => {
  it('两步新建：只把改过的模块开关发给服务端', async () => {
    const api = newTripApi();
    const { router } = renderApp('/trips/new', api);
    fireEvent.change(await screen.findByLabelText('名称'), { target: { value: 'Colorado 滑雪' } });
    fireEvent.change(screen.getByLabelText('出发'), { target: { value: '2027-02-13' } });
    fireEvent.change(screen.getByLabelText('结束'), { target: { value: '2027-02-23' } });
    fireEvent.click(screen.getByRole('button', { name: '滑雪' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect((await screen.findByRole('switch', { name: '滑雪装备' })).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: '出国' }).getAttribute('aria-checked')).toBe('false');
    expect(router.state.location.search).toBe('?step=modules');
    fireEvent.click(screen.getByRole('switch', { name: '做饭' }));
    fireEvent.click(screen.getByRole('button', { name: '生成清单' }));
    await waitFor(() =>
      expect(api.createTrip).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Colorado 滑雪',
          startDate: '2027-02-13',
          endDate: '2027-02-23',
          tags: ['滑雪'],
          travelers: [{ name: 'Andy', ownerId: 'o1' }],
          moduleOverrides: { 'm-cook': 'on' },
        }),
      ),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips/trip1'));
    expect(sessionStorage.getItem('tp:newTrip')).toBeNull();
  });

  it('结束早于出发：显示提示，不能点下一步', async () => {
    renderApp('/trips/new', newTripApi());
    fireEvent.change(await screen.findByLabelText('名称'), { target: { value: '短途' } });
    fireEvent.change(screen.getByLabelText('出发'), { target: { value: '2027-02-13' } });
    fireEvent.change(screen.getByLabelText('结束'), { target: { value: '2027-02-10' } });
    expect(screen.getByText('结束日期不能早于出发日期')).toBeTruthy();
    expect((screen.getByRole('button', { name: '下一步' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('结束日期默认等于出发；名称为空不能点下一步', async () => {
    renderApp('/trips/new', newTripApi());
    fireEvent.change(await screen.findByLabelText('出发'), { target: { value: '2027-03-01' } });
    expect((screen.getByLabelText('结束') as HTMLInputElement).value).toBe('2027-03-01');
    expect((screen.getByRole('button', { name: '下一步' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('浏览器返回能回到第 1 步，草稿还在', async () => {
    const { router } = renderApp('/trips/new', newTripApi());
    fireEvent.change(await screen.findByLabelText('名称'), { target: { value: 'Colorado 滑雪' } });
    fireEvent.change(screen.getByLabelText('出发'), { target: { value: '2027-02-13' } });
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    await screen.findByRole('button', { name: '生成清单' });
    await router.navigate(-1);
    expect(((await screen.findByLabelText('名称')) as HTMLInputElement).value).toBe('Colorado 滑雪');
  });
});
