import type { ClipboardEvent, KeyboardEvent, RefObject } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { normalizeName } from '../../shared/categories';
import { type CatalogEntry, MAX_NAME, findExact, splitNames, suggest } from '../../shared/quickAdd';

export type QuickAddResult = { id: string } | { error: string };
export type QuickRemoveResult = { ok: true } | { error: string };

/** Something already on the list: its spelling there, and whether it's marked 这次不带. */
export interface ExistingItem {
  name: string;
  skipped?: boolean;
}

/** One line of 刚加的; `id: null` means the name was already there and nothing was added. */
interface Recent {
  key: number;
  name: string;
  id: string | null;
  category?: string;
  skipped?: boolean;
}

const SEPARATOR_EDGE_END = /[\s、，,；;]+$/u;
const SEPARATOR_EDGE_START = /^[\s、，,；;]+/u;
const existsText = (r: Pick<Recent, 'name' | 'skipped'>) => `「${r.name}」已经有了${r.skipped ? '，标着这次不带' : ''}`;

let nextKey = 1;

/**
 * Type a name and press Return to add it; the box clears at once, so the next one can be typed while the first is
 * saving (adds run one after another). Knows nothing about trips or modules: the sheet supplies the catalog, the
 * names already present and the add / remove calls.
 */
export default function QuickAdd({
  catalog,
  existing,
  categories,
  category,
  onCategoryChange,
  add,
  remove,
  onMore,
  flushRef,
}: {
  catalog: CatalogEntry[];
  /** What's already on this list (this trip's leg / this module). */
  existing: ExistingItem[];
  categories: string[];
  category: string;
  onCategoryChange(category: string): void;
  /** `name` is the catalog spelling when matched; `category` is the match's or the chip's. */
  add(name: string, match: CatalogEntry | undefined, category: string): Promise<QuickAddResult>;
  remove(id: string): Promise<QuickRemoveResult>;
  onMore(name: string, category: string): void;
  /** Set to a function that adds what's in the box after any adds still running; true when the box ended empty. */
  flushRef: RefObject<(() => Promise<boolean>) | null>;
}) {
  const id = useId();
  const [text, setTextState] = useState('');
  const [error, setError] = useState('');
  const [recent, setRecent] = useState<Recent[]>([]);
  const [pending, setPending] = useState(0);
  /** Read out by screen readers after each batch (visually hidden). */
  const [announce, setAnnounce] = useState('');
  const boxRef = useRef<HTMLInputElement>(null);
  /** The box's text, readable from adds that finish after later renders. */
  const textRef = useRef('');
  /** Adds run one after another on this chain. */
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  /** Names added since the sheet opened, so a queued batch sees them before the list re-renders. */
  const added = useRef(new Set<string>());
  const existingRef = useRef(existing);
  useEffect(() => {
    existingRef.current = existing;
  });

  function setText(next: string | ((current: string) => string)) {
    textRef.current = typeof next === 'function' ? next(textRef.current) : next;
    setTextState(textRef.current);
  }

  const pushRecent = (entry: Omit<Recent, 'key'>) =>
    setRecent((list) => [{ ...entry, key: nextKey++ }, ...list.filter((r) => r.id !== null || r.name !== entry.name)]);

  function enqueue(job: () => Promise<boolean>): Promise<boolean> {
    setPending((n) => n + 1);
    const run = chain.current
      .then(job)
      .catch(() => false)
      .finally(() => setPending((n) => n - 1));
    chain.current = run;
    return run;
  }

  /**
   * Adds each name in turn; stops at the first failure. Names not added go back in front of whatever has been
   * typed since, so nothing typed is lost.
   */
  async function addNames(names: string[], picked?: CatalogEntry): Promise<boolean> {
    const onList = new Map(existingRef.current.map((e) => [normalizeName(e.name), e]));
    const taken = new Set([...onList.keys(), ...added.current]);
    const leftOver: string[] = [];
    const problems: string[] = [];
    const addedNow: string[] = [];
    const already: string[] = [];
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      if (name.length > MAX_NAME) {
        leftOver.push(name);
        problems.push(`「${name.slice(0, 10)}…」太长了，最多 ${MAX_NAME} 个字`);
        continue;
      }
      const match = picked ?? findExact(catalog, name);
      const finalName = match?.name ?? name;
      if (taken.has(normalizeName(name))) {
        const there = onList.get(normalizeName(name));
        const entry = { name: there?.name ?? finalName, id: null, skipped: there?.skipped };
        pushRecent(entry);
        already.push(existsText(entry));
        continue;
      }
      const itemCategory = match?.category ?? category;
      const res = await add(finalName, match, itemCategory);
      if ('error' in res) {
        leftOver.push(...names.slice(i));
        problems.push(res.error);
        break;
      }
      taken.add(normalizeName(finalName));
      added.current.add(normalizeName(finalName));
      pushRecent({ name: finalName, id: res.id, category: itemCategory });
      addedNow.push(`「${finalName}」`);
    }
    const said = [addedNow.length > 0 ? `已添加${addedNow.join('')}` : '', ...already].filter(Boolean).join('；');
    if (said) setAnnounce(said);
    if (leftOver.length > 0) setText((current) => [leftOver.join('、'), current.trim()].filter(Boolean).join('、'));
    if (problems.length > 0) setError(problems.join(' '));
    boxRef.current?.focus();
    return leftOver.length === 0;
  }

  function submit(input: string) {
    const names = splitNames(input);
    if (names.length === 0) return;
    setText('');
    setError('');
    void enqueue(() => addNames(names));
  }

  function pick(entry: CatalogEntry) {
    setText('');
    setError('');
    void enqueue(() => addNames([entry.name], entry));
    boxRef.current?.focus();
  }

  async function undo(r: Recent) {
    if (!r.id) return;
    const res = await remove(r.id);
    if ('error' in res) {
      setError(res.error);
      return;
    }
    added.current.delete(normalizeName(r.name));
    setRecent((list) => list.filter((x) => x.key !== r.key));
    setAnnounce(`已撤销「${r.name}」`);
    boxRef.current?.focus();
  }

  useEffect(() => {
    flushRef.current = async () => {
      submit(textRef.current);
      await chain.current;
      return splitNames(textRef.current).length === 0;
    };
  });

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    submit(textRef.current);
  }

  /** A multi-line paste becomes 、-separated names at the cursor, replacing any selection. */
  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text');
    if (!/[\r\n]/u.test(pasted)) return;
    e.preventDefault();
    const box = e.currentTarget;
    const current = textRef.current;
    const start = box.selectionStart ?? current.length;
    const end = box.selectionEnd ?? start;
    const before = current.slice(0, start).replace(SEPARATOR_EDGE_END, '');
    const after = current.slice(end).replace(SEPARATOR_EDGE_START, '');
    setText([before, ...splitNames(pasted), after].filter(Boolean).join('、'));
  }

  const typed = splitNames(text);
  const suggestions = typed.length === 1 ? suggest(catalog, typed[0], existing.map((e) => e.name)) : [];
  const several = typed.length > 1;
  const options = categories.includes(category) ? categories : [...categories, category];

  return (
    <div className="quick-add">
      <div className="qa-row">
        <input
          ref={boxRef}
          className="field qa-box"
          aria-label="名称"
          placeholder="输入名称，回车添加"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
          maxLength={2000}
          aria-busy={pending > 0 || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : `${id}-hint`}
        />
        <select aria-label="类别" className="field qa-category" value={category} onChange={(e) => onCategoryChange(e.target.value)}>
          {options.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <p className="field-error" role="alert" id={`${id}-error`}>
          {error}
        </p>
      ) : (
        <p className="field-hint qa-hint" id={`${id}-hint`}>
          {pending > 0 ? '正在添加…' : several ? '更多设置一次只能设一样' : '可以粘贴一串，或用「、」隔开一次加好几样'}
        </p>
      )}
      {suggestions.length > 0 ? (
        <ul className="qa-list" aria-label="建议">
          {suggestions.map((e) => (
            <li key={`${e.moduleId}|${e.name}`}>
              <button type="button" className="qa-suggest" onClick={() => void pick(e)}>
                <span className="qa-name">{e.name}</span>
                <span className="sr-only">，</span>
                <small>
                  {e.category} · {e.moduleName}
                </small>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {recent.length > 0 ? (
        <section className="qa-recent" aria-labelledby={`${id}-recent`}>
          <h3 id={`${id}-recent`} className="qa-recent-title">
            刚加的
          </h3>
          <ul className="qa-list">
            {recent.map((r) => (
              <li key={r.key} className="qa-recent-row">
                {r.id ? (
                  <>
                    <span className="qa-name">{r.name}</span>
                    {r.category ? <small className="qa-cat">{r.category}</small> : null}
                    <button type="button" className="qa-undo" aria-label={`撤销「${r.name}」`} onClick={() => void undo(r)}>
                      撤销
                    </button>
                  </>
                ) : (
                  <span className="qa-name qa-exists">{existsText(r)}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <button type="button" className="btn btn-quiet qa-more" disabled={several} onClick={() => onMore(typed[0] ?? '', category)}>
        更多设置
      </button>
      <p className="sr-only" role="status">
        {announce}
      </p>
    </div>
  );
}
