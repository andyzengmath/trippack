import type { ThemeId } from '../../shared/types';

export type Mode = 'light' | 'dark';
export type TokenName =
  | 'bg'
  | 'surface'
  | 'ink'
  | 'ink-2'
  | 'ink-3'
  | 'line'
  | 'chip'
  | 'ring'
  | 'accent'
  | 'accent-ink'
  | 'accent-soft'
  | 'warn'
  | 'warn-soft'
  | 'btn-glass'
  | 'sky'
  | 'm1'
  | 'm2'
  | 'snow'
  | 'gold';
type Tokens = Partial<Record<TokenName, string>>;

export const FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';

// Values come from the approved mockup; the one change is light ink-3 (#64748B → #56657A) for 4.5:1 contrast.
export const BASE: Record<Mode, Tokens> = {
  light: {
    surface: '#FFFFFF',
    ink: '#0F172A',
    'ink-2': '#475569',
    'ink-3': '#56657A',
    line: '#E6EAF0',
    chip: '#EEF2F6',
    ring: '#7C8BA1',
    warn: '#C2410C',
    'warn-soft': '#FFEDD5',
    'btn-glass': 'rgba(255,255,255,.72)',
  },
  dark: {
    surface: '#121A26',
    ink: '#F1F5F9',
    'ink-2': '#CBD5E1',
    'ink-3': '#94A3B8',
    line: '#223042',
    chip: '#1C2737',
    ring: '#7D8CA3',
    warn: '#FDBA74',
    'warn-soft': 'rgba(251,146,60,.16)',
    'btn-glass': 'rgba(18,26,38,.7)',
  },
};

export const THEMES: Record<ThemeId, Record<Mode, Tokens>> = {
  ski: {
    light: {
      bg: '#F2F7FB',
      accent: '#0369A1',
      'accent-ink': '#FFFFFF',
      'accent-soft': '#E0F2FE',
      m1: '#BBDCF3',
      m2: '#8FC4E9',
      snow: '#FFFFFF',
      sky: '#CFE6F7',
    },
    dark: {
      bg: '#0A121C',
      accent: '#38BDF8',
      'accent-ink': '#06121C',
      'accent-soft': 'rgba(56,189,248,.16)',
      m1: '#16324A',
      m2: '#1D4566',
      snow: '#CFE3F3',
      sky: '#0E2233',
    },
  },
  home: {
    light: {
      bg: '#FBF6F0',
      accent: '#B91C1C',
      'accent-ink': '#FFFFFF',
      'accent-soft': '#FDE8E8',
      gold: '#B45309',
      sky: '#F6DDCF',
    },
    dark: {
      bg: '#140D0B',
      accent: '#F87171',
      'accent-ink': '#1A0A0A',
      'accent-soft': 'rgba(248,113,113,.16)',
      gold: '#FBBF24',
      sky: '#2A1510',
    },
  },
  default: {
    light: { bg: '#F4F6F6', accent: '#0F766E', 'accent-ink': '#FFFFFF', 'accent-soft': '#D5F5EF', sky: '#DDF1EC' },
    dark: {
      bg: '#0A1413',
      accent: '#2DD4BF',
      'accent-ink': '#04201C',
      'accent-soft': 'rgba(45,212,191,.16)',
      sky: '#0E2421',
    },
  },
};

const THEME_IDS = Object.keys(THEMES) as ThemeId[];
const DECORATIVE: TokenName[] = ['m1', 'm2', 'snow', 'gold'];

/** A theme's own tokens; decorative tokens it doesn't define (ski ridge, home gold) fall back to its accent. */
function themeTokens(theme: ThemeId, mode: Mode): Tokens {
  const own = THEMES[theme][mode];
  const fallback = Object.fromEntries(DECORATIVE.map((t) => [t, own.accent]));
  return { ...fallback, ...own };
}

const block = (selector: string, tokens: Tokens, extra = '') =>
  `${selector}{${extra}${Object.entries(tokens)
    .map(([k, v]) => `--${k}:${v};`)
    .join('')}}`;

/** Base tokens and the default theme on :root, one block per theme, dark values inside prefers-color-scheme. */
export function themeCss(): string {
  const forMode = (mode: Mode) =>
    [
      block(':root', { ...BASE[mode], ...themeTokens('default', mode) }, mode === 'light' ? `--font:${FONT};` : ''),
      ...THEME_IDS.map((id) => block(`[data-theme="${id}"]`, themeTokens(id, mode))),
    ].join('\n');
  return `${forMode('light')}\n@media (prefers-color-scheme: dark){\n${forMode('dark')}\n}`;
}

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/i.exec(value);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
  throw new Error(`不认识的颜色：${value}`);
}

const toHex = ([r, g, b]: Rgba) =>
  `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

function over(color: string, background: string): string {
  const [r, g, b, a] = parseColor(color);
  const [br, bg, bb] = parseColor(background);
  return toHex([r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1]);
}

/** Every token for one theme and mode as an opaque #RRGGBB (translucent ones laid over surface). */
export function resolvedTokens(theme: ThemeId, mode: Mode): Record<TokenName, string> {
  const merged = { ...BASE[mode], ...themeTokens(theme, mode) } as Record<TokenName, string>;
  const surface = merged.surface;
  return Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, over(v, surface)])) as Record<TokenName, string>;
}

function luminance(hex: string): number {
  const [r, g, b, a] = parseColor(hex);
  if (a !== 1) throw new Error(`对比度只能算不透明的颜色：${hex}`);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2 contrast ratio between two opaque colours, 1–21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
