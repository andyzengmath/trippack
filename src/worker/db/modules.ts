import type { Module, ModuleItem, ModuleWithItems } from '../../shared/types';
import { type ColumnMap, json, toDbOrNull, updateStmt } from './core';
import { moduleFromRow, moduleItemFromRow } from './mappers';

/** One batch: modules and their items, both ordered by sort. Soft-deleted rows are skipped unless asked for. */
export async function loadModules(db: D1Database, opts: { includeDeleted?: boolean } = {}): Promise<ModuleWithItems[]> {
  const live = opts.includeDeleted ? '' : ' WHERE deleted_at IS NULL';
  const [mods, items] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT * FROM modules${live} ORDER BY sort, created_at`),
    db.prepare(`SELECT * FROM module_items${live} ORDER BY sort, created_at`),
  ]);
  const byModule = new Map<string, ModuleItem[]>();
  for (const row of items.results) {
    const item = moduleItemFromRow(row);
    const list = byModule.get(item.moduleId);
    if (list) list.push(item);
    else byModule.set(item.moduleId, [item]);
  }
  return mods.results.map((row) => {
    const m = moduleFromRow(row);
    return { ...m, items: byModule.get(m.id) ?? [] };
  });
}

const MODULE_COLUMNS: ColumnMap<Omit<Module, 'id'>> = {
  name: ['name'],
  description: ['description'],
  rule: ['rule', json],
  defaultPer: ['default_per'],
  defaultVisibility: ['default_visibility'],
  customCategories: ['custom_categories', json],
  sort: ['sort'],
};

const MODULE_ITEM_COLUMNS: ColumnMap<Omit<ModuleItem, 'id' | 'moduleId'>> = {
  name: ['name'],
  category: ['category'],
  kind: ['kind'],
  per: ['per'],
  visibility: ['visibility'],
  qty: ['qty', json],
  phase: ['phase'],
  noReturn: ['no_return', toDbOrNull],
  note: ['note'],
  sort: ['sort'],
};

export function insertModuleStmt(db: D1Database, m: Module, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO modules (id, name, description, rule, default_per, default_visibility, custom_categories, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(m.id, m.name, m.description, json(m.rule), m.defaultPer, m.defaultVisibility, json(m.customCategories), m.sort, now, now);
}

export function updateModuleStmt(
  db: D1Database,
  id: string,
  patch: Partial<Omit<Module, 'id'>>,
  now: string,
): D1PreparedStatement {
  return updateStmt(db, 'modules', id, patch, MODULE_COLUMNS, { updated_at: now });
}

export function setModuleDeletedStmt(db: D1Database, id: string, deletedAt: string | null): D1PreparedStatement {
  return db.prepare('UPDATE modules SET deleted_at = ? WHERE id = ?').bind(deletedAt, id);
}

export function insertModuleItemStmt(db: D1Database, it: ModuleItem, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO module_items (id, module_id, name, category, kind, per, visibility, qty, phase, no_return, note, sort, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      it.id,
      it.moduleId,
      it.name,
      it.category,
      it.kind,
      it.per,
      it.visibility,
      json(it.qty),
      it.phase,
      toDbOrNull(it.noReturn),
      it.note,
      it.sort,
      now,
      now,
    );
}

export function updateModuleItemStmt(
  db: D1Database,
  id: string,
  patch: Partial<Omit<ModuleItem, 'id' | 'moduleId'>>,
  now: string,
): D1PreparedStatement {
  return updateStmt(db, 'module_items', id, patch, MODULE_ITEM_COLUMNS, { updated_at: now });
}

export function setModuleItemDeletedStmt(db: D1Database, id: string, deletedAt: string | null): D1PreparedStatement {
  return db.prepare('UPDATE module_items SET deleted_at = ? WHERE id = ?').bind(deletedAt, id);
}

/** A module row (live or soft-deleted) with its live items. */
export async function findModule(
  db: D1Database,
  id: string,
): Promise<{ module: ModuleWithItems; deletedAt: string | null } | null> {
  const [mods, items] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM modules WHERE id = ?').bind(id),
    db.prepare('SELECT * FROM module_items WHERE module_id = ? AND deleted_at IS NULL ORDER BY sort, created_at').bind(id),
  ]);
  const row = mods.results[0];
  if (!row) return null;
  return {
    module: { ...moduleFromRow(row), items: items.results.map(moduleItemFromRow) },
    deletedAt: row.deleted_at === null ? null : String(row.deleted_at),
  };
}

/** A module item row (live or soft-deleted). */
export async function findModuleItem(
  db: D1Database,
  id: string,
): Promise<{ item: ModuleItem; deletedAt: string | null } | null> {
  const row = await db.prepare('SELECT * FROM module_items WHERE id = ?').bind(id).first<Record<string, unknown>>();
  if (!row) return null;
  return { item: moduleItemFromRow(row), deletedAt: row.deleted_at === null ? null : String(row.deleted_at) };
}

export async function nextModuleSort(db: D1Database): Promise<number> {
  return (await db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM modules').first<{ n: number }>())?.n ?? 0;
}

export async function nextModuleItemSort(db: D1Database, moduleId: string): Promise<number> {
  return (
    (await db
      .prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM module_items WHERE module_id = ?')
      .bind(moduleId)
      .first<{ n: number }>())?.n ?? 0
  );
}
