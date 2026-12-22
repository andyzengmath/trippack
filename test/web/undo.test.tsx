import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UndoProvider, useUndo } from '../../src/web/lib/undo';

function Trigger({ message, undo }: { message: string; undo?: () => void }) {
  const { show } = useUndo();
  return (
    <button type="button" onClick={() => show(message, undo)}>
      {`触发${message}`}
    </button>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('撤销提示', () => {
  it('显示 5 秒后消失；同时只显示最新的一条', () => {
    render(
      <UndoProvider>
        <Trigger message="第一条" />
        <Trigger message="第二条" />
      </UndoProvider>,
    );
    fireEvent.click(screen.getByText('触发第一条'));
    fireEvent.click(screen.getByText('触发第二条'));
    expect(screen.queryByText('第一条')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('第二条');
    act(() => vi.advanceTimersByTime(4900));
    expect(screen.queryByText('第二条')).not.toBeNull();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByText('第二条')).toBeNull();
  });

  it('有 undo 才显示撤销按钮；点了调用 undo 并关掉', () => {
    const undo = vi.fn();
    render(
      <UndoProvider>
        <Trigger message="已删除" undo={undo} />
        <Trigger message="只是提示" />
      </UndoProvider>,
    );
    fireEvent.click(screen.getByText('触发只是提示'));
    expect(screen.queryByRole('button', { name: '撤销' })).toBeNull();
    fireEvent.click(screen.getByText('触发已删除'));
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('已删除')).toBeNull();
  });
});
