import { useMemo, useRef, useState } from 'react';
import { DEFAULT_CATEGORIES, orderCategories } from '../../shared/categories';
import { type CatalogEntry, type ModuleItemFields, buildCatalog, moduleItemBody } from '../../shared/quickAdd';
import type { ModuleItem, ModuleWithItems } from '../../shared/types';
import { focusFirstInvalid } from '../lib/focus';
import ItemFields, { type ItemDraft } from './ItemFields';
import QuickAdd, { type QuickAddResult, type QuickRemoveResult } from './QuickAdd';
import Sheet from './Sheet';

export type { ModuleItemFields };

const draftOf = (i: ModuleItem): ItemDraft => ({
  name: i.name,
  category: i.category,
  kind: i.kind,
  per: i.per,
  visibility: i.visibility,
  qty: i.qty,
  phase: i.phase,
  noReturn: i.noReturn,
  note: i.note,
});

const emptyDraft = (category: string): ItemDraft => ({
  name: '',
  category,
  kind: 'pack',
  per: null,
  visibility: null,
  qty: { type: 'fixed', n: 1 },
  phase: 'outbound',
  noReturn: null,
  note: '',
});

/** Only the fields that changed (null means "follow the default"). */
function changes(item: ModuleItem, next: ModuleItemFields): Partial<ModuleItemFields> {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next)) {
    if (JSON.stringify(value) !== JSON.stringify(item[key as keyof ModuleItem])) patch[key] = value;
  }
  return patch as Partial<ModuleItemFields>;
}

/** Edit a module item, or add new ones with quick add (更多设置 opens the full form); the page does the saving. */
export default function ModuleItemSheet({
  mode,
  item,
  module,
  others = [],
  onClose,
  onSave,
  onAdd,
  onRemove,
  onDelete,
}: {
  mode: 'edit' | 'add';
  item?: ModuleItem;
  module: ModuleWithItems;
  /** All modules (this one is left out of the suggestions). */
  others?: ModuleWithItems[];
  onClose(): void;
  onSave(fields: Partial<ModuleItemFields>, item?: ModuleItem): Promise<boolean>;
  onAdd?(fields: ModuleItemFields): Promise<QuickAddResult>;
  onRemove?(id: string): Promise<QuickRemoveResult>;
  onDelete?(item: ModuleItem): void;
}) {
  const editing = mode === 'edit' && item ? item : null;
  const [full, setFull] = useState(editing !== null || !onAdd);
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  const catalog = useMemo(() => buildCatalog(others, module.id), [others, module.id]);
  const [draft, setDraft] = useState<ItemDraft>(() => (editing ? draftOf(editing) : emptyDraft(module.customCategories[0] ?? '其他')));
  const [nameError, setNameError] = useState('');
  const [busy, setBusy] = useState(false);
  const categories = orderCategories([...DEFAULT_CATEGORIES, ...module.customCategories, ...module.items.map((i) => i.category)]);

  async function save() {
    const name = draft.name.trim();
    if (!name) {
      setNameError('名称不能为空');
      focusFirstInvalid();
      return;
    }
    const fields: ModuleItemFields = { ...draft, name, note: draft.note.trim() };
    const payload = editing ? changes(editing, fields) : fields;
    if (editing && Object.keys(payload).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    const ok = await onSave(payload, editing ?? undefined);
    setBusy(false);
    if (ok) onClose();
  }

  const quickAdd = (name: string, match: CatalogEntry | undefined, category: string) =>
    onAdd ? onAdd(moduleItemBody(name, match, category)) : Promise.resolve<QuickAddResult>({ error: '没加上，再试一次' });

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
      <button type="button" className="btn btn-quiet btn-danger" onClick={() => onDelete?.(editing)}>
        删除
      </button>
      <button type="button" className="btn btn-primary flex-1" disabled={busy} aria-busy={busy || undefined} onClick={() => void save()}>
        保存
      </button>
    </>
  ) : (
    <button type="button" className="btn btn-primary flex-1" disabled={busy} aria-busy={busy || undefined} onClick={() => void save()}>
      添加
    </button>
  );

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()} title={editing ? `编辑「${editing.name}」` : `添加到「${module.name}」`} footer={footer}>
      {!full ? (
        <QuickAdd
          catalog={catalog}
          existing={module.items.map((i) => ({ name: i.name }))}
          categories={categories}
          category={draft.category}
          onCategoryChange={(category) => setDraft((d) => ({ ...d, category }))}
          add={quickAdd}
          remove={(id) => onRemove?.(id) ?? Promise.resolve<QuickRemoveResult>({ error: '撤销没成功，再试一次' })}
          onMore={(name, category) => {
            setDraft((d) => ({ ...d, name, category }));
            setFull(true);
          }}
          flushRef={flushRef}
        />
      ) : (
        <ItemFields
          value={draft}
          onChange={(next) => {
            setDraft(next);
            if (nameError && next.name.trim()) setNameError('');
          }}
          categories={categories}
          nameError={nameError}
          inherit={{ per: module.defaultPer, visibility: module.defaultVisibility }}
          autoFocusName={!editing}
        />
      )}
    </Sheet>
  );
}
