import { act, renderHook } from '@testing-library/react';
import type { MouseEvent, PointerEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLongPress } from '../../src/web/lib/useLongPress';

const down = (x: number, y: number) => ({ clientX: x, clientY: y, button: 0 }) as unknown as PointerEvent<HTMLElement>;
const move = (x: number, y: number) => ({ clientX: x, clientY: y }) as unknown as PointerEvent<HTMLElement>;
const up = () => ({}) as unknown as PointerEvent<HTMLElement>;
const mouse = () => {
  const e = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
  return e as unknown as MouseEvent<HTMLElement> & typeof e;
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('长按', () => {
  it('按住 500ms 才触发；提前松手或手指移动都不触发', () => {
    const cb = vi.fn();
    const { result } = renderHook(() => useLongPress(cb));
    act(() => {
      result.current.onPointerDown(down(0, 0));
      vi.advanceTimersByTime(300);
      result.current.onPointerUp(up());
    });
    act(() => {
      result.current.onPointerDown(down(0, 0));
      result.current.onPointerMove(move(0, 15));
      vi.advanceTimersByTime(600);
    });
    expect(cb).not.toHaveBeenCalled();
    act(() => {
      result.current.onPointerDown(down(0, 0));
      vi.advanceTimersByTime(500);
    });
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('长按触发后吞掉紧跟着的那次 click；下一次按下后的 click 照常', () => {
    const cb = vi.fn();
    const { result } = renderHook(() => useLongPress(cb));
    act(() => {
      result.current.onPointerDown(down(0, 0));
      vi.advanceTimersByTime(500);
      result.current.onPointerUp(up());
    });
    const swallowed = mouse();
    result.current.onClickCapture(swallowed);
    expect(swallowed.preventDefault).toHaveBeenCalled();
    expect(swallowed.stopPropagation).toHaveBeenCalled();
    act(() => {
      result.current.onPointerDown(down(0, 0));
      result.current.onPointerUp(up());
    });
    const normal = mouse();
    result.current.onClickCapture(normal);
    expect(normal.stopPropagation).not.toHaveBeenCalled();
  });

  it('右键（contextmenu）直接触发，不弹系统菜单；和长按一起来也只触发一次', () => {
    const cb = vi.fn();
    const { result } = renderHook(() => useLongPress(cb));
    const e = mouse();
    act(() => result.current.onContextMenu(e));
    expect(e.preventDefault).toHaveBeenCalled();
    expect(cb).toHaveBeenCalledTimes(1);
    act(() => {
      result.current.onPointerDown(down(0, 0));
      vi.advanceTimersByTime(500);
      result.current.onContextMenu(mouse());
    });
    expect(cb).toHaveBeenCalledTimes(2);
  });
});
