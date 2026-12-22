import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import { createContext, useContext } from 'react';
import type { z } from 'zod';
import type { ApiTokenInfo, AuthState, OwnerInfo, TripDetail, TripSummary } from '../../shared/api';
import type * as S from '../../shared/schemas';
import type { ModuleItem, ModuleWithItems, Settings, TripItem } from '../../shared/types';

/** Request bodies as the client may send them (fields with server defaults are optional). */
type In<T extends z.ZodType> = z.input<T>;
type OwnerRef = { id: string; name: string };
type Challenge<Options> = { challengeId: string; options: Options };
type RegistrationVerify = { challengeId: string; response: RegistrationResponseJSON; deviceName: string };

export interface Api {
  authState(): Promise<AuthState>;
  setupOptions(body: In<typeof S.SetupOptionsInput>): Promise<Challenge<PublicKeyCredentialCreationOptionsJSON>>;
  setupVerify(body: RegistrationVerify): Promise<{ owner: OwnerRef }>;
  loginOptions(): Promise<Challenge<PublicKeyCredentialRequestOptionsJSON>>;
  loginVerify(body: { challengeId: string; response: AuthenticationResponseJSON }): Promise<{ owner: OwnerRef }>;
  inviteInfo(token: string): Promise<{ valid: boolean; forOwnerName: string | null }>;
  inviteOptions(body: In<typeof S.InviteOptionsInput>): Promise<Challenge<PublicKeyCredentialCreationOptionsJSON>>;
  inviteVerify(body: RegistrationVerify): Promise<{ owner: OwnerRef }>;
  /** Logs this device in with a one-time device link, without a passkey. */
  inviteSession(body: In<typeof S.InviteSessionInput>): Promise<{ owner: OwnerRef }>;
  logout(): Promise<void>;
  owners(): Promise<OwnerInfo[]>;
  createInvite(body?: In<typeof S.CreateInviteInput>): Promise<{ url: string; expiresAt: string }>;
  deletePasskey(id: string): Promise<void>;
  revokeOtherSessions(): Promise<{ revoked: number }>;
  listTokens(): Promise<ApiTokenInfo[]>;
  /** The token itself is only in this response. */
  createToken(body: In<typeof S.CreateTokenInput>): Promise<{ id: string; token: string }>;
  deleteToken(id: string): Promise<void>;

  listModules(): Promise<ModuleWithItems[]>;
  createModule(body: In<typeof S.ModuleInput>): Promise<ModuleWithItems>;
  patchModule(id: string, body: In<typeof S.ModulePatch>): Promise<ModuleWithItems>;
  deleteModule(id: string): Promise<void>;
  restoreModule(id: string): Promise<ModuleWithItems>;
  addModuleItem(moduleId: string, body: In<typeof S.ModuleItemInput>): Promise<ModuleItem>;
  patchModuleItem(id: string, body: In<typeof S.ModuleItemPatch>): Promise<ModuleItem>;
  deleteModuleItem(id: string): Promise<void>;
  restoreModuleItem(id: string): Promise<ModuleItem>;

  listTrips(): Promise<TripSummary[]>;
  createTrip(body: In<typeof S.TripCreateInput>): Promise<TripDetail>;
  getTrip(id: string): Promise<TripDetail>;
  patchTrip(id: string, body: In<typeof S.TripPatch>): Promise<TripDetail>;
  deleteTrip(id: string): Promise<void>;
  putTravelers(id: string, body: In<typeof S.TravelerListInput>): Promise<TripDetail>;
  setModuleState(id: string, moduleId: string, body: In<typeof S.ModuleStateInput>): Promise<TripDetail>;
  regenerate(id: string): Promise<TripDetail>;
  addItinerary(tripId: string, body: In<typeof S.ItineraryInput>): Promise<TripDetail>;
  patchItinerary(id: string, body: In<typeof S.ItineraryPatch>): Promise<TripDetail>;
  deleteItinerary(id: string): Promise<TripDetail>;

  addItem(tripId: string, body: In<typeof S.TripItemInput>): Promise<TripItem>;
  patchItem(id: string, body: In<typeof S.TripItemPatch>): Promise<TripItem>;
  deleteItem(id: string): Promise<void>;
  restoreItem(id: string): Promise<TripItem>;
  setCheck(id: string, body: In<typeof S.CheckInput>): Promise<void>;
  promote(id: string, body: In<typeof S.PromoteInput>): Promise<{ item: TripItem; moduleItem: ModuleItem; created: boolean }>;

  getSettings(): Promise<Settings>;
  patchSettings(body: In<typeof S.SettingsPatch>): Promise<Settings>;
  /** The parsed backup file; the server validates it. */
  importData(doc: unknown): Promise<{ modules: number; trips: number }>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const enc = encodeURIComponent;

export function createApi(fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Api {
  async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
    const init: RequestInit = { method, credentials: 'same-origin' };
    if (method !== 'GET') {
      init.headers = { 'content-type': 'application/json', 'x-trippack': '1' };
      if (body !== undefined) init.body = JSON.stringify(body);
    }
    let res: Response;
    try {
      res = await fetchImpl(`/api${path}`, init);
    } catch {
      throw new ApiError(0, '网络不通，请稍后再试', 'network');
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      throw new ApiError(res.status, data?.error ?? '出错了', data?.code ?? 'error');
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }
  const get = <T>(path: string) => send<T>('GET', path);
  const post = <T>(path: string, body?: unknown) => send<T>('POST', path, body);
  const put = <T>(path: string, body: unknown) => send<T>('PUT', path, body);
  const patch = <T>(path: string, body: unknown) => send<T>('PATCH', path, body);
  const del = <T>(path: string) => send<T>('DELETE', path);

  return {
    authState: () => get('/auth/state'),
    setupOptions: (body) => post('/auth/setup/options', body),
    setupVerify: (body) => post('/auth/setup/verify', body),
    loginOptions: () => post('/auth/login/options'),
    loginVerify: (body) => post('/auth/login/verify', body),
    inviteInfo: (token) => get(`/auth/invite/${enc(token)}`),
    inviteOptions: (body) => post('/auth/invite/options', body),
    inviteVerify: (body) => post('/auth/invite/verify', body),
    inviteSession: (body) => post('/auth/invite/session', body),
    logout: () => post('/auth/logout'),
    owners: () => get('/owners'),
    createInvite: (body = {}) => post('/invites', body),
    deletePasskey: (id) => del(`/passkeys/${enc(id)}`),
    revokeOtherSessions: () => del('/sessions/others'),
    listTokens: () => get('/tokens'),
    createToken: (body) => post('/tokens', body),
    deleteToken: (id) => del(`/tokens/${enc(id)}`),

    listModules: () => get('/modules'),
    createModule: (body) => post('/modules', body),
    patchModule: (id, body) => patch(`/modules/${enc(id)}`, body),
    deleteModule: (id) => del(`/modules/${enc(id)}`),
    restoreModule: (id) => post(`/modules/${enc(id)}/restore`),
    addModuleItem: (moduleId, body) => post(`/modules/${enc(moduleId)}/items`, body),
    patchModuleItem: (id, body) => patch(`/module-items/${enc(id)}`, body),
    deleteModuleItem: (id) => del(`/module-items/${enc(id)}`),
    restoreModuleItem: (id) => post(`/module-items/${enc(id)}/restore`),

    listTrips: () => get('/trips'),
    createTrip: (body) => post('/trips', body),
    getTrip: (id) => get(`/trips/${enc(id)}`),
    patchTrip: (id, body) => patch(`/trips/${enc(id)}`, body),
    deleteTrip: (id) => del(`/trips/${enc(id)}`),
    putTravelers: (id, body) => put(`/trips/${enc(id)}/travelers`, body),
    setModuleState: (id, moduleId, body) => put(`/trips/${enc(id)}/modules/${enc(moduleId)}`, body),
    regenerate: (id) => post(`/trips/${enc(id)}/regenerate`),
    addItinerary: (tripId, body) => post(`/trips/${enc(tripId)}/itinerary`, body),
    patchItinerary: (id, body) => patch(`/itinerary/${enc(id)}`, body),
    deleteItinerary: (id) => del(`/itinerary/${enc(id)}`),

    addItem: (tripId, body) => post(`/trips/${enc(tripId)}/items`, body),
    patchItem: (id, body) => patch(`/items/${enc(id)}`, body),
    deleteItem: (id) => del(`/items/${enc(id)}`),
    restoreItem: (id) => post(`/items/${enc(id)}/restore`),
    setCheck: (id, body) => put(`/items/${enc(id)}/check`, body),
    promote: (id, body) => post(`/items/${enc(id)}/promote`, body),

    getSettings: () => get('/settings'),
    patchSettings: (body) => patch('/settings', body),
    importData: (doc) => post('/import', doc),
  };
}

export const ApiContext = createContext<Api | null>(null);

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useApi needs an <ApiContext> provider');
  return api;
}
