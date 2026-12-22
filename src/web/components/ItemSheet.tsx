import { useEffect, useId, useRef, useState } from 'react';
import type { TripDetail } from '../../shared/api';
import { DEFAULT_CATEGORIES, defaultNoReturn, orderCategories } from '../../shared/categories';
import { type CatalogEntry, buildCatalog, tripItemBody } from '../../shared/quickAdd';
import type { TripItemPatch } from '../../shared/schemas';
import type { Phase, TripItem } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import { focusFirstInvalid } from '../lib/focus';
import { removeItem, upsertItem, useItemActions } from '../lib/itemActions';
import ItemFields, { type ItemDraft } from './ItemFields';
import QuickAdd, { type QuickAddResult, type QuickRemoveResult } from './QuickAdd';
import Sheet from './Sheet';
import Toggle from './Toggle';

const LAST_CATEGORY_KEY = 'trippack:last-category';

function draftFromItem(item: TripItem): ItemDraft {
  return {
    name: item.name,
    category: item.category,
    kind: item.kind,
    per: item.per,
    visibility: item.visibility,
    qty: item.qty,
    phase: item.phase,
    noReturn: item.noReturn === defaultNoReturn(item.category) ? null : item.noReturn,
    note: item.note,
  };
}

function newDraft(phase: Phase): ItemDraft {
  return {
    name: '',
    category: sessionStorage.getItem(LAST_CATEGORY_KEY) ?? '其他',
    kind: 'pack',
    per: 'each',
    visibility: 'private',
    qty: { type: 'fixed', n: 1 },
    phase,
    noReturn: null,
    note: '',
  };
}

type Flags = { toBuy: boolean; undecided: boolean; skip: boolean };

/** Only the fields that actually changed, so e.g. flipping "这次不带" alone sends { skip: true }. */
function changes(item: TripItem, draft: ItemDraft, assigneeId: string | null, flags: Flags): TripItemPatch {
  const next = {
    name: draft.name.trim(),
    category: draft.category,
    kind: draft.kind,
    per: draft.per ?? item.per,
    visibility: draft.visibility ?? item.visibility,
    qty: draft.qty,
    phase: draft.phase,
    noReturn: draft.noReturn ?? defaultNoReturn(draft.category),
    note: draft.note.trim(),
    assigneeId: (draft.per ?? item.per) === 'group' ? assigneeId : null,
    ...flags,
  };
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    if (JSON.stringify(value) !== JSON.stringify(item[key as keyof TripItem])) patch[key] = value;
  }
  return patch as TripItemPatch;
}

/**
 * Edit an item (long press / right click / edit mode) or add new ones (the dock's 添加): adding starts in quick
 * add, and 更多设置 switches to the full form for a single item.
 */
export default function ItemSheet({
  mode,
  item,
  detail,
  defaultPhase,
  onClose,
  setDetail,
}: {
  mode: 'edit' | 'add';
  item?: TripItem;
  detail: TripDetail;
  defaultPhase: Phase;
  onClose(): void;
  setDetail(f: (d: TripDetail) => TripDetail): void;
}) {
  const actions = useItemActions(setDetail);
  const api = useApi();
  const id = useId();
  const editing = mode === 'edit' && item ? item : null;
  const [full, setFull] = useState(mode === 'edit');
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  const [draft, setDraft] = useState<ItemDraft>(() => (editing ? draftFromItem(editing) : newDraft(defaultPhase)));
  const [assigneeId, setAssigneeId] = useState<string | null>(editing?.assigneeId ?? null);
  const [flags, setFlags] = useState<Flags>({
    toBuy: editing?.toBuy ?? false,
    undecided: editing?.undecided ?? false,
    skip: editing?.skip ?? false,
  });
  const [nameError, setNameError] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== 'add') return;
    let live = true;
    api.listModules().then(
      (modules) => live && setCatalog(buildCatalog(modules)),
      () => {}, // no suggestions; adding still works
    );
    return () => {
      live = false;
    };
  }, [api, mode]);

  const categories = orderCategories([...DEFAULT_CATEGORIES, ...detail.items.map((i) => i.category)]);
  const canPromote = editing && editing.sourceModuleId === null && editing.sourceItemId === null;

  function validName(): string | null {
    const name = draft.name.trim();
    if (!name) {
      setNameError('名称不能为空');
      focusFirstInvalid();
    }
    return name || null;
  }

  async function save() {
    const name = validName();
    if (!name) return;
    if (editing) {
      const patch = changes(editing, draft, assigneeId, flags);
      onClose();
      if (Object.keys(patch).length === 0) return;
      const toast = patch.skip === true ? { message: `这次不带「${name}」`, undo: { skip: false } } : undefined;
      await actions.patch(editing, patch, toast);
      return;
    }
    setBusy(true);
    const created = await actions.add(detail.trip.id, {
      name,
      category: draft.category,
      kind: draft.kind,
      per: draft.per ?? 'each',
      visibility: draft.visibility ?? 'private',
      qty: draft.qty,
      phase: draft.phase,
      note: draft.note.trim(),
      toBuy: flags.toBuy,
      undecided: flags.undecided,
      ...(draft.noReturn === null ? {} : { noReturn: draft.noReturn }),
    });
    setBusy(false);
    if (created) {
      sessionStorage.setItem(LAST_CATEGORY_KEY, draft.category);
      onClose();
    }
  }

  async function quickAdd(name: string, match: CatalogEntry | undefined, category: string): Promise<QuickAddResult> {
    try {
      const created = await api.addItem(detail.trip.id, tripItemBody(name, match, category, defaultPhase));
      setDetail((d) => upsertItem(d, created));
      return { id: created.id };
    } catch (err) {
      return { error: err instanceof ApiError ? err.message : '没加上，再试一次' };
    }
  }

  /** Errors go back to the sheet: a toast would be hidden under it. */
  async function quickRemove(itemId: string): Promise<QuickRemoveResult> {
    try {
      await api.deleteItem(itemId);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) return { error: '撤销没成功，再试一次' };
    }
    setDetail((d) => removeItem(d, itemId));
    return { ok: true };
  }

  function setQuickCategory(category: string) {
    setDraft((d) => ({ ...d, category }));
    sessionStorage.setItem(LAST_CATEGORY_KEY, category);
  }

  async function promote() {
    if (!editing || !moduleId) return;
    const name = detail.modules.find((m) => m.id === moduleId)?.name ?? '';
    onClose();
    await actions.promote(editing, moduleId, name);
  }

  const footer = !full ? (
    <button
      type="button"
      className="btn btn-primary flex-1"
      onClick={async () => {
        if ((await flushRef.current?.()) ?? true) onClose();
      }}
    >
      完成
    </button>
  ) : editing ? (
    <>
      <button
        type="button"
        className="btn btn-quiet btn-danger"
        onClick={() => {
          onClose();
          void actions.remove(editing);
        }}
      >
        删除
      </button>
      <button type="button" className="btn btn-primary flex-1" onClick={() => void save()}>
        保存
      </button>
    </>
  ) : (
    <button type="button" className="btn btn-primary flex-1" onClick={() => void save()} disabled={busy} aria-busy={busy || undefined}>
      添加
    </button>
  );

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={editing ? `编辑「${editing.name}」` : '添加'}
      theme={detail.theme}
      footer={footer}
    >
      {!full ? (
        <QuickAdd
          catalog={catalog}
          existing={detail.items.filter((i) => i.phase === defaultPhase).map((i) => ({ name: i.name, skipped: i.skip }))}
          categories={categories}
          category={draft.category}
          onCategoryChange={setQuickCategory}
          add={quickAdd}
          remove={quickRemove}
          onMore={(name, category) => {
            setDraft((d) => ({ ...d, name, category }));
            setFull(true);
          }}
          flushRef={flushRef}
        />
      ) : (
        <>
          <ItemFields
            value={draft}
            onChange={(next) => {
              setDraft(next);
              if (nameError && next.name.trim()) setNameError('');
            }}
            categories={categories}
            nameError={nameError}
            autoFocusName={!editing}
          />
          {draft.per === 'group' && editing ? (
            <div className="field-row">
              <label htmlFor={`${id}-who`} className="field-label">
                谁带
              </label>
              <select
                id={`${id}-who`}
                className="field"
                value={assigneeId ?? ''}
                onChange={(e) => setAssigneeId(e.target.value || null)}
              >
                <option value="">没人认领</option>
                {detail.travelers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="field-switches">
            <Toggle checked={flags.toBuy} onCheckedChange={(v) => setFlags({ ...flags, toBuy: v })} label="要买" />
            <Toggle checked={flags.undecided} onCheckedChange={(v) => setFlags({ ...flags, undecided: v })} label="待定" />
            {editing ? <Toggle checked={flags.skip} onCheckedChange={(v) => setFlags({ ...flags, skip: v })} label="这次不带" /> : null}
          </div>
          {canPromote ? (
            <div className="field-row promote">
              <label htmlFor={`${id}-module`} className="field-label">
                记进哪个模块
              </label>
              <div className="promote-row">
                <select id={`${id}-module`} className="field" value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
                  <option value="">选一个模块</option>
                  {detail.modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-quiet" onClick={() => void promote()} disabled={!moduleId}>
                  记进
                </button>
              </div>
              <p className="field-hint">以后同类行程会自动带上它。</p>
            </div>
          ) : null}
        </>
      )}
    </Sheet>
  );
}
