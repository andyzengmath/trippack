import { z } from 'zod';
import type { TripDetail, TripSummary } from '../../shared/api';
import { isValidDate } from '../../shared/quantity';
import {
  CheckInput,
  ItineraryInput,
  ModuleInput,
  ModuleItemInput,
  ModulePatch,
  TravelerListInput,
  TripCreateInput,
  TripItemInput,
  TripItemPatch,
  TripPatch,
} from '../../shared/schemas';
import type { ItineraryItem, ItineraryType, ModuleItem, ModuleWithItems, TripItem } from '../../shared/types';

/** An in-process request to /api as the token's owner. */
export type InternalCall = (
  method: 'GET' | 'POST' | 'PATCH' | 'PUT',
  path: string,
  body?: unknown,
) => Promise<{ status: number; data: unknown }>;

export interface McpTool {
  name: string;
  description: string;
  input: z.ZodType;
  run(args: unknown, call: InternalCall): Promise<{ summary: string; data: unknown }>;
}

/** A failure the agent should see as the tool's result, not as a protocol error. */
export class ToolError extends Error {}

/** `path: message` for each issue, so the agent can tell which field to fix. */
export function formatIssues(issues: readonly { path: readonly PropertyKey[]; message: string }[]): string {
  return issues.map((i) => (i.path.length ? `${i.path.map(String).join('.')}: ${i.message}` : i.message)).join('；');
}

async function api<T>(call: InternalCall, method: 'GET' | 'POST' | 'PATCH' | 'PUT', path: string, body?: unknown): Promise<T> {
  const { status, data } = await call(method, path, body);
  if (status >= 400) {
    const err = (data ?? {}) as { error?: unknown; issues?: unknown };
    const message = typeof err.error === 'string' ? err.error : `请求失败（${status}）`;
    const detail = Array.isArray(err.issues) && err.issues.length ? `（${formatIssues(err.issues)}）` : '';
    throw new ToolError(message + detail);
  }
  return data as T;
}

const enc = encodeURIComponent;
const id = z.string().min(1).max(100);
const date = z.string().refine(isValidDate, { message: '日期要写成 YYYY-MM-DD' });

const TYPE_NAMES: Record<ItineraryType, string> = {
  flight: '航班',
  lodging: '住宿',
  car: '租车',
  train: '火车',
  ticket: '门票',
  other: '行程项',
};

const tripLine = (d: TripDetail) => `${d.trip.name}（${d.trip.startDate}–${d.trip.endDate}）`;

/** Defines a tool so `run` gets the parsed input type; the protocol parses before calling. */
function tool<S extends z.ZodType>(t: {
  name: string;
  description: string;
  input: S;
  run(args: z.infer<S>, call: InternalCall): Promise<{ summary: string; data: unknown }>;
}): McpTool {
  return t as McpTool;
}

const norm = (s: string) => s.trim().toLowerCase();

/** An airport/station code like DEN when there is one ("DEN 丹佛", "Denver (DEN)"), else the whole place. */
const placeKey = (s: string) => /\b[A-Z]{3}\b/.exec(s)?.[0] ?? norm(s);
const samePlace = (a: string, b: string) => !a.trim() || !b.trim() || placeKey(a) === placeKey(b);

/**
 * externalRef first; then type + vendor + confirmation. Flights and trains also need the same route,
 * because every leg of a round trip shares one confirmation code.
 */
function findSame(existing: ItineraryItem[], item: ItineraryInput): ItineraryItem | undefined {
  if (item.externalRef) {
    const byRef = existing.find((e) => e.externalRef === item.externalRef);
    if (byRef) return byRef;
  }
  if (!item.confirmation.trim()) return undefined;
  const legs = item.type === 'flight' || item.type === 'train';
  return existing.find(
    (e) =>
      e.type === item.type &&
      norm(e.vendor) === norm(item.vendor) &&
      norm(e.confirmation) === norm(item.confirmation) &&
      (!legs || (samePlace(e.fromPlace, item.fromPlace) && samePlace(e.toPlace, item.toPlace))),
  );
}

/** Only the fields the booking gave, so an update never blanks what is already there. */
const givenFields = (item: ItineraryInput) =>
  Object.fromEntries(Object.entries(item).filter(([, v]) => v !== '' && v !== null));

/**
 * The trip as agents read it. A real trip's TripDetail is ~60 KB, mostly ids and default values, which is over
 * Claude Code's tool-output limit; this keeps what the tools need, leaves defaults out, and folds checks into each
 * item as 「人·段」.
 */
function agentTrip(d: TripDetail) {
  const { id, name, startDate, endDate, destinations, homeCountry, tags, theme } = d.trip;
  const person = new Map<string, string>([...d.travelers.map((t) => [t.id, t.name] as const), ['*', '全队']]);
  const legName = new Map(d.legs.map((l) => [l.id, l.name]));
  const moduleName = new Map(d.modules.map((m) => [m.id, m.name]));
  const checked = new Map<string, string[]>();
  for (const c of d.checks) {
    const who = `${person.get(c.travelerKey) ?? c.travelerKey}·${legName.get(c.legId) ?? c.legId}`;
    checked.set(c.tripItemId, [...(checked.get(c.tripItemId) ?? []), who]);
  }
  const firstLeg = d.legs[0]?.id;
  return {
    trip: { id, name, startDate, endDate, destinations, homeCountry, tags, theme },
    me: d.me,
    travelers: d.travelers.map((t) => ({ id: t.id, name: t.name })),
    legs: d.legs.map((l) => ({ id: l.id, kind: l.kind, name: l.name })),
    itinerary: d.itinerary.map(({ tripId: _, ...i }) => Object.fromEntries(Object.entries(i).filter(([, v]) => v !== '' && v !== null))),
    modules: d.modules.map((m) => ({ id: m.id, name: m.name, active: m.active, ...(m.override ? { override: m.override } : {}) })),
    items: d.items.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      per: i.per,
      ...(i.kind === 'todo' ? { kind: i.kind } : {}),
      ...(i.qty.type === 'fixed' && i.qty.n === 1 ? {} : { qty: i.qty }),
      ...(i.phase === 'return' ? { phase: i.phase } : {}),
      ...(i.legId !== firstLeg ? { leg: legName.get(i.legId) ?? i.legId } : {}),
      ...(i.sourceModuleId ? { module: moduleName.get(i.sourceModuleId) ?? i.sourceModuleId } : {}),
      ...(i.note ? { note: i.note } : {}),
      ...(i.assigneeId ? { assignee: person.get(i.assigneeId) ?? i.assigneeId } : {}),
      ...(i.noReturn ? { noReturn: true } : {}),
      ...(i.toBuy ? { toBuy: true } : {}),
      ...(i.undecided ? { undecided: true } : {}),
      ...(i.skip ? { skip: true } : {}),
      ...(checked.has(i.id) ? { checked: checked.get(i.id) } : {}),
    })),
    facts: d.facts,
  };
}

export const TOOLS: McpTool[] = [
  tool({
    name: 'list_trips',
    description: '列出所有行程（名称、日期、目的地、人数）。给了 from / to（YYYY-MM-DD）就只列和这段日期有重叠的。',
    input: z.object({ from: date.optional(), to: date.optional() }),
    async run({ from, to }, call) {
      const all = await api<TripSummary[]>(call, 'GET', '/api/trips');
      const trips = all.filter((t) => (!from || t.endDate >= from) && (!to || t.startDate <= to));
      return { summary: `共 ${trips.length} 趟行程`, data: trips };
    },
  }),
  tool({
    name: 'get_trip',
    description:
      '读一趟行程：同行的人、段、行程项（航班、住宿等）、清单、模块状态。清单每项只写和默认值不同的字段；module 是它来自哪个模块（没有就是手动加的）；checked 是已勾上的「人·段」，全队一份的写「全队」。',
    input: z.object({ trip_id: id }),
    async run({ trip_id }, call) {
      const d = await api<TripDetail>(call, 'GET', `/api/trips/${enc(trip_id)}`);
      return { summary: `${tripLine(d)}，${d.itinerary.length} 个行程项，${d.items.length} 项清单`, data: agentTrip(d) };
    },
  }),
  tool({
    name: 'create_trip',
    description:
      '新建行程并按模块规则生成清单。travelers 至少一人（{ name }）；destinations 是 { city, country }，country 用两位代码。',
    input: TripCreateInput,
    async run(args, call) {
      const d = await api<TripDetail>(call, 'POST', '/api/trips', args);
      return { summary: `已新建行程「${d.trip.name}」（${d.trip.startDate}–${d.trip.endDate}）`, data: agentTrip(d) };
    },
  }),
  tool({
    name: 'update_trip',
    description:
      '修改行程。patch 改名称、日期、目的地、标签；travelers 是完整的同行名单：要保留的人带上 get_trip 里的 id，不带 id 的算新加的人，名单里没有的人会被移出这趟行程。两个至少给一个。',
    input: z
      .object({ trip_id: id, patch: TripPatch.optional(), travelers: TravelerListInput.optional() })
      .refine((v) => v.patch !== undefined || v.travelers !== undefined, { message: 'patch 和 travelers 至少给一个' }),
    async run({ trip_id, patch, travelers }, call) {
      const path = `/api/trips/${enc(trip_id)}`;
      let d: TripDetail | undefined;
      if (patch) d = await api<TripDetail>(call, 'PATCH', path, patch);
      if (travelers) d = await api<TripDetail>(call, 'PUT', `${path}/travelers`, travelers);
      return { summary: `已更新行程「${d!.trip.name}」`, data: agentTrip(d!) };
    },
  }),
  tool({
    name: 'upsert_itinerary_item',
    description:
      '添加或更新一个行程项（航班、住宿、租车、火车、门票等）。先按 externalRef 找，再按「type + vendor + confirmation」找已有的同一条（航班、火车还要出发地、到达地相同，因为往返各段共用一个确认号）：找到就更新，只改给了值的字段；找不到就新建。所以重复导入不会多出来。时间写成带时区偏移的 ISO 8601，并填 IANA 时区 startTz / endTz。住宿可以带酒店照片 imageUrl、电话 phone、官网 website（链接都要 https）。',
    input: z.object({ trip_id: id, item: ItineraryInput }),
    async run({ trip_id, item }, call) {
      const before = await api<TripDetail>(call, 'GET', `/api/trips/${enc(trip_id)}`);
      const same = findSame(before.itinerary, item);
      const name = item.title || item.vendor;
      if (same) {
        const d = await api<TripDetail>(call, 'PATCH', `/api/itinerary/${enc(same.id)}`, givenFields(item));
        const updated = d.itinerary.find((i) => i.id === same.id);
        return { summary: `已更新${TYPE_NAMES[item.type]}「${name}」`, data: { action: 'updated', item: updated } };
      }
      const d = await api<TripDetail>(call, 'POST', `/api/trips/${enc(trip_id)}/itinerary`, item);
      const old = new Set(before.itinerary.map((i) => i.id));
      const created = d.itinerary.find((i) => !old.has(i.id));
      return { summary: `已添加${TYPE_NAMES[item.type]}「${name}」`, data: { action: 'created', item: created } };
    },
  }),
  tool({
    name: 'add_items',
    description:
      '往一趟行程的清单里手动加东西，一次 1–10 项。要办的事（办签证、买保险）用 kind: "todo"。手动加的不会被重新生成删掉。',
    input: z.object({ trip_id: id, items: z.array(TripItemInput).min(1).max(10) }),
    async run({ trip_id, items }, call) {
      const added: TripItem[] = [];
      for (const item of items) {
        try {
          added.push(await api<TripItem>(call, 'POST', `/api/trips/${enc(trip_id)}/items`, item));
        } catch (err) {
          if (!(err instanceof ToolError) || added.length === 0) throw err;
          throw new ToolError(`已添加 ${added.length} 项（${added.map((i) => i.name).join('、')}），第 ${added.length + 1} 项出错：${err.message}`);
        }
      }
      return { summary: `已添加 ${added.length} 项：${added.map((i) => i.name).join('、')}`, data: added };
    },
  }),
  tool({
    name: 'update_item',
    description: '修改清单里的一项（名称、类别、数量、备注、要买、待定、跳过等）。',
    input: z.object({ item_id: id, patch: TripItemPatch }),
    async run({ item_id, patch }, call) {
      const item = await api<TripItem>(call, 'PATCH', `/api/items/${enc(item_id)}`, patch);
      return { summary: `已更新「${item.name}」`, data: item };
    },
  }),
  tool({
    name: 'set_check',
    description:
      '勾上或取消勾选清单里的一项。travelerKey：每人一份（per: "each"）的填那个人的 traveler id，全队一份（per: "group"）的填 "*"；legId 是 get_trip 里 legs 的 id（去程或回程）。',
    input: z.object({ item_id: id, check: CheckInput }),
    async run({ item_id, check }, call) {
      await api<null>(call, 'PUT', `/api/items/${enc(item_id)}/check`, check);
      return { summary: check.checked ? '已勾上' : '已取消勾选', data: { itemId: item_id, ...check } };
    },
  }),
  tool({
    name: 'list_modules',
    description: '列出模块库：每个模块的规则（什么样的行程会用到）和有几项。看具体有哪些东西用 get_module。',
    input: z.object({}),
    async run(_args, call) {
      const modules = await api<ModuleWithItems[]>(call, 'GET', '/api/modules');
      const data = modules.map(({ items, ...m }) => ({ ...m, itemCount: items.length }));
      return { summary: `共 ${modules.length} 个模块`, data };
    },
  }),
  tool({
    name: 'get_module',
    description: '读一个模块的规则和全部物品。',
    input: z.object({ module_id: id }),
    async run({ module_id }, call) {
      const modules = await api<ModuleWithItems[]>(call, 'GET', '/api/modules');
      const m = modules.find((x) => x.id === module_id);
      if (!m) throw new ToolError('没有这个模块');
      return { summary: `模块「${m.name}」，${m.items.length} 项`, data: m };
    },
  }),
  tool({
    name: 'upsert_module',
    description:
      '新建或修改模块。给 module_id 就修改那个模块，只改 module 里给了的字段；不给就新建，这时 module 里 name、rule、defaultPer、defaultVisibility 必填。',
    input: z
      .object({ module_id: id.optional(), module: ModulePatch })
      .refine((v) => v.module_id !== undefined || ModuleInput.safeParse(v.module).success, {
        message: '新建模块时 name、rule、defaultPer、defaultVisibility 必填',
        path: ['module'],
      }),
    async run({ module_id, module }, call) {
      if (module_id) {
        const m = await api<ModuleWithItems>(call, 'PATCH', `/api/modules/${enc(module_id)}`, module);
        return { summary: `已更新模块「${m.name}」`, data: m };
      }
      const m = await api<ModuleWithItems>(call, 'POST', '/api/modules', module);
      return { summary: `已新建模块「${m.name}」`, data: m };
    },
  }),
  tool({
    name: 'add_module_items',
    description: '往模块里加东西，一次 1–10 项。以后符合这个模块规则的行程都会带上它们。',
    input: z.object({ module_id: id, items: z.array(ModuleItemInput).min(1).max(10) }),
    async run({ module_id, items }, call) {
      const added: ModuleItem[] = [];
      for (const item of items) {
        try {
          added.push(await api<ModuleItem>(call, 'POST', `/api/modules/${enc(module_id)}/items`, item));
        } catch (err) {
          if (!(err instanceof ToolError) || added.length === 0) throw err;
          throw new ToolError(`已往模块加了 ${added.length} 项（${added.map((i) => i.name).join('、')}），第 ${added.length + 1} 项出错：${err.message}`);
        }
      }
      return { summary: `已往模块加了 ${added.length} 项：${added.map((i) => i.name).join('、')}`, data: added };
    },
  }),
  tool({
    name: 'promote_item',
    description: '把行程清单里手动加的一项记进模块，以后类似的行程会自动带上。',
    input: z.object({ item_id: id, module_id: id }),
    async run({ item_id, module_id }, call) {
      const data = await api<{ item: TripItem }>(call, 'POST', `/api/items/${enc(item_id)}/promote`, { moduleId: module_id });
      return { summary: `已把「${data.item.name}」记进模块`, data };
    },
  }),
  tool({
    name: 'regenerate',
    description: '按模块规则重新生成一趟行程的清单。手动加的和改过的不会被删。',
    input: z.object({ trip_id: id }),
    async run({ trip_id }, call) {
      const d = await api<TripDetail>(call, 'POST', `/api/trips/${enc(trip_id)}/regenerate`);
      return { summary: `已按规则重新生成清单：${d.items.length} 项`, data: agentTrip(d) };
    },
  }),
];
