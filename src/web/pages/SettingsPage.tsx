import { Copy, Download, KeyRound, LogOut, Minus, MonitorX, Plus, Trash2, Upload } from 'lucide-react';
import { type ChangeEvent, useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router';
import type { ApiTokenInfo, OwnerInfo } from '../../shared/api';
import type { Settings } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import CountrySelect from '../components/CountrySelect';
import { useUndo } from '../lib/undo';

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

function day(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function dayTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

type Invite = { kind: 'owner' | 'device'; url: string; expiresAt: string };

/** `/settings`: owners and passkeys, invites, preferences, backup, logout. */
export default function SettingsPage() {
  const api = useApi();
  const navigate = useNavigate();
  const { show } = useUndo();
  const ids = useId();
  const [owners, setOwners] = useState<OwnerInfo[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [invite, setInvite] = useState<Invite | null>(null);
  const [removing, setRemoving] = useState<{ id: string; deviceName: string } | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ name: string; doc: unknown } | null>(null);
  const [importMessage, setImportMessage] = useState('');

  useEffect(() => {
    let live = true;
    Promise.all([api.owners(), api.getSettings()]).then(
      ([o, s]) => {
        if (!live) return;
        setOwners(o);
        setSettings(s);
      },
      (err: unknown) => live && setLoadError(errorText(err, '出错了')),
    );
    return () => {
      live = false;
    };
  }, [api]);

  const me = owners?.find((o) => o.isMe);

  async function savePrefs(patch: Partial<Settings>) {
    if (!settings) return;
    const before = settings;
    setSettings({ ...settings, ...patch });
    try {
      setSettings(await api.patchSettings(patch));
    } catch (err) {
      setSettings(before);
      show(errorText(err, '没保存上，再试一次'));
    }
  }

  async function makeInvite(kind: Invite['kind']) {
    try {
      const res = await api.createInvite(kind === 'device' && me ? { forOwnerId: me.id } : {});
      setInvite({ kind, ...res });
    } catch (err) {
      show(errorText(err, '没生成链接，再试一次'));
    }
  }

  async function copyInvite() {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite.url);
      show('已复制');
    } catch {
      show('复制不了，长按链接手动复制');
    }
  }

  async function removePasskey() {
    if (!removing) return;
    const target = removing;
    setRemoving(null);
    try {
      await api.deletePasskey(target.id);
      setOwners((list) => list?.map((o) => ({ ...o, passkeys: o.passkeys.filter((p) => p.id !== target.id) })) ?? list);
      show(`已删除「${target.deviceName}」`);
    } catch (err) {
      show(errorText(err, '删除没成功，再试一次'));
    }
  }

  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportMessage('');
    try {
      setPendingImport({ name: file.name, doc: JSON.parse(await file.text()) });
    } catch {
      setImportMessage('不是有效的备份文件');
    }
  }

  async function runImport() {
    if (!pendingImport) return;
    const { doc } = pendingImport;
    setPendingImport(null);
    try {
      const res = await api.importData(doc);
      show(`已导入 ${res.modules} 个模块、${res.trips} 趟行程`);
    } catch (err) {
      setImportMessage(errorText(err, '导入没成功，再试一次'));
    }
  }

  async function revokeOthers() {
    setRevoking(false);
    try {
      const { revoked } = await api.revokeOtherSessions();
      show(revoked > 0 ? `已退出 ${revoked} 台设备` : '没有别的设备登录着');
    } catch (err) {
      show(errorText(err, '没成功，再试一次'));
    }
  }

  async function logout() {
    try {
      await api.logout();
    } catch {
      // The session cookie is gone either way once the server answers; leave regardless.
    }
    navigate('/login', { replace: true });
  }

  return (
    <main data-theme="default" data-ready={(owners && settings) || loadError ? '' : undefined} className="list-page">
      <header className="list-head">
        <h1>设置</h1>
      </header>
      {loadError ? <p className="list-note text-warn">{loadError}</p> : null}

      {owners ? (
        <section className="form-card" aria-labelledby={`${ids}-owners`}>
          <h2 id={`${ids}-owners`}>主人和设备</h2>
          {owners.map((o) => (
            <div key={o.id} className="owner">
              <p className="owner-name">
                {o.name}
                {o.isMe ? <span className="tag">我</span> : null}
              </p>
              {o.passkeys.length === 0 ? <p className="field-hint">还没有 passkey</p> : null}
              <ul className="passkeys">
                {o.passkeys.map((p) => (
                  <li key={p.id} className="passkey">
                    <span className="passkey-text">
                      <span className="passkey-name">{p.deviceName || '这台设备'}</span>
                      <span className="passkey-meta">
                        {`添加于 ${day(p.createdAt)} · ${p.lastUsedAt ? `最后使用 ${day(p.lastUsedAt)}` : '还没用过'}`}
                      </span>
                    </span>
                    {o.isMe ? (
                      <button
                        type="button"
                        className="icon-btn plain"
                        aria-label={`删除 passkey「${p.deviceName}」`}
                        onClick={() => setRemoving({ id: p.id, deviceName: p.deviceName })}
                      >
                        <Trash2 className="i" aria-hidden="true" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}

      <section className="form-card" aria-labelledby={`${ids}-invite`}>
        <h2 id={`${ids}-invite`}>邀请</h2>
        <div className="btn-pair">
          <button type="button" className="btn btn-quiet" onClick={() => void makeInvite('owner')}>
            邀请另一位主人
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => void makeInvite('device')} disabled={!me}>
            在另一台设备登录
          </button>
        </div>
        {invite ? (
          <div className="invite-box" role="status">
            <p className="field-hint">
              {invite.kind === 'owner'
                ? '把这个链接发给对方，用一次就失效。对方要在 Safari 或 Chrome 里打开（在微信里直接点开不能创建 passkey）：'
                : '在另一台设备上打开这个链接，或者粘贴到 Mac 版的登录页：'}
            </p>
            <p className="invite-url">{invite.url}</p>
            <div className="invite-foot">
              <span className="field-hint">{`有效到 ${dayTime(invite.expiresAt)}`}</span>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => void copyInvite()}>
                <Copy className="i" aria-hidden="true" />
                复制
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <AgentTokens />

      {settings ? (
        <section className="form-card" aria-labelledby={`${ids}-prefs`}>
          <h2 id={`${ids}-prefs`}>偏好</h2>
          <div className="pref-row">
            <span className="field-label" id={`${ids}-long`}>
              长途飞行
            </span>
            <div className="stepper" role="group" aria-labelledby={`${ids}-long`}>
              <button
                type="button"
                aria-label="长途飞行少 1 小时"
                disabled={settings.longFlightHours <= 1}
                onClick={() => void savePrefs({ longFlightHours: settings.longFlightHours - 1 })}
              >
                <Minus className="i" aria-hidden="true" />
              </button>
              <output aria-live="polite">{`${settings.longFlightHours} 小时`}</output>
              <button
                type="button"
                aria-label="长途飞行多 1 小时"
                disabled={settings.longFlightHours >= 24}
                onClick={() => void savePrefs({ longFlightHours: settings.longFlightHours + 1 })}
              >
                <Plus className="i" aria-hidden="true" />
              </button>
            </div>
          </div>
          <p className="field-hint">航班超过这个时长，会套用"长途飞行"模块。</p>
          <div className="field-row">
            <label htmlFor={`${ids}-home`} className="field-label">
              家所在国家
            </label>
            <CountrySelect id={`${ids}-home`} value={settings.homeCountry} onChange={(homeCountry) => void savePrefs({ homeCountry })} />
          </div>
          <p className="field-hint">改了以后，在行程编辑页点「重新套用模块」生效。</p>
        </section>
      ) : null}

      <section className="form-card" aria-labelledby={`${ids}-backup`}>
        <h2 id={`${ids}-backup`}>备份</h2>
        <p className="field-hint">导出全部模块和行程（不含主人和 passkey）。导入会替换现在的模块和行程。</p>
        <div className="btn-pair">
          <a href="/api/export" download className="btn btn-quiet">
            <Download className="i" aria-hidden="true" />
            导出备份
          </a>
          <label className="btn btn-quiet file-btn">
            <Upload className="i" aria-hidden="true" />
            导入备份
            <input type="file" accept="application/json,.json" className="sr-only" data-probe-skip onChange={(e) => void chooseFile(e)} />
          </label>
        </div>
        {importMessage ? (
          <p className="field-error" role="alert">
            {importMessage}
          </p>
        ) : null}
      </section>

      <section className="form-card" aria-label="退出">
        <div className="btn-pair">
          <button type="button" className="btn btn-quiet" onClick={() => setRevoking(true)}>
            <MonitorX className="i" aria-hidden="true" />
            退出其他所有设备
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => void logout()}>
            <LogOut className="i" aria-hidden="true" />
            退出登录
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={revoking}
        title="退出其他所有设备？"
        body="其他设备上的 TripPack 都会退出登录，要重新登录。"
        confirmText="退出"
        danger
        onCancel={() => setRevoking(false)}
        onConfirm={() => void revokeOthers()}
      />
      <ConfirmDialog
        open={removing !== null}
        title="删除 passkey"
        body={removing ? `删除「${removing.deviceName}」这个 passkey？之后它不能再登录。` : ''}
        confirmText="删除"
        onCancel={() => setRemoving(null)}
        onConfirm={() => void removePasskey()}
      />
      <ConfirmDialog
        open={pendingImport !== null}
        title="导入备份"
        body={pendingImport ? `用「${pendingImport.name}」替换现在的全部模块和行程？主人和 passkey 不受影响。` : ''}
        confirmText="替换"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => void runImport()}
      />
    </main>
  );
}

/** 「Agent 连接」: API tokens for agents. Loads on its own, so a failure here leaves the rest of the page usable. */
function AgentTokens() {
  const api = useApi();
  const { show } = useUndo();
  const ids = useId();
  const [tokens, setTokens] = useState<ApiTokenInfo[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [created, setCreated] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ApiTokenInfo | null>(null);

  useEffect(() => {
    let live = true;
    api.listTokens().then(
      (list) => live && setTokens(list),
      (err: unknown) => live && setLoadError(errorText(err, '出错了')),
    );
    return () => {
      live = false;
    };
  }, [api]);

  async function create() {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('先填一个名称');
      return;
    }
    setNameError('');
    try {
      const { id, token } = await api.createToken({ name: trimmed });
      setCreated(token);
      setName('');
      setTokens((list) => [...(list ?? []), { id, name: trimmed, createdAt: new Date().toISOString(), lastUsedAt: null }]);
    } catch (err) {
      show(errorText(err, '没成功，再试一次'));
    }
  }

  async function copyToken() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created);
      show('已复制');
    } catch {
      show('复制不了，长按密钥手动复制');
    }
  }

  async function revoke() {
    if (!revoking) return;
    const target = revoking;
    setRevoking(null);
    try {
      await api.deleteToken(target.id);
      setTokens((list) => list?.filter((t) => t.id !== target.id) ?? list);
      show(`已撤销「${target.name}」`);
    } catch (err) {
      show(errorText(err, '没成功，再试一次'));
    }
  }

  return (
    <section className="form-card" aria-labelledby={`${ids}-agent`}>
      <h2 id={`${ids}-agent`}>Agent 连接</h2>
      <p className="field-hint">给 Claude Code、Codex 等 agent 用的密钥，用法见 README 的「Agent」一节。密钥只在创建时显示一次。</p>
      {loadError ? <p className="field-error">{loadError}</p> : null}
      {tokens ? (
        tokens.length === 0 ? (
          <p className="field-hint">还没有密钥</p>
        ) : (
          <ul className="passkeys">
            {tokens.map((t) => (
              <li key={t.id} className="passkey">
                <span className="passkey-text">
                  <span className="passkey-name">{t.name}</span>
                  <span className="passkey-meta">
                    <span>{`创建于 ${day(t.createdAt)}`}</span>
                    {' · '}
                    <span>{t.lastUsedAt ? `上次使用 ${day(t.lastUsedAt)}` : '还没用过'}</span>
                  </span>
                </span>
                <button type="button" className="icon-btn plain" aria-label={`撤销密钥「${t.name}」`} onClick={() => setRevoking(t)}>
                  <Trash2 className="i" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
      <div className="field-row">
        <label htmlFor={`${ids}-token-name`} className="field-label">
          密钥名称
        </label>
        <div className="promote-row">
          <input
            id={`${ids}-token-name`}
            className="field"
            value={name}
            maxLength={40}
            autoComplete="off"
            placeholder="比如 Claude Code"
            aria-invalid={nameError ? true : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void create();
              }
            }}
          />
          <button type="button" className="btn btn-quiet" onClick={() => void create()}>
            <KeyRound className="i" aria-hidden="true" />
            新建密钥
          </button>
        </div>
        {nameError ? (
          <p className="field-error" role="alert">
            {nameError}
          </p>
        ) : null}
      </div>
      {created ? (
        <div className="invite-box" role="status">
          <p className="field-hint">复制这个密钥，只显示这一次：</p>
          <p className="invite-url">{created}</p>
          <div className="invite-foot">
            <span />
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => void copyToken()}>
              <Copy className="i" aria-hidden="true" />
              复制
            </button>
          </div>
        </div>
      ) : null}
      <ConfirmDialog
        open={revoking !== null}
        title="撤销密钥"
        body={revoking ? `撤销「${revoking.name}」以后，用它的 agent 就连不上了。` : ''}
        confirmText="撤销"
        danger
        onCancel={() => setRevoking(null)}
        onConfirm={() => void revoke()}
      />
    </section>
  );
}
