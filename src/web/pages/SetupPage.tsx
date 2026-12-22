import { startRegistration } from '@simplewebauthn/browser';
import { KeyRound } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useApi } from '../api/client';
import AuthShell, { Notice, OpenInBrowser } from '../components/AuthShell';
import { passkeyCeremony, passkeyErrorMessage, thisDeviceName } from '../lib/passkey';
import { inAppBrowserName } from '../lib/platform';

/** First run: the deploy-time link `/setup?token=…` creates the first owner and their passkey. */
export default function SetupPage() {
  const api = useApi();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const inApp = inAppBrowserName();

  useEffect(() => {
    let live = true;
    api.authState().then(
      (s) => live && setNeedsSetup(s.needsSetup),
      () => live && setNeedsSetup(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setMessage('先填你的名字');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const { challengeId, options } = await api.setupOptions({ token, name: trimmed });
      const response = await passkeyCeremony(() => startRegistration({ optionsJSON: options }));
      await api.setupVerify({ challengeId, response, deviceName: thisDeviceName() });
      navigate('/', { replace: true });
    } catch (err) {
      setMessage(passkeyErrorMessage(err, '创建 passkey 没成功，请再试一次'));
      setBusy(false);
    }
  }

  let body;
  if (needsSetup === null) body = <div className="h-[50px]" />;
  else if (!needsSetup)
    body = (
      <div className="text-center">
        <p className="text-[15px] text-ink-2">已经设置好了，直接登录就行。</p>
        <Link to="/login" className="btn btn-primary mt-5 w-full">
          去登录
        </Link>
      </div>
    );
  else if (!token)
    body = <p className="text-center text-[15px] leading-relaxed text-ink-2">链接不完整，请用部署时生成的 setup 链接打开。</p>;
  else if (inApp) body = <OpenInBrowser app={inApp} />;
  else
    body = (
      <form onSubmit={submit} noValidate>
        <p className="mb-5 text-center text-[15px] leading-relaxed text-ink-2">
          第一次使用：填上名字，用 Face ID 创建 passkey，以后就用它登录。
        </p>
        <label htmlFor="owner-name" className="field-label">
          你的名字
        </label>
        <input
          id="owner-name"
          className="field"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          maxLength={40}
          enterKeyHint="go"
        />
        <button type="submit" className="btn btn-primary mt-5 w-full" disabled={busy} aria-busy={busy || undefined}>
          <KeyRound aria-hidden="true" className="size-5" />
          创建 passkey
        </button>
        <Notice message={message} />
      </form>
    );

  return <AuthShell ready={needsSetup !== null}>{body}</AuthShell>;
}
