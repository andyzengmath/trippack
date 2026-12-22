import type { z } from 'zod';
import { normalizeName } from './categories';
import type { TripItemInput } from './schemas';
import type { Kind, ModuleItem, ModuleWithItems, Per, Phase, Qty, Visibility } from './types';

/** Same limit as `itemName` in schemas. */
export const MAX_NAME = 60;

/** A module item offered by quick add, with what's needed to copy it onto a trip or into another module. */
export interface CatalogEntry {
  name: string;
  category: string;
  kind: Kind;
  per: Per | null;
  visibility: Visibility | null;
  qty: Qty;
  phase: Phase;
  noReturn: boolean | null;
  note: string;
  moduleId: string;
  moduleName: string;
  defaultPer: Per;
  defaultVisibility: Visibility;
}

export type ModuleItemFields = Omit<ModuleItem, 'id' | 'moduleId' | 'sort'>;

const INLINE_SEPARATORS = /[、，,；;]+/u;
/**
 * Bullets, numbering ("1." "1)" "1．" "1）" not followed by another digit, so "2.5mm" stays; "1、" "(1)" "（1）"
 * "①"), and checkbox / tick marks (with an emoji variation selector) from pasted lists.
 */
const LIST_MARKERS = /^(?:\s*(?:[-*•·]|\d+[.)．）](?!\d)|\d+、|[（(]\d+[)）]|[①-⑳]|\[[ xX]?\]|[☐☑✓✔✅]\uFE0F?))+\s*/u;
const stripMarkers = (s: string) => s.replace(LIST_MARKERS, '');

/** One name per entry of a typed or pasted list; blanks and repeats (by normalized name) dropped. */
export function splitNames(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  // A line's own marker goes first, so "1、雨伞" isn't split at its "、".
  const parts = text.split(/[\r\n]+/u).flatMap((line) => stripMarkers(line).split(INLINE_SEPARATORS));
  for (const part of parts) {
    const name = stripMarkers(part).trim();
    const key = normalizeName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/** Every module item, modules and items in their saved order. */
export function buildCatalog(modules: ModuleWithItems[], excludeModuleId?: string): CatalogEntry[] {
  return [...modules]
    .filter((m) => m.id !== excludeModuleId)
    .sort((a, b) => a.sort - b.sort)
    .flatMap((m) =>
      [...m.items]
        .sort((a, b) => a.sort - b.sort)
        .map((i) => ({
          name: i.name,
          category: i.category,
          kind: i.kind,
          per: i.per,
          visibility: i.visibility,
          qty: i.qty,
          phase: i.phase,
          noReturn: i.noReturn,
          note: i.note,
          moduleId: m.id,
          moduleName: m.name,
          defaultPer: m.defaultPer,
          defaultVisibility: m.defaultVisibility,
        })),
    );
}

export function findExact(catalog: CatalogEntry[], name: string): CatalogEntry | undefined {
  const key = normalizeName(name);
  return key ? catalog.find((e) => normalizeName(e.name) === key) : undefined;
}

/** Entries containing `query`, those starting with it first; one per name, none whose name is in `exclude`. */
export function suggest(catalog: CatalogEntry[], query: string, exclude: Iterable<string>, limit = 5): CatalogEntry[] {
  const q = normalizeName(query);
  if (!q) return [];
  const taken = new Set([...exclude].map(normalizeName));
  const starts: CatalogEntry[] = [];
  const contains: CatalogEntry[] = [];
  for (const e of catalog) {
    const key = normalizeName(e.name);
    if (taken.has(key) || !key.includes(q)) continue;
    taken.add(key);
    (key.startsWith(q) ? starts : contains).push(e);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** The add-item body for a trip; a match brings its spelling and settings, `phase` is always the page's. */
export function tripItemBody(
  name: string,
  match: CatalogEntry | undefined,
  category: string,
  phase: Phase,
): z.input<typeof TripItemInput> {
  if (!match) return { name, category, phase };
  return {
    name: match.name,
    category: match.category,
    kind: match.kind,
    per: match.per ?? match.defaultPer,
    visibility: match.visibility ?? match.defaultVisibility,
    qty: match.qty,
    phase,
    note: match.note,
    ...(match.noReturn === null ? {} : { noReturn: match.noReturn }),
  };
}

/** The add-item body for a module; a match keeps its nulls so they follow this module's defaults. */
export function moduleItemBody(name: string, match: CatalogEntry | undefined, category: string): ModuleItemFields {
  if (!match) {
    return { name, category, kind: 'pack', per: null, visibility: null, qty: { type: 'fixed', n: 1 }, phase: 'outbound', noReturn: null, note: '' };
  }
  return {
    name: match.name,
    category: match.category,
    kind: match.kind,
    per: match.per,
    visibility: match.visibility,
    qty: match.qty,
    phase: match.phase,
    noReturn: match.noReturn,
    note: match.note,
  };
}
