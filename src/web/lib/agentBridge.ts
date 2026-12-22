/** Messages between the page and the Mac app's chat bridge (mac/Sources/TripPack/AgentBridge.swift). */
export type AgentKind = 'claude' | 'codex';

export type AgentOut =
  | { type: 'status' }
  /** `context` marks the first message of a new conversation. */
  | { type: 'send'; prompt: string; context?: { path: string; tripId?: string } }
  | { type: 'stop' }
  | { type: 'reset' }
  | { type: 'setAgent'; agent: AgentKind }
  | { type: 'setToken'; token: string };

export type AgentIn =
  | { type: 'status'; agents: { kind: AgentKind; label: string; found: boolean }[]; current: AgentKind | null; hasToken: boolean; running: boolean }
  | { type: 'text'; text: string }
  | { type: 'tool'; summary: string; writes: boolean }
  | { type: 'done' }
  | { type: 'error'; message: string }
  | { type: 'needToken' }
  | { type: 'toggle' };

export const AGENT_EVENT = 'tp:agent';

type Handler = { postMessage(msg: unknown): void };

/** The Mac app's message handler, or null in a browser (no panel there). */
export function agentBridge(): { post(msg: AgentOut): void } | null {
  const handler = (window as Window & { webkit?: { messageHandlers?: { tripPackAgent?: Handler } } }).webkit?.messageHandlers?.tripPackAgent;
  return handler ? { post: (msg) => handler.postMessage(msg) } : null;
}

/** The Mac app dispatches `tp:agent` CustomEvents on window. */
export function onAgentEvent(cb: (e: AgentIn) => void): () => void {
  const listener = (e: Event) => cb((e as CustomEvent<AgentIn>).detail);
  window.addEventListener(AGENT_EVENT, listener);
  return () => window.removeEventListener(AGENT_EVENT, listener);
}
