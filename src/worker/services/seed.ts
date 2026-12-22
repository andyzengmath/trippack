import { newId, runBatch } from '../db/core';
import { insertModuleItemStmt, insertModuleStmt } from '../db/modules';
import { SEED_MODULES } from '../seed/modules';

function seedStatements(db: D1Database, now: string): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [];
  SEED_MODULES.forEach((seed, moduleSort) => {
    const moduleId = newId();
    stmts.push(
      insertModuleStmt(
        db,
        {
          id: moduleId,
          name: seed.name,
          description: '',
          rule: seed.rule,
          defaultPer: seed.defaultPer,
          defaultVisibility: seed.defaultVisibility,
          customCategories: seed.customCategories,
          sort: moduleSort,
        },
        now,
      ),
    );
    seed.items.forEach((item, itemSort) => {
      stmts.push(
        insertModuleItemStmt(
          db,
          {
            id: newId(),
            moduleId,
            name: item.name,
            category: item.category,
            kind: item.kind ?? 'pack',
            per: item.per ?? null,
            visibility: item.visibility ?? null,
            qty: item.qty ?? { type: 'fixed', n: 1 },
            phase: item.phase ?? 'outbound',
            noReturn: item.noReturn ?? null,
            note: item.note ?? '',
            sort: itemSort,
          },
          now,
        ),
      );
    });
  });
  return stmts;
}

/** Seeds only when the modules table has never had a row (soft-deleted ones count), all in one batch. */
export async function seedModulesIfEmpty(db: D1Database, now: string): Promise<boolean> {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM modules').first<{ n: number }>();
  if ((row?.n ?? 0) > 0) return false;
  await runBatch(db, seedStatements(db, now));
  return true;
}
