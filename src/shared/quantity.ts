import type { Qty } from './types';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

interface ParsedDate {
  y: number;
  m: number;
  d: number;
  utc: number;
}

function parseDate(value: string): ParsedDate {
  const match = DATE_RE.exec(value);
  if (!match) throw new RangeError(`日期格式不对：${value}`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const utc = Date.UTC(y, m - 1, d);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new RangeError(`不是有效的日期：${value}`);
  }
  return { y, m, d, utc };
}

export function isValidDate(value: string): boolean {
  try {
    parseDate(value);
    return true;
  } catch {
    return false;
  }
}

/** Inclusive of both ends: 2/13–2/23 is 11 days. */
export function tripDays(start: string, end: string): number {
  const a = parseDate(start);
  const b = parseDate(end);
  if (b.utc < a.utc) throw new RangeError('结束日期不能早于出发日期');
  return Math.round((b.utc - a.utc) / DAY_MS) + 1;
}

export function resolveQty(q: Qty, days: number): number {
  const n = q.type === 'fixed' ? q.n : days + q.k;
  return Math.max(1, n);
}

export function qtyLabel(q: Qty, days: number, people: number): string {
  const n = resolveQty(q, days);
  if (n === 1) return '';
  return people > 1 ? `×${n}/人` : `×${n}`;
}

export function formatDateRange(start: string, end: string, currentYear: number): string {
  const a = parseDate(start);
  const b = parseDate(end);
  const md = (x: ParsedDate) => `${x.m}/${x.d}`;
  if (a.y !== b.y) return `${a.y}/${md(a)}–${b.y}/${md(b)}`;
  const prefix = a.y === currentYear ? '' : `${a.y}/`;
  if (a.utc === b.utc) return `${prefix}${md(a)}`;
  return `${prefix}${md(a)}–${md(b)}`;
}
