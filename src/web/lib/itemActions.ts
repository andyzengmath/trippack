import type { z } from 'zod';
import type { TripDetail } from '../../shared/api';
import type { TripItemInput, TripItemPatch } from '../../shared/schemas';
import type { TripItem } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import { useUndo } from './undo';

type SetDetail = (f: (d: TripDetail) => TripDetail) => void;

export const replaceItem = (d: TripDetail, item: TripItem): TripDetail => ({
  ...d,
  items: d.items.map((i) => (i.id === item.id ? item : i)),
});
export const removeItem = (d: TripDetail, id: string): TripDetail => ({ ...d, items: d.items.filter((i) => i.id !== id) });
export const upsertItem = (d: TripDetail, item: TripItem): TripDetail =>
  d.items.some((i) => i.id === item.id) ? replaceItem(d, item) : { ...d, items: [...d.items, item] };

/** Item changes with optimistic updates and the undo toasts the plan specifies. */
export function useItemActions(setDetail: SetDetail) {
  const api = useApi();
  const { show } = useUndo();

  function failed(err: unknown, original: TripItem, message: string) {
    if (err instanceof ApiError && err.status === 404) {
      setDetail((d) => removeItem(d, original.id));
      show('这项已被删除');
    } else {
      setDetail((d) => upsertItem(d, original));
      show(message);
    }
  }

  return {
    /** Applies `body` at once; `toast` adds an undo that sends `toast.undo`. */
    async patch(item: TripItem, body: TripItemPatch, toast?: { message: string; undo: TripItemPatch }) {
      setDetail((d) => replaceItem(d, { ...item, ...body }));
      let saved: TripItem;
      try {
        saved = await api.patchItem(item.id, body);
      } catch (err) {
        failed(err, item, '没保存上，再试一次');
        return;
      }
      setDetail((d) => replaceItem(d, saved));
      if (!toast) return;
      show(toast.message, async () => {
        setDetail((d) => replaceItem(d, { ...saved, ...toast.undo }));
        try {
          const back = await api.patchItem(item.id, toast.undo);
          setDetail((d) => replaceItem(d, back));
        } catch (err) {
          setDetail((d) => replaceItem(d, saved));
          throw err;
        }
      });
    },

    async remove(item: TripItem) {
      setDetail((d) => removeItem(d, item.id));
      try {
        await api.deleteItem(item.id);
      } catch (err) {
        failed(err, item, '删除没成功，再试一次');
        return;
      }
      show(`已删除「${item.name}」`, async () => {
        const restored = await api.restoreItem(item.id);
        setDetail((d) => upsertItem(d, restored));
      });
    },

    async add(tripId: string, body: z.input<typeof TripItemInput>): Promise<TripItem | null> {
      try {
        const created = await api.addItem(tripId, body);
        setDetail((d) => upsertItem(d, created));
        return created;
      } catch (err) {
        show(err instanceof ApiError ? err.message : '没加上，再试一次');
        return null;
      }
    },

    async promote(item: TripItem, moduleId: string, moduleName: string) {
      try {
        const res = await api.promote(item.id, { moduleId });
        setDetail((d) => replaceItem(d, res.item));
        show(`已记进「${moduleName}」，以后同类行程会自动带上`);
      } catch (err) {
        show(err instanceof ApiError ? err.message : '没记进去，再试一次');
      }
    },
  };
}
