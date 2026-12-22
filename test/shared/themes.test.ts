import { expect, it } from 'vitest';
import { pickTheme } from '../../src/shared/themes';

it('滑雪 > 回国 > 默认，手动指定优先', () => {
  expect(pickTheme({ tags: ['滑雪'], countries: ['CN'] }, null)).toBe('ski');
  expect(pickTheme({ tags: [], countries: ['CN'] }, null)).toBe('home');
  expect(pickTheme({ tags: [], countries: ['US'] }, null)).toBe('default');
  expect(pickTheme({ tags: ['滑雪'], countries: [] }, 'home')).toBe('home');
});
