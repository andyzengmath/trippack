import { type MouseEvent, type PointerEvent, useEffect, useRef } from 'react';

const MOVE_TOLERANCE_PX = 10;

export interface LongPressHandlers {
  onPointerDown(e: PointerEvent<HTMLElement>): void;
  onPointerUp(e: PointerEvent<HTMLElement>): void;
  onPointerLeave(e: PointerEvent<HTMLElement>): void;
  onPointerMove(e: PointerEvent<HTMLElement>): void;
  onContextMenu(e: MouseEvent<HTMLElement>): void;
  onClickCapture(e: MouseEvent<HTMLElement>): void;
}

/**
 * Fires after holding still for `ms`; moving more than 10px or lifting early cancels. A right click
 * (contextmenu) fires at once. The click that follows a long press is swallowed so it doesn't also toggle.
 */
export function useLongPress(onLongPress: () => void, ms = 500): LongPressHandlers {
  const callback = useRef(onLongPress);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  useEffect(() => {
    callback.current = onLongPress;
  });

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  useEffect(() => cancel, []);

  return {
    onPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      cancel();
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        timer.current = null;
        fired.current = true;
        callback.current();
      }, ms);
    },
    onPointerMove(e) {
      if (!start.current) return;
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_TOLERANCE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onContextMenu(e) {
      e.preventDefault();
      const already = fired.current;
      cancel();
      if (!already) {
        fired.current = true;
        callback.current();
      }
    },
    onClickCapture(e) {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/** One long-press recogniser shared by many rows; each row's handlers remember which target was pressed. */
export function usePressFor<T>(onLongPress: (target: T) => void, ms = 500): (target: T) => LongPressHandlers {
  const target = useRef<{ value: T } | null>(null);
  const handlers = useLongPress(() => {
    if (target.current) onLongPress(target.current.value);
  }, ms);
  return (value: T) => ({
    ...handlers,
    onPointerDown(e) {
      target.current = { value };
      handlers.onPointerDown(e);
    },
    onContextMenu(e) {
      target.current = { value };
      handlers.onContextMenu(e);
    },
  });
}
