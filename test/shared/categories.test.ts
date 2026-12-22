import { describe, expect, it } from 'vitest';
import { defaultNoReturn, normalizeName, orderCategories } from '../../src/shared/categories';

describe('categories', () => {
  it('自定义类别排在"其他"前面', () => {
    expect(orderCategories(['其他', '带给家里', '电子', '证件和卡', '带去修'])).toEqual([
      '证件和卡',
      '电子',
      '带给家里',
      '带去修',
      '其他',
    ]);
  });

  it('名称归一', () => {
    expect(normalizeName(' ＵＳＢ－Ｃ 线 ')).toBe('usb-c线');
  });

  it('不带回的默认值', () => {
    expect([defaultNoReturn('食材'), defaultNoReturn('带给家里'), defaultNoReturn('电子')]).toEqual([
      true,
      true,
      false,
    ]);
  });
});
