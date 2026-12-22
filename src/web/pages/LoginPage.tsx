import { startAuthentication } from '@simplewebauthn/browser';
import { KeyRound, LogIn } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { AuthState } from '../../shared/api';
import { useApi } from '../api/client';
import AuthShell, { Notice, OpenInBrowser } from '../components/AuthShell';
import { passkeyCeremony, passkeyErrorMessage, safeNext } from '../lib/passkey';
import { inAppBrowserName, isMacApp, parseInviteToken } from '../lib/platform';

export default function LoginPage() {
  const api = useApi();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [state, setState] = useState<AuthState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  // The Mac app can't use passkeys, so it logs in with a device link made on the phone.
  const mac = isMacApp();
  const inApp = inAppBrowserName();

  useEffect(() => {
    let live = true;
    api.authState().then(
      (s) => {
        if (!live) return;
        if (s.owner) navigate(next, { replace: true });
        else setState(s);
      },
      (err: unknown) => {
        if (!live) return;
        setState({ needsSetup: false, owner: null });
        setMessage(passkeyErrorMessage(err, '出错了'));
      },
    );
    return () => {
      live = false;
    };
  }, [api, navigate, next]);

  async function login() {
    setBusy(true);
    setMessage('');
    try {
      const { challengeId, options } = await api.loginOptions();
      const response = await passkeyCeremony(() => startAuthentication({ optionsJSON: options }));
      await api.loginVerify({ challengeId, response });
      navigate(next, { replace: true });
    } catch (err) {
      setMessage(passkeyErrorMessage(err, '登录没成功，请再试一次'));
      setBusy(false);
    }
  }

  async function loginWithLink(e: FormEvent) {
    e.preventDefault();
    const token = parseInviteToken(link);
    if (!token) {
      setMessage('这不像设备链接，请复制完整的链接');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await api.inviteSession({ token });
      navigate(next, { replace: true });
    } catch (err) {
      setMessage(passkeyErrorMessage(err, '登录没成功，请再试一次'));
      setBusy(false);
    }
  }

  return (
    <AuthShell ready={state !== null}>
      {state === null ? (
        <div className="h-[50px]" />
      ) : state.needsSetup ? (
        <p className="text-center text-[15px] leading-relaxed text-ink-2">还没有主人。请用部署时生成的 setup 链接打开。</p>
      ) : mac ? (
        <form onSubmit={loginWithLink} noValidate>
          <p className="mb-5 text-center text-[15px] leading-relaxed text-ink-2">
            在手机上打开 TripPack → 设置 → 在另一台设备登录，复制链接，粘贴到这里。
          </p>
          <label htmlFor="device-link" className="field-label">
            设备链接
          </label>
          <input
            id="device-link"
            className="field mb-5"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            enterKeyHint="go"
          />
          <button type="submit" className="btn btn-primary w-full" disabled={busy} aria-busy={busy || undefined}>
            <LogIn aria-hidden="true" className="size-5" />
            登录
          </button>
          <Notice message={message} />
        </form>
      ) : inApp ? (
        <>
          <OpenInBrowser app={inApp} />
          <Notice message={message} />
        </>
      ) : (
        <>
          <button type="button" className="btn btn-primary w-full" onClick={login} disabled={busy} aria-busy={busy || undefined}>
            <KeyRound aria-hidden="true" className="size-5" />
            用 passkey 登录
          </button>
          <Notice message={message} />
        </>
      )}
    </AuthShell>
  );
}
