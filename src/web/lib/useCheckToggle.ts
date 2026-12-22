import { useCallback, useRef, useState } from 'react';
import type { TripDetail } from '../../shared/api';
import { ApiError, useApi } from '../api/client';
import { type CheckKey, createCheckSync } from './checkSync';
import { useUndo } from './undo';

export function applyCheck(
  d: TripDetail,
  itemId: string,
  travelerKey: string,
  legId: string,
  checked: boolean,
  checkedBy: string,
): TripDetail {
  const rest = d.checks.filter((c) => !(c.tripItemId === itemId && c.travelerKey === travelerKey && c.legId === legId));
  if (!checked) return { ...d, checks: rest };
  return { ...d, checks: [...rest, { tripItemId: itemId, travelerKey, legId, checkedBy, checkedAt: new Date().toISOString() }] };
}

/**
 * Optimistic checking: the row flips at once and the request goes through a per-key queue.
 * A 404 removes the deleted item; any other failure puts the check back to the last saved state.
 */
export function useCheckToggle(
  setDetail: (f: (d: TripDetail) => TripDetail) => void,
  ownerId: string,
): (row: { itemId: string; travelerKey: string; legId: string }, checked: boolean) => void {
  const api = useApi();
  const { show } = useUndo();
  const saved = useRef(new Map<CheckKey, boolean>());

  const [sync] = useState(() =>
    createCheckSync(
      async (key, checked) => {
        const [itemId, travelerKey, legId] = key.split('|');
        await api.setCheck(itemId, { travelerKey, legId, checked });
        saved.current.set(key, checked);
      },
      (key, err) => {
        const [itemId, travelerKey, legId] = key.split('|');
        if (err instanceof ApiError && err.status === 404) {
          setDetail((d) => ({
            ...d,
            items: d.items.filter((i) => i.id !== itemId),
            checks: d.checks.filter((c) => c.tripItemId !== itemId),
          }));
          show('这项已被删除');
        } else {
          setDetail((d) => applyCheck(d, itemId, travelerKey, legId, saved.current.get(key) ?? false, ownerId));
          show('没保存上，再试一次');
        }
      },
    ),
  );

  return useCallback(
    (row, checked) => {
      const key = `${row.itemId}|${row.travelerKey}|${row.legId}`;
      if (!saved.current.has(key)) saved.current.set(key, !checked);
      setDetail((d) => applyCheck(d, row.itemId, row.travelerKey, row.legId, checked, ownerId));
      sync.set(key, checked);
    },
    [setDetail, ownerId, sync],
  );
}
