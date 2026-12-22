export const DEFAULT_CATEGORIES: readonly string[] = [
  '证件和卡',
  '路上用',
  '电子',
  '衣物',
  '洗漱',
  '药和护肤',
  '滑雪',
  '运动娱乐',
  '食材',
  '厨房和生活',
  '工作',
  '其他',
];

const OTHER = '其他';
const NO_RETURN_CATEGORIES = new Set(['食材', '带给家里']);

/** Default categories in fixed order; custom ones in first-seen order, just before "其他". */
export function orderCategories(present: Iterable<string>): string[] {
  const seen = new Set<string>();
  const custom: string[] = [];
  for (const category of present) {
    if (seen.has(category)) continue;
    seen.add(category);
    if (!DEFAULT_CATEGORIES.includes(category)) custom.push(category);
  }
  const defaults = DEFAULT_CATEGORIES.filter((c) => c !== OTHER && seen.has(c));
  return [...defaults, ...custom, ...(seen.has(OTHER) ? [OTHER] : [])];
}

export function defaultNoReturn(category: string): boolean {
  return NO_RETURN_CATEGORIES.has(category);
}

export function normalizeName(name: string): string {
  return name.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();
}
