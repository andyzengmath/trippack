import { ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { DEFAULT_CATEGORIES, normalizeName, orderCategories } from '../../shared/categories';
import { resolveQty } from '../../shared/quantity';
import type { ModulePatch } from '../../shared/schemas';
import type { ModuleItem, ModuleWithItems, Per, Visibility } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import Dock from '../components/Dock';
import { Segmented } from '../components/ItemFields';
import ModuleItemSheet, { type ModuleItemFields } from '../components/ModuleItemSheet';
import type { QuickAddResult, QuickRemoveResult } from '../components/QuickAdd';
import RuleEditor, { ruleProblem } from '../components/RuleEditor';
import { useUndo } from '../lib/undo';
import { PER_LABEL, VISIBILITY_LABEL, publishModulesChanged } from './ModulesPage';

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

function qtyText(item: ModuleItem): string {
  if (item.qty.type === 'per_day') return item.qty.k === 0 ? '按天数' : item.qty.k > 0 ? `天数+${item.qty.k}` : `天数−${-item.qty.k}`;
  return resolveQty(item.qty, 1) > 1 ? `×${item.qty.n}` : '';
}

function detailText(item: ModuleItem): string {
  return [
    item.note,
    item.per ? PER_LABEL[item.per] : '',
    item.visibility ? VISIBILITY_LABEL[item.visibility] : '',
    item.phase === 'return' ? '回程' : '',
    item.kind === 'todo' ? '待办' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Text that looks like a heading until tapped; saves when it loses focus. */
function InlineText({
  label,
  value,
  onSave,
  className,
  placeholder,
  required = false,
}: {
  label: string;
  value: string;
  onSave(v: string): void;
  className: string;
  placeholder?: string;
  required?: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      aria-label={label}
      className={`inline-edit ${className}`}
      value={text}
      placeholder={placeholder}
      autoComplete="off"
      maxLength={required ? 60 : 200}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const next = text.trim();
        if (required && !next) setText(value);
        else if (next !== value) onSave(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
      }}
    />
  );
}

/** `/modules/:id`: rule, defaults, custom categories and the module's items. */
export default function ModuleEditPage() {
  const { id = '' } = useParams();
  const api = useApi();
  const navigate = useNavigate();
  const { show } = useUndo();
  const ids = useId();
  const [module, setModule] = useState<ModuleWithItems | null>(null);
  const [allModules, setAllModules] = useState<ModuleWithItems[]>([]);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [rule, setRule] = useState<ModuleWithItems['rule'] | null>(null);
  const [newCategory, setNewCategory] = useState('');
  const [sheet, setSheet] = useState<{ mode: 'edit'; itemId: string } | { mode: 'add' } | null>(null);

  useEffect(() => {
    let live = true;
    api.listModules().then(
      (list) => {
        if (!live) return;
        const found = list.find((m) => m.id === id) ?? null;
        setAllModules(list);
        setModule(found);
        setRule(found?.rule ?? null);
        setMissing(!found);
      },
      (err: unknown) => live && setError(errorText(err, '出错了')),
    );
    return () => {
      live = false;
    };
  }, [api, id]);

  if (!module) {
    if (missing || error) {
      return (
        <main data-theme="default" data-ready="" className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
          <div>
            <h1 className="text-[22px] font-bold">{missing ? '找不到这个模块' : error}</h1>
            <Link to="/modules" className="btn btn-primary mt-6">
              回到模块
            </Link>
          </div>
        </main>
      );
    }
    return <main data-theme="default" className="min-h-dvh bg-bg" />;
  }

  const current = module;
  async function patch(body: ModulePatch, done?: string) {
    try {
      const next = await api.patchModule(current.id, body);
      setModule(next);
      if (done) show(done);
    } catch (err) {
      show(errorText(err, '没保存上，再试一次'));
    }
  }

  const replaceItem = (item: ModuleItem) =>
    setModule((m) => (m ? { ...m, items: m.items.some((i) => i.id === item.id) ? m.items.map((i) => (i.id === item.id ? item : i)) : [...m.items, item] } : m));

  async function saveItem(fields: Partial<ModuleItemFields>, item?: ModuleItem): Promise<boolean> {
    try {
      const saved = item
        ? await api.patchModuleItem(item.id, fields)
        : await api.addModuleItem(current.id, fields as ModuleItemFields);
      replaceItem(saved);
      return true;
    } catch (err) {
      show(errorText(err, '没保存上，再试一次'));
      return false;
    }
  }

  async function quickAdd(fields: ModuleItemFields): Promise<QuickAddResult> {
    try {
      const saved = await api.addModuleItem(current.id, fields);
      replaceItem(saved);
      return { id: saved.id };
    } catch (err) {
      return { error: errorText(err, '没加上，再试一次') };
    }
  }

  /** Errors go back to the sheet: a toast would be hidden under it. */
  async function quickRemove(itemId: string): Promise<QuickRemoveResult> {
    try {
      await api.deleteModuleItem(itemId);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) return { error: '撤销没成功，再试一次' };
    }
    setModule((m) => (m ? { ...m, items: m.items.filter((i) => i.id !== itemId) } : m));
    return { ok: true };
  }

  function deleteItem(item: ModuleItem) {
    setSheet(null);
    setModule((m) => (m ? { ...m, items: m.items.filter((i) => i.id !== item.id) } : m));
    api.deleteModuleItem(item.id).then(
      () =>
        show(`已删除「${item.name}」`, async () => {
          replaceItem(await api.restoreModuleItem(item.id));
        }),
      (err: unknown) => {
        replaceItem(item);
        show(errorText(err, '删除没成功，再试一次'));
      },
    );
  }

  async function deleteModule() {
    try {
      await api.deleteModule(current.id);
    } catch (err) {
      show(errorText(err, '删除没成功，再试一次'));
      return;
    }
    navigate('/modules', { replace: true });
    show(`已删除「${current.name}」`, async () => {
      await api.restoreModule(current.id);
      publishModulesChanged();
    });
  }

  function addCategory() {
    const c = newCategory.trim();
    if (!c) return;
    if (DEFAULT_CATEGORIES.includes(c)) {
      show('这是默认类别，不用加');
      return;
    }
    if (!current.customCategories.some((x) => normalizeName(x) === normalizeName(c))) {
      void patch({ customCategories: [...current.customCategories, c] });
    }
    setNewCategory('');
  }

  const groups = orderCategories([...current.customCategories, ...current.items.map((i) => i.category)])
    .map((category) => ({ category, items: current.items.filter((i) => i.category === category).sort((a, b) => a.sort - b.sort) }))
    .filter((g) => g.items.length > 0);
  const editItem = sheet?.mode === 'edit' ? current.items.find((i) => i.id === sheet.itemId) : undefined;
  const ruleChanged = rule !== null && JSON.stringify(rule) !== JSON.stringify(current.rule);

  return (
    <main data-theme="default" data-ready="" className="dock-page min-h-dvh bg-bg">
      <div className="form-col">
        <header className="page-head">
          <button type="button" className="icon-btn" aria-label="返回" onClick={() => navigate('/modules')}>
            <ChevronLeft className="i" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="sr-only">{`模块：${current.name}`}</h1>
            <InlineText label="模块名称" className="inline-title" value={current.name} required onSave={(name) => void patch({ name })} />
            <InlineText
              label="说明"
              className="inline-sub"
              value={current.description}
              placeholder="加一句说明"
              onSave={(description) => void patch({ description })}
            />
          </div>
        </header>

        <section className="form-card" aria-labelledby={`${ids}-rule`}>
          <h2 id={`${ids}-rule`}>什么时候套用</h2>
          <RuleEditor key={JSON.stringify(current.rule)} value={current.rule} onChange={setRule} />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!ruleChanged || ruleProblem(rule ?? current.rule) !== null}
            onClick={() => rule && void patch({ rule }, '规则已保存')}
          >
            保存规则
          </button>
        </section>

        <section className="form-card" aria-labelledby={`${ids}-defaults`}>
          <h2 id={`${ids}-defaults`}>默认</h2>
          <Segmented<Per>
            label="份数"
            value={current.defaultPer}
            options={[
              ['each', '每人'],
              ['group', '全队'],
            ]}
            onChange={(defaultPer) => void patch({ defaultPer })}
          />
          <Segmented<Visibility>
            label="可见"
            value={current.defaultVisibility}
            options={[
              ['private', '私人'],
              ['public', '公开'],
            ]}
            onChange={(defaultVisibility) => void patch({ defaultVisibility })}
          />
          <div className="field-row">
            <span className="field-label">自定义类别</span>
            {current.customCategories.length ? (
              <div className="chips" role="group" aria-label="自定义类别">
                {current.customCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="chip"
                    aria-label={`移除类别 ${c}`}
                    onClick={() => void patch({ customCategories: current.customCategories.filter((x) => x !== c) })}
                  >
                    {c}
                    <X className="i chip-x" aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="field-hint">没有。默认类别不够用时再加，比如「带给家里」。</p>
            )}
            <div className="add-row mt-2">
              <input
                className="field"
                aria-label="新类别"
                placeholder="新类别"
                maxLength={20}
                value={newCategory}
                autoComplete="off"
                onChange={(e) => setNewCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    addCategory();
                  }
                }}
              />
              <button type="button" className="btn btn-quiet" disabled={!newCategory.trim()} onClick={addCategory}>
                加上
              </button>
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby={`${ids}-items`}>
          <div className="card-head">
            <h2 id={`${ids}-items`}>东西</h2>
            <span className="count">{current.items.length}</span>
          </div>
          {groups.length === 0 ? <p className="card-empty">还没有东西，点下面的"添加"。</p> : null}
          {groups.map((g) => (
            <div key={g.category} role="group" aria-label={g.category}>
              <div className="group" aria-hidden="true">
                {g.category}
              </div>
              {g.items.map((item) => {
                const detail = detailText(item);
                const qty = qtyText(item);
                return (
                  <button key={item.id} type="button" className="row" onClick={() => setSheet({ mode: 'edit', itemId: item.id })}>
                    <span className="label">
                      {item.name}
                      {detail ? <small>{detail}</small> : null}
                    </span>
                    {qty ? <span className="qty">{qty}</span> : null}
                    <ChevronRight className="i chev" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ))}
        </section>

        <section className="form-card" aria-label="删除模块">
          <p className="field-hint">删了以后新行程不会再套用它；已经生成的清单不变。可以撤销。</p>
          <button type="button" className="btn btn-warn" onClick={() => void deleteModule()}>
            <Trash2 className="i" aria-hidden="true" />
            删除模块
          </button>
        </section>
      </div>
      <Dock onAdd={() => setSheet({ mode: 'add' })} />
      {sheet?.mode === 'add' || editItem ? (
        <ModuleItemSheet
          mode={sheet?.mode === 'add' ? 'add' : 'edit'}
          item={editItem}
          module={current}
          others={allModules}
          onClose={() => setSheet(null)}
          onSave={saveItem}
          onAdd={quickAdd}
          onRemove={quickRemove}
          onDelete={deleteItem}
        />
      ) : null}
    </main>
  );
}
