import { z } from 'zod';
import { type InternalCall, TOOLS, ToolError, formatIssues } from './tools';

/** Newest first; an unknown requested version gets the newest. */
export const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;

const INSTRUCTIONS =
  'TripPack 旅行清单。先用 list_trips / get_trip 找到行程再修改；时间写成带时区偏移的 ISO 8601，国家用两位代码；导入预订用 upsert_itinerary_item（按确认号去重）；没有删除工具。';

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;

type Id = string | number | null;
type Reply = { jsonrpc: '2.0'; id: Id } & ({ result: unknown } | { error: { code: number; message: string } });

const ok = (id: Id, result: unknown): Reply => ({ jsonrpc: '2.0', id, result });
const fail = (id: Id, code: number, message: string): Reply => ({ jsonrpc: '2.0', id, error: { code, message } });
const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });

export const parseErrorReply = () => fail(null, PARSE_ERROR, 'Parse error');

const TOOL_LIST = () => ({
  tools: TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: z.toJSONSchema(t.input, { io: 'input', unrepresentable: 'any' }),
  })),
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

async function callTool(id: Id, params: Record<string, unknown>, call: InternalCall): Promise<Reply> {
  const tool = TOOLS.find((t) => t.name === params.name);
  if (!tool) return fail(id, INVALID_PARAMS, `没有这个工具：${String(params.name)}`);
  const parsed = tool.input.safeParse(params.arguments ?? {});
  if (!parsed.success) return ok(id, text(`参数不对：${formatIssues(parsed.error.issues)}`, true));
  try {
    const { summary, data } = await tool.run(parsed.data, call);
    return ok(id, text(`${summary}\n\n${JSON.stringify(data)}`));
  } catch (err) {
    if (err instanceof ToolError) return ok(id, text(`出错了：${err.message}`, true));
    console.error(err);
    return fail(id, INTERNAL_ERROR, '服务器出错了');
  }
}

/** One message; null when nothing should be sent back (a notification or a client's response). */
async function handleOne(msg: unknown, call: InternalCall): Promise<Reply | null> {
  if (!isRecord(msg) || msg.jsonrpc !== '2.0') return fail(null, INVALID_REQUEST, 'Invalid Request');
  const id = (msg.id ?? null) as Id;
  if (typeof msg.method !== 'string') {
    return 'result' in msg || 'error' in msg ? null : fail(id, INVALID_REQUEST, 'Invalid Request');
  }
  if (!('id' in msg)) return null;
  const params = isRecord(msg.params) ? msg.params : {};

  switch (msg.method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      const version = SUPPORTED_VERSIONS.find((v) => v === asked) ?? SUPPORTED_VERSIONS[0];
      return ok(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'trippack', title: 'TripPack', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, TOOL_LIST());
    case 'tools/call':
      return callTool(id, params, call);
    default:
      return fail(id, METHOD_NOT_FOUND, `Method not found: ${msg.method}`);
  }
}

/** A single message or a batch; null means there is nothing to reply (only notifications). */
export async function handleMcp(body: unknown, call: InternalCall): Promise<unknown | null> {
  if (!Array.isArray(body)) return handleOne(body, call);
  if (body.length === 0) return fail(null, INVALID_REQUEST, 'Invalid Request');
  const replies: Reply[] = [];
  for (const msg of body) {
    const reply = await handleOne(msg, call);
    if (reply) replies.push(reply);
  }
  return replies.length ? replies : null;
}
