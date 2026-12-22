import { normalizeName } from './categories';
import type { TripFacts } from './rules';
import type { ThemeId } from './types';

export const THEME_LABEL: Record<ThemeId, string> = { ski: '滑雪', home: '回国', default: '旅行' };

const SKI_TAG = normalizeName('滑雪');

/** Priority: ski > home (China) > default; a manual choice always wins. */
export function pickTheme(facts: Pick<TripFacts, 'tags' | 'countries'>, override: ThemeId | null): ThemeId {
  if (override) return override;
  if (facts.tags.some((t) => normalizeName(t) === SKI_TAG)) return 'ski';
  if (facts.countries.some((c) => c.toUpperCase() === 'CN')) return 'home';
  return 'default';
}
