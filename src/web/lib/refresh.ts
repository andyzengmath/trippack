import { useEffect, useRef } from 'react';

const REFRESH_EVENT = 'tp:refresh';

/** Tells every mounted page to reload its data (the assistant changed something on the server). */
export function publishRefresh(): void {
  window.dispatchEvent(new Event(REFRESH_EVENT));
}

export function useRefreshListener(cb: () => void): void {
  const latest = useRef(cb);
  useEffect(() => {
    latest.current = cb;
  });
  useEffect(() => {
    const listener = () => latest.current();
    window.addEventListener(REFRESH_EVENT, listener);
    return () => window.removeEventListener(REFRESH_EVENT, listener);
  }, []);
}
