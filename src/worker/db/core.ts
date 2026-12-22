export const newId = (): string => crypto.randomUUID();

/** One D1 batch counts as a single query against the per-request limit; an empty list sends nothing. */
export async function runBatch(db: D1Database, stmts: D1PreparedStatement[]): Promise<D1Result[]> {
  if (stmts.length === 0) return [];
  return db.batch(stmts);
}

export const toDb = (b: boolean): 0 | 1 => (b ? 1 : 0);
export const toDbOrNull = (b: boolean | null): 0 | 1 | null => (b === null ? null : toDb(b));
export const fromDb = (v: unknown): boolean => v === 1 || v === true || v === '1';
export const fromDbOrNull = (v: unknown): boolean | null => (v === null || v === undefined ? null : fromDb(v));
export const json = (v: unknown): string => JSON.stringify(v);

export function parseJson<T>(s: unknown, fallback: T): T {
  if (typeof s !== 'string' || s === '') return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

/** For each domain field: the column it maps to, and how to encode the value for D1. */
export type ColumnMap<T> = { [K in keyof T]?: readonly [column: string, encode?: (v: T[K]) => unknown] };

/** UPDATE … SET only the fields present in `patch` (undefined skipped), plus any `extra` columns. */
export function updateStmt<T>(
  db: D1Database,
  table: string,
  id: string,
  patch: Partial<T>,
  columns: ColumnMap<T>,
  extra: Record<string, unknown> = {},
): D1PreparedStatement {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const key of Object.keys(patch) as (keyof T)[]) {
    const spec = columns[key];
    const value = patch[key];
    if (!spec || value === undefined) continue;
    const [column, encode] = spec;
    sets.push(`${column} = ?`);
    values.push(encode ? encode(value as T[keyof T]) : value);
  }
  for (const [column, value] of Object.entries(extra)) {
    sets.push(`${column} = ?`);
    values.push(value);
  }
  if (sets.length === 0) return db.prepare('SELECT 1');
  return db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`).bind(...values, id);
}
