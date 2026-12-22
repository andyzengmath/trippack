import { useCallback, useEffect, useRef, useState } from 'react';
import type { TripDetail } from '../../shared/api';
import { ApiError, useApi } from '../api/client';
import { useRefreshListener } from './refresh';

const TRIP_EVENT = 'tp:trip';

/** Hands a fresh TripDetail to any mounted page showing that trip (e.g. after an undo on another page). */
export function publishTrip(detail: TripDetail): void {
  window.dispatchEvent(new CustomEvent<TripDetail>(TRIP_EVENT, { detail }));
}

/** Loads a trip and reloads it whenever the page comes back to the foreground or the assistant changed data. */
export function useTrip(id: string): {
  detail: TripDetail | null;
  error: ApiError | null;
  setDetail(f: (d: TripDetail) => TripDetail): void;
  refresh(): Promise<void>;
} {
  const api = useApi();
  const [detail, setDetailState] = useState<TripDetail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const d = await api.getTrip(id);
      if (request !== latest.current) return;
      setDetailState(d);
      setError(null);
    } catch (err) {
      if (request !== latest.current) return;
      setError(err instanceof ApiError ? err : new ApiError(0, '出错了', 'error'));
    }
  }, [api, id]);

  useEffect(() => {
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  useRefreshListener(() => void refresh());

  useEffect(() => {
    const onPublish = (e: Event) => {
      const next = (e as CustomEvent<TripDetail>).detail;
      if (next.trip.id !== id) return;
      latest.current++;
      setDetailState(next);
      setError(null);
    };
    window.addEventListener(TRIP_EVENT, onPublish);
    return () => window.removeEventListener(TRIP_EVENT, onPublish);
  }, [id]);

  const setDetail = useCallback((f: (d: TripDetail) => TripDetail) => setDetailState((d) => (d ? f(d) : d)), []);

  // A different trip id shows the loading state instead of the previous trip.
  return { detail: detail?.trip.id === id ? detail : null, error, setDetail, refresh };
}
