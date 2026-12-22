import { startRegistration } from '@simplewebauthn/browser';
import { KeyRound, LogIn } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useApi } from '../api/client';
import AuthShell, { Notice, OpenInBrowser } from '../components/AuthShell';
import { passkeyCeremony, passkeyErrorMessage, thisDeviceName } from '../lib/passkey';
import { inAppBrowserName, isMacApp } from '../lib/platform';

type InviteInfo = { valid: boolean; forOwnerName: string | null };

/**
 * `/invite/:token` either adds a new owner or adds this device to an existing owner.
 * A device link can also log in directly, without a passkey: the only way in for the Mac app.
 */
export default function InvitePage() {
  const api = useApi();
  const navigate = useNavigate();
  const { token = '' } = useParams();
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const mac = isMacApp();
  const inApp = inAppBrowserName();

  useEffect(() => {
    let live = true;
    api.inviteInfo(token).then(
      (i) => live && setInfo(i),
      (err: unknown) => live && setLoadError(passkeyErrorMessage(err, '出错了')),
    );
    return () => {
      live = false;
    };
  }, [api, token]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!info) return;
    const trimmed = name.trim();
    if (!info.forOwnerName && !trimmed) {
      setMessage('先填你的名字');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const { challengeId, options } = await api.inviteOptions(info.forOwnerName ? { token } : { token, name: trimmed });
      const response = await passkeyCeremony(() => startRegistration({ optionsJSON: options }));
      await api.inviteVerify({ challengeId, response, deviceName: thisDeviceName() });
      navigate('/', { replace: true });
    } catch (err) {
      setMessage(passkeyErrorMessage(err, '创建 passkey 没成功，请再试一次'));
      setBusy(false);
    }
  }

  async function loginDirectly() {
    setBusy(true);
    setMessage('');
    try {
      await api.inviteSession({ token });
      navigate('/', { replace: true });
    } catch (err) {
      setMessage(passkeyErrorMessage(err, '登录没成功，请再试一次'));
      setBusy(false);
    }
  }

  let body;
  if (loadError) body = <p className="text-center text-[15px] text-warn">{loadError}</p>;
  else if (!info) body = <div className="h-[50px]" />;
  else if (!info.valid)
    body = (
      <div className="text-center">
        <p className="text-[17px] font-semibold text-ink">链接无效或已用过</p>
        <p className="mt-2 text-[15px] text-ink-2">请让发链接的人重新生成一个。</p>
      </div>
    );
  else if (mac && !info.forOwnerName)
    body = (
      <p className="text-center text-[15px] leading-relaxed text-ink-2">新主人请在手机上打开这个链接，用 Face ID 创建 passkey。</p>
    );
  else if (mac)
    body = (
      <div>
        <p className="mb-5 text-center text-[17px] font-semibold text-ink">{`给 ${info.forOwnerName} 添加这台设备`}</p>
        <button
          type="button"
          className="btn btn-primary w-full"
          onClick={() => void loginDirectly()}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          <LogIn aria-hidden="true" className="size-5" />
          登录这台 Mac
        </button>
        <Notice message={message} />
      </div>
    );
  else if (inApp)
    body = (
      <div>
        <OpenInBrowser app={inApp} />
        {info.forOwnerName ? (
          <button type="button" className="btn btn-quiet mt-5 w-full" onClick={() => void loginDirectly()} disabled={busy}>
            这台设备用不了 passkey？直接登录
          </button>
        ) : null}
        <Notice message={message} />
      </div>
    );
  else
    body = (
      <form onSubmit={submit} noValidate>
        {info.forOwnerName ? (
          <p className="mb-5 text-center text-[17px] font-semibold text-ink">{`给 ${info.forOwnerName} 添加这台设备`}</p>
        ) : (
          <>
            <p className="mb-5 text-center text-[15px] leading-relaxed text-ink-2">你被邀请一起用 TripPack。填上名字，用 Face ID 创建 passkey。</p>
            <label htmlFor="owner-name" className="field-label">
              你的名字
            </label>
            <input
              id="owner-name"
              className="field mb-5"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              maxLength={40}
              enterKeyHint="go"
            />
          </>
        )}
        <button type="submit" className="btn btn-primary w-full" disabled={busy} aria-busy={busy || undefined}>
          <KeyRound aria-hidden="true" className="size-5" />
          创建 passkey
        </button>
        {info.forOwnerName ? (
          <button type="button" className="btn btn-quiet mt-3 w-full" onClick={() => void loginDirectly()} disabled={busy}>
            这台设备用不了 passkey？直接登录
          </button>
        ) : null}
        <Notice message={message} />
      </form>
    );

  return <AuthShell ready={info !== null || loadError !== ''}>{body}</AuthShell>;
}
