import { Hono } from 'hono';
import { ExportDoc, SettingsPatch } from '../../shared/schemas';
import { runBatch } from '../db/core';
import { loadSettings, putSettingsStmts } from '../db/settings';
import type { AppDeps, AppEnv } from '../deps';
import { badRequest, parseBody } from '../http';
import { exportAll, importAll } from '../services/backup';

export function settingsRoutes(deps: AppDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const now = () => deps.now().toISOString();

  r.get('/settings', async (c) => c.json(await loadSettings(c.env.DB)));

  // Settings only change future regenerations; trips pick them up via "重新套用模块".
  r.patch('/settings', async (c) => {
    const body = await parseBody(c, SettingsPatch);
    await runBatch(c.env.DB, putSettingsStmts(c.env.DB, body));
    return c.json(await loadSettings(c.env.DB));
  });

  r.get('/export', async (c) => {
    const stamp = now();
    const doc = await exportAll(c.env.DB, stamp);
    return c.json(doc, 200, {
      'Content-Disposition': `attachment; filename="trippack-backup-${stamp.slice(0, 10)}.json"`,
    });
  });

  r.post('/import', async (c) => {
    let raw: unknown;
    try {
      raw = JSON.parse(await c.req.text());
    } catch {
      throw badRequest('不是有效的备份文件');
    }
    const parsed = ExportDoc.safeParse(raw);
    if (!parsed.success) throw badRequest('不是有效的备份文件', parsed.error.issues.slice(0, 5));
    return c.json(await importAll(c.env.DB, parsed.data, now()));
  });

  return r;
}
