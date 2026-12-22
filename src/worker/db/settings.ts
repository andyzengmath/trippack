import type { Settings } from '../../shared/types';
import { json, parseJson } from './core';

export const DEFAULT_SETTINGS: Settings = { longFlightHours: 5, homeCountry: 'US' };

export async function loadSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  return settingsFromRows(results);
}

/** Stored values over the defaults; unknown keys are ignored. */
export function settingsFromRows(results: Record<string, unknown>[]): Settings {
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of results) {
    if (row.key === 'longFlightHours') settings.longFlightHours = parseJson(row.value, settings.longFlightHours);
    else if (row.key === 'homeCountry') settings.homeCountry = parseJson(row.value, settings.homeCountry);
  }
  return settings;
}

export function putSettingsStmts(db: D1Database, patch: Partial<Settings>): D1PreparedStatement[] {
  return Object.entries(patch)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) =>
      db
        .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .bind(key, json(value)),
    );
}
