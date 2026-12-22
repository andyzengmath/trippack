import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import RuleEditor from '../../src/web/components/RuleEditor';

describe('规则编辑', () => {
  it('加一个标签条件', () => {
    const onChange = vi.fn();
    render(<RuleEditor value={{ mode: 'any', conditions: [] }} onChange={onChange} />);
    expect(screen.getByText('手动打开')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+ 条件' }));
    fireEvent.change(screen.getByLabelText('条件 1 类型'), { target: { value: 'tag' } });
    fireEvent.change(screen.getByLabelText('条件 1 的值'), { target: { value: '海边' } });
    expect(onChange).toHaveBeenLastCalledWith({ mode: 'any', conditions: [{ fact: 'tag', value: '海边' }] });
    expect(screen.getByText('标签含「海边」')).toBeTruthy();
  });

  it('切换全部满足，删掉一个条件，底部描述跟着变', () => {
    const onChange = vi.fn();
    render(
      <RuleEditor
        value={{ mode: 'any', conditions: [{ fact: 'has_flight' }, { fact: 'min_days', value: 7 }] }}
        onChange={onChange}
      />,
    );
    expect(screen.getByText('有航班 或 天数 ≥ 7')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: '全部满足' }));
    expect(screen.getByText('有航班 且 天数 ≥ 7')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '删掉条件 1' }));
    expect(onChange).toHaveBeenLastCalledWith({ mode: 'all', conditions: [{ fact: 'min_days', value: 7 }] });
    expect(screen.getByText('天数 ≥ 7')).toBeTruthy();
  });

  it('国家条件用国家选择', () => {
    const onChange = vi.fn();
    render(<RuleEditor value={{ mode: 'any', conditions: [{ fact: 'country', value: 'JP' }] }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('条件 1 的值'), { target: { value: 'CN' } });
    expect(onChange).toHaveBeenLastCalledWith({ mode: 'any', conditions: [{ fact: 'country', value: 'CN' }] });
    expect(screen.getByText('国家是中国')).toBeTruthy();
  });
});
