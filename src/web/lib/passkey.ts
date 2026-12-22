import { ApiError } from '../api/client';

/** A friendly passkey name; iPadOS Safari reports a Mac user agent, so touch support tells them apart. */
export function guessDeviceName(userAgent: string, maxTouchPoints: number): string {
  if (/iPhone/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'iPad';
  if (/Macintosh/.test(userAgent)) return 'Mac';
  return '这台设备';
}

export const thisDeviceName = () => guessDeviceName(navigator.userAgent, navigator.maxTouchPoints ?? 0);

export const CANCELLED = '已取消';

/** The browser never showed the passkey sheet: an app's built-in browser (WeChat…) or one without WebAuthn. */
export const UNAVAILABLE = '这里用不了 passkey。请用 Safari 或 Chrome 打开这个链接（App 里点右上角「···」→「在浏览器打开」）。';

/** Seeing the system passkey sheet and dismissing it takes a person far longer than this. */
export const HUMAN_CANCEL_MS = 300;

export class PasskeyUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('passkeys are not available in this browser', options);
    this.name = 'PasskeyUnavailableError';
  }
}

/** Time source for passkeyCeremony; tests replace `now`. */
export const clock = { now: () => performance.now() };

const errorName = (err: unknown) => (typeof err === 'object' && err !== null && 'name' in err ? String(err.name) : '');

/**
 * Runs the WebAuthn step (startRegistration / startAuthentication). In-app browsers such as WeChat's expose the API
 * but refuse within milliseconds with the same NotAllowedError a person cancelling gets, so a refusal faster than
 * anyone could cancel, or a browser without WebAuthn at all, becomes PasskeyUnavailableError instead of "已取消".
 */
export async function passkeyCeremony<T>(ceremony: () => Promise<T>): Promise<T> {
  const started = clock.now();
  try {
    return await ceremony();
  } catch (err) {
    const name = errorName(err);
    const refusedAtOnce = name === 'NotAllowedError' && clock.now() - started < HUMAN_CANCEL_MS;
    const noWebAuthn = name !== 'NotAllowedError' && name !== 'AbortError' && typeof PublicKeyCredential !== 'function';
    throw refusedAtOnce || noWebAuthn ? new PasskeyUnavailableError({ cause: err }) : err;
  }
}

/** What to tell the person after a failed passkey step; backing out of the system sheet is not an error. */
export function passkeyErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof PasskeyUnavailableError) return UNAVAILABLE;
  const name = errorName(err);
  if (name === 'NotAllowedError' || name === 'AbortError') return CANCELLED;
  return fallback;
}

/** Only same-site paths are allowed as a post-login destination. */
export function safeNext(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\') ? raw : '/';
}
