import type { TripDetail } from '../../shared/api';
import { orderCategories } from '../../shared/categories';
import { appliesTo } from '../../shared/generate';
import { formatDateRange, qtyLabel } from '../../shared/quantity';
import type { ItineraryItem, ThemeId, Traveler, TripItem } from '../../shared/types';

/** `me` is a traveler id on this trip. */
export interface ViewOpts {
  me: string;
  onlyUnpacked: boolean;
}

export interface PackRow {
  itemId: string;
  travelerKey: string;
  legId: string;
  label: string;
  note: string;
  qtyLabel: string;
  checked: boolean;
  skip: boolean;
  undecided: boolean;
  stale: boolean;
  assigneeName: string | null;
  /** Added by hand (no source module). */
  manual: boolean;
}

export interface TodoRow {
  itemId: string;
  travelerKey: string;
  legId: string;
  label: string;
  kind: 'todo' | 'buy';
  done: boolean;
  undecided: boolean;
}

export interface CategoryGroup {
  category: string;
  rows: PackRow[];
}

type Count = { done: number; total: number };

export interface TripView {
  theme: ThemeId;
  days: number;
  dateLabel: string;
  peopleLabel: string;
  /** By start time; items without one go last. */
  itinerary: ItineraryItem[];
  before: { rows: TodoRow[]; remaining: number };
  packing: { groups: CategoryGroup[]; done: number; total: number; allPacked: boolean };
  ret: { packedBack: Count; bringBack: Count };
}

export interface ReturnView {
  packedBack: CategoryGroup[];
  bringBack: PackRow[];
  done: number;
  total: number;
  allPacked: boolean;
}

/** The check key `me` uses for this item: '*' for group items, `me` if it applies to them, otherwise null. */
export function travelerKeyFor(
  item: Pick<TripItem, 'per' | 'visibility'>,
  me: string,
  travelers: Pick<Traveler, 'id' | 'ownerId'>[],
): string | null {
  const keys = appliesTo(item, travelers);
  if (keys.includes('*')) return '*';
  return keys.includes(me) ? me : null;
}

const keyOf = (itemId: string, travelerKey: string, legId: string) => `${itemId}|${travelerKey}|${legId}`;
const bySortThenName = (a: TripItem, b: TripItem) => a.sort - b.sort || a.name.localeCompare(b.name, 'zh-CN');
const startTime = (i: ItineraryItem) => (i.startAt ? Date.parse(i.startAt) : Number.POSITIVE_INFINITY);

function prepare(d: TripDetail, me: string) {
  const checked = new Set(d.checks.map((c) => keyOf(c.tripItemId, c.travelerKey, c.legId)));
  const names = new Map(d.travelers.map((t) => [t.id, t.name]));
  const outbound = d.legs.find((l) => l.kind === 'outbound')?.id ?? '';
  const ret = d.legs.find((l) => l.kind === 'return')?.id ?? '';
  const isChecked = (itemId: string, key: string, legId: string) => checked.has(keyOf(itemId, key, legId));
  /** Items that apply to `me`, in display order, with the key `me` checks them under. */
  const mine = [...d.items].sort(bySortThenName).flatMap((item) => {
    const key = travelerKeyFor(item, me, d.travelers);
    return key === null ? [] : [{ item, key }];
  });
  const packRow = (item: TripItem, key: string, legId: string): PackRow => ({
    itemId: item.id,
    travelerKey: key,
    legId,
    label: item.name,
    note: item.note,
    qtyLabel: qtyLabel(item.qty, d.days, appliesTo(item, d.travelers).length),
    checked: isChecked(item.id, key, legId),
    skip: item.skip,
    undecided: item.undecided,
    stale: item.stale,
    assigneeName: item.assigneeId ? (names.get(item.assigneeId) ?? null) : null,
    manual: item.sourceModuleId === null,
  });
  return { outbound, ret, isChecked, mine, packRow };
}

type Placed = { category: string; row: PackRow };

function count(rows: PackRow[]): Count {
  const counted = rows.filter((r) => !r.skip);
  return { done: counted.filter((r) => r.checked).length, total: counted.length };
}

const visible = (rows: Placed[], onlyUnpacked: boolean) =>
  onlyUnpacked ? rows.filter(({ row }) => !row.checked && !row.skip) : rows;

function groupByCategory(rows: Placed[]): CategoryGroup[] {
  return orderCategories(rows.map((r) => r.category))
    .map((category) => ({ category, rows: rows.filter((r) => r.category === category).map((r) => r.row) }))
    .filter((g) => g.rows.length > 0);
}

/** What goes into the check-out list: packed on the way out (minus used-up things), plus things to bring back. */
function returnRows(d: TripDetail, me: string) {
  const p = prepare(d, me);
  const packedBack: Placed[] = p.mine
    .filter(
      ({ item, key }) =>
        item.kind === 'pack' &&
        item.phase === 'outbound' &&
        !item.noReturn &&
        !item.skip &&
        p.isChecked(item.id, key, p.outbound),
    )
    .map(({ item, key }) => ({ category: item.category, row: p.packRow(item, key, p.ret) }));
  const bringBack: Placed[] = p.mine
    .filter(({ item }) => item.kind === 'pack' && item.phase === 'return')
    .map(({ item, key }) => ({ category: item.category, row: p.packRow(item, key, p.ret) }));
  return { packedBack, bringBack };
}

export function buildTripView(d: TripDetail, o: ViewOpts, currentYear: number): TripView {
  const p = prepare(d, o.me);

  const todos: TodoRow[] = [];
  const buys: TodoRow[] = [];
  for (const { item, key } of p.mine) {
    if (item.skip) continue;
    const base = { itemId: item.id, travelerKey: key, legId: p.outbound, undecided: item.undecided };
    if (item.kind === 'todo') todos.push({ ...base, label: item.name, kind: 'todo', done: p.isChecked(item.id, key, p.outbound) });
    else if (item.toBuy) buys.push({ ...base, label: `买：${item.name}`, kind: 'buy', done: false });
  }
  const beforeRows = [...todos, ...buys];

  const packing: Placed[] = p.mine
    .filter(({ item }) => item.kind === 'pack' && item.phase === 'outbound' && !item.toBuy)
    .map(({ item, key }) => ({ category: item.category, row: p.packRow(item, key, p.outbound) }));
  const packCount = count(packing.map((r) => r.row));

  const back = returnRows(d, o.me);

  return {
    theme: d.theme,
    days: d.days,
    dateLabel: formatDateRange(d.trip.startDate, d.trip.endDate, currentYear),
    peopleLabel: `${d.travelers.length} 人`,
    itinerary: [...d.itinerary].sort((a, b) => {
      const [x, y] = [startTime(a), startTime(b)];
      return x === y ? 0 : x < y ? -1 : 1;
    }),
    before: { rows: beforeRows, remaining: beforeRows.filter((r) => !r.done).length },
    packing: {
      groups: groupByCategory(visible(packing, o.onlyUnpacked)),
      ...packCount,
      allPacked: packCount.total > 0 && packCount.done === packCount.total,
    },
    ret: {
      packedBack: count(back.packedBack.map((r) => r.row)),
      bringBack: count(back.bringBack.map((r) => r.row)),
    },
  };
}

export function buildReturnView(d: TripDetail, o: ViewOpts): ReturnView {
  const { packedBack, bringBack } = returnRows(d, o.me);
  const total = count([...packedBack, ...bringBack].map((r) => r.row));
  return {
    packedBack: groupByCategory(visible(packedBack, o.onlyUnpacked)),
    bringBack: visible(bringBack, o.onlyUnpacked).map((r) => r.row),
    ...total,
    allPacked: total.total > 0 && total.done === total.total,
  };
}
