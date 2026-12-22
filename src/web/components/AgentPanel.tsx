import { X } from 'lucide-react';
import { type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { ApiError, useApi } from '../api/client';
import { type AgentIn, type AgentKind, type AgentOut, agentBridge, onAgentEvent } from '../lib/agentBridge';
import { publishRefresh } from '../lib/refresh';

type Status = Extract<AgentIn, { type: 'status' }>;
type Bridge = NonNullable<ReturnType<typeof agentBridge>>;
type Entry = { id: number; kind: 'user' | 'reply' | 'tool' | 'error'; text: string };

/** Chat with the Mac app's local Claude Code / Codex. Only exists inside the Mac app; it opens on the app's `toggle`. */
export default function AgentPanel() {
  const [bridge] = useState(agentBridge);
  return bridge ? <Panel bridge={bridge} /> : null;
}

function context(path: string): { path: string; tripId?: string } {
  const tripId = /^\/trips\/([^/]+)/.exec(path)?.[1];
  return tripId && tripId !== 'new' ? { path, tripId } : { path };
}

function Panel({ bridge }: { bridge: Bridge }) {
  const api = useApi();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [running, setRunning] = useState(false);
  const [needToken, setNeedToken] = useState(false);
  const [draft, setDraft] = useState('');
  /** The next message starts a conversation, so it carries the page context. */
  const fresh = useRef(true);
  /** The agent has said or done something in this conversation, so the Mac app has a session to continue. */
  const answered = useRef(false);
  /** A tool in this turn changed data: pages reload when the turn ends. */
  const wrote = useRef(false);
  const triedToken = useRef(false);
  const connecting = useRef(false);
  const nextId = useRef(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);

  const add = useCallback((kind: Entry['kind'], text: string) => {
    const id = nextId.current++;
    setEntries((list) => [...list, { id, kind, text }]);
  }, []);

  const connect = useCallback(async () => {
    if (connecting.current) return;
    connecting.current = true;
    try {
      const { token } = await api.createToken({ name: 'Mac 聊天框' });
      setNeedToken(false);
      bridge.post({ type: 'setToken', token });
    } catch (err) {
      setNeedToken(true);
      add('error', `出错了：${err instanceof ApiError ? err.message : '没连上，再试一次'}`);
    } finally {
      connecting.current = false;
    }
  }, [api, bridge, add]);

  // Subscribed during commit, so an event sent right after the page renders isn't missed.
  useLayoutEffect(() => {
    const finish = () => {
      setRunning(false);
      if (wrote.current) {
        wrote.current = false;
        publishRefresh();
      }
    };
    return onAgentEvent((e) => {
      switch (e.type) {
        case 'toggle':
          setOpen((o) => !o);
          break;
        case 'status':
          setStatus(e);
          setRunning(e.running);
          if (!e.hasToken && e.agents.some((a) => a.found)) {
            // Create a key once by ourselves; if the Mac app still has none after that, let the user retry.
            if (triedToken.current) setNeedToken(true);
            else {
              triedToken.current = true;
              void connect();
            }
          }
          break;
        case 'text': {
          answered.current = true;
          const id = nextId.current++;
          setEntries((list) => {
            const last = list.at(-1);
            if (last?.kind === 'reply') return [...list.slice(0, -1), { ...last, text: last.text + e.text }];
            const text = e.text.trimStart();
            return text ? [...list, { id, kind: 'reply', text }] : list;
          });
          break;
        }
        case 'tool':
          answered.current = true;
          if (e.writes) wrote.current = true;
          add('tool', e.summary);
          break;
        case 'done':
          finish();
          break;
        case 'error':
          add('error', `出错了：${e.message}`);
          finish();
          break;
        case 'needToken':
          setNeedToken(true);
          // Nothing ran yet: the retry is still the first message and needs the context.
          if (!answered.current) fresh.current = true;
          finish();
          break;
      }
    });
  }, [add, connect]);

  useEffect(() => {
    if (!open) return;
    bridge.post({ type: 'status' });
    box.current?.focus();
  }, [open, bridge]);

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries, running]);

  if (!open) return null;

  const noAgent = status !== null && !status.agents.some((a) => a.found);

  function submit() {
    const prompt = draft.trim();
    if (!prompt || running || noAgent) return;
    const msg: AgentOut = fresh.current ? { type: 'send', prompt, context: context(pathname) } : { type: 'send', prompt };
    fresh.current = false;
    wrote.current = false;
    bridge.post(msg);
    add('user', prompt);
    setDraft('');
    setRunning(true);
  }

  function reset() {
    bridge.post({ type: 'reset' });
    setEntries([]);
    setRunning(false);
    fresh.current = true;
    answered.current = false;
  }

  function choose(kind: AgentKind) {
    if (kind === status?.current) return;
    // The other agent can't see this conversation, so switching starts a new one.
    bridge.post({ type: 'setAgent', agent: kind });
    setStatus((s) => s && { ...s, current: kind });
    setEntries([]);
    fresh.current = true;
    answered.current = false;
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // keyCode 229: Safari's Enter that commits an IME candidate reports isComposing false.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    e.preventDefault();
    submit();
  }

  return (
    <aside
      aria-label="助手"
      data-theme="default"
      className="agent-panel"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) setOpen(false);
      }}
    >
      <div className="agent-head">
        <h2>助手</h2>
        <button type="button" className="btn btn-quiet btn-sm" onClick={reset}>
          新对话
        </button>
        <button type="button" className="icon-btn agent-close" aria-label="关闭助手" onClick={() => setOpen(false)}>
          <X className="i" aria-hidden="true" />
        </button>
      </div>
      {status && status.agents.length > 0 ? (
        <div className="seg agent-switch">
          {status.agents.map((a) => (
            <button
              key={a.kind}
              type="button"
              className="seg-btn"
              aria-pressed={a.kind === status.current}
              disabled={!a.found || running}
              onClick={() => choose(a.kind)}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      {needToken ? (
        <div className="agent-alert">
          <p>连接已失效</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void connect()}>
            重新连接
          </button>
        </div>
      ) : null}
      <div className="agent-log" ref={log}>
        {noAgent ? (
          <p className="agent-empty">没找到 Claude Code 或 Codex。装好其中一个并登录以后，再打开这里。</p>
        ) : entries.length === 0 ? (
          <p className="agent-empty">让助手帮你导入预订、补漏。比如：把我下周滑雪的机票和酒店导进来。</p>
        ) : null}
        {entries.map((m) => (
          <p key={m.id} className={`agent-${m.kind}`}>
            {m.text}
          </p>
        ))}
        {running ? (
          <p role="status" className="agent-running">
            助手正在处理…
          </p>
        ) : null}
      </div>
      <div className="agent-foot">
        <label htmlFor="agent-input" className="sr-only">
          给助手的话
        </label>
        <textarea
          id="agent-input"
          ref={box}
          rows={2}
          className="agent-input"
          placeholder="告诉助手要做什么"
          value={draft}
          disabled={noAgent}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {running ? (
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => bridge.post({ type: 'stop' })}>
            停止
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" disabled={noAgent} onClick={submit}>
            发送
          </button>
        )}
      </div>
    </aside>
  );
}
