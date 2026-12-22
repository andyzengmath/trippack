import { describe, expect, it } from 'vitest';
import { contrastRatio, resolvedTokens } from '../../src/web/theme/tokens';

const TEXT_PAIRS = [
  ['ink', 'bg'],
  ['ink-2', 'bg'],
  ['ink-3', 'bg'],
  ['ink-3', 'surface'],
  ['ink-3', 'sky'],
  ['ink-2', 'chip'],
  ['accent', 'surface'],
  ['accent', 'bg'],
  ['accent', 'sky'],
  ['accent-ink', 'accent'],
  ['warn', 'warn-soft'],
] as const;

describe('主题色对比度', () => {
  it('公式照 WCAG 2：黑白是 21:1，草图原来的 ink-3 在滑雪天空色上不到 4.5', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#64748B', '#CFE6F7')).toBeLessThan(4.5);
  });

  for (const theme of ['ski', 'home', 'default'] as const)
    for (const mode of ['light', 'dark'] as const)
      it(`${theme} ${mode} 对比度达标`, () => {
        const v = resolvedTokens(theme, mode);
        for (const [fg, bg] of TEXT_PAIRS)
          expect(contrastRatio(v[fg], v[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(v.ring, v.surface)).toBeGreaterThanOrEqual(3);
        if (theme === 'home') expect(contrastRatio(v.gold, v.surface)).toBeGreaterThanOrEqual(3);
      });

  it('半透明色先叠到 surface 上，结果都是 #RRGGBB', () => {
    for (const value of Object.values(resolvedTokens('ski', 'dark'))) expect(value).toMatch(/^#[0-9A-F]{6}$/);
  });
});
