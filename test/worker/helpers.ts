import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { env } from 'cloudflare:workers';
import type { Hono } from 'hono';
import { createApp } from '../../src/worker/app';
import { type AppDeps, type AppEnv, type WebAuthnFns, realDeps } from '../../src/worker/deps';

type RegistrationResult = Awaited<ReturnType<typeof verifyRegistrationResponse>>;
type AuthenticationResult = Awaited<ReturnType<typeof verifyAuthenticationResponse>>;

/** Real option generators; verifiers that always pass and report the response's credential id. */
const stubWebAuthn: WebAuthnFns = {
  ...realDeps.webauthn,
  verifyRegistrationResponse: async (opts) =>
    ({
      verified: true,
      registrationInfo: {
        fmt: 'none',
        aaguid: '00000000-0000-0000-0000-000000000000',
        credential: { id: opts.response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ['internal'] },
        credentialType: 'public-key',
        attestationObject: new Uint8Array(),
        userVerified: true,
        credentialDeviceType: 'multiDevice',
        credentialBackedUp: true,
        origin: 'http://localhost',
        rpID: 'localhost',
      },
    }) as RegistrationResult,
  verifyAuthenticationResponse: async (opts) =>
    ({
      verified: true,
      authenticationInfo: {
        credentialID: opts.credential.id,
        newCounter: opts.credential.counter + 1,
        userVerified: true,
        credentialDeviceType: 'multiDevice',
        credentialBackedUp: true,
        origin: 'http://localhost',
        rpID: 'localhost',
      },
    }) as AuthenticationResult,
};

export function makeApp(over: Partial<AppDeps> = {}): Hono<AppEnv> {
  return createApp({ webauthn: over.webauthn ?? stubWebAuthn, now: over.now ?? realDeps.now });
}

export function fakeRegistration(credentialId: string): RegistrationResponseJSON {
  return {
    id: credentialId,
    rawId: credentialId,
    type: 'public-key',
    response: { clientDataJSON: 'e30', attestationObject: 'e30', transports: ['internal'] },
    clientExtensionResults: {},
    authenticatorAttachment: 'platform',
  };
}

export function fakeAuthentication(credentialId: string): AuthenticationResponseJSON {
  return {
    id: credentialId,
    rawId: credentialId,
    type: 'public-key',
    response: { clientDataJSON: 'e30', authenticatorData: 'e30', signature: 'e30' },
    clientExtensionResults: {},
    authenticatorAttachment: 'platform',
  };
}

export interface TestClient {
  cookie: string | undefined;
  get(path: string): Promise<Response>;
  post(path: string, body?: unknown): Promise<Response>;
  put(path: string, body?: unknown): Promise<Response>;
  patch(path: string, body?: unknown): Promise<Response>;
  del(path: string): Promise<Response>;
  /** GET and parse JSON; throws with the response text when the status is not 2xx. */
  json<T = any>(path: string): Promise<T>;
}

export function client(app: Hono<AppEnv>, opts: { cookie?: string; env?: Partial<Env> } = {}): TestClient {
  const bindings = { ...env, ...opts.env } as Env;
  const send = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (opts.cookie) headers.cookie = opts.cookie;
    if (method !== 'GET') {
      headers['x-trippack'] = '1';
      headers['content-type'] = 'application/json';
    }
    const init: RequestInit = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    return app.request(`http://localhost${path}`, init, bindings);
  };
  return {
    cookie: opts.cookie,
    get: (path) => send('GET', path),
    post: (path, body) => send('POST', path, body),
    put: (path, body) => send('PUT', path, body),
    patch: (path, body) => send('PATCH', path, body),
    del: (path) => send('DELETE', path),
    json: async (path) => {
      const res = await send('GET', path);
      if (!res.ok) throw new Error(`GET ${path} → ${res.status}: ${await res.text()}`);
      return res.json();
    },
  };
}

export function cookieOf(res: Response): string {
  const match = /tp_session=[^;]*/.exec(res.headers.get('set-cookie') ?? '');
  if (!match) throw new Error(`no tp_session cookie (status ${res.status})`);
  return match[0];
}

export async function ownerClient(app: Hono<AppEnv>, envOverride: Partial<Env> = {}): Promise<TestClient> {
  const res = await client(app, { env: envOverride }).post('/api/dev/login');
  if (res.status !== 200) throw new Error(`dev login failed: ${res.status} ${await res.text()}`);
  return client(app, { cookie: cookieOf(res), env: envOverride });
}

/** Counts D1 round trips the way the free plan does: each batch() is 1, each first/all/run/raw outside a batch is 1. */
export function countingD1(db: D1Database): { db: D1Database; count(): number; reset(): void } {
  let n = 0;
  const realStatements = new WeakMap<object, D1PreparedStatement>();

  const wrap = (stmt: D1PreparedStatement): D1PreparedStatement => {
    const proxy = new Proxy(stmt, {
      get(target, prop) {
        if (prop === 'bind') return (...args: unknown[]) => wrap(target.bind(...args));
        const value = Reflect.get(target, prop, target);
        if (typeof value !== 'function') return value;
        if (prop === 'first' || prop === 'all' || prop === 'run' || prop === 'raw') {
          return (...args: unknown[]) => {
            n++;
            return value.apply(target, args);
          };
        }
        return value.bind(target);
      },
    });
    realStatements.set(proxy, stmt);
    return proxy;
  };

  const proxyDb = new Proxy(db, {
    get(target, prop) {
      if (prop === 'prepare') return (sql: string) => wrap(target.prepare(sql));
      if (prop === 'batch') {
        return (stmts: D1PreparedStatement[]) => {
          n++;
          return target.batch(stmts.map((s) => realStatements.get(s) ?? s));
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

  return {
    db: proxyDb,
    count: () => n,
    reset: () => {
      n = 0;
    },
  };
}
