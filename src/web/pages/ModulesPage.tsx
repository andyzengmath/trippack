import { ChevronRight, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { describeRule } from '../../shared/rules';
import type { ModuleWithItems, Per, Visibility } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import { useRefreshListener } from '../lib/refresh';

export const PER_LABEL: Record<Per, string> = { each: '每人', group: '全队' };
export const VISIBILITY_LABEL: Record<Visibility, string> = { private: '私人', public: '公开' };

const MODULES_EVENT = 'tp:modules';
/** Tells a mounted module list to reload (e.g. after an undo restored a module). */
export const publishModulesChanged = () => window.dispatchEvent(new Event(MODULES_EVENT));

/** `/modules`: every module with its rule, size and defaults. */
export default function ModulesPage() {
  const api = useApi();
  const navigate = useNavigate();
  const [modules, setModules] = useState<ModuleWithItems[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.listModules().then(
      (list) => {
        setModules(list);
        setError('');
      },
      (err: unknown) => setError(err instanceof ApiError ? err.message : '出错了'),
    );
  }, [api]);

  useEffect(() => {
    load();
    window.addEventListener(MODULES_EVENT, load);
    return () => window.removeEventListener(MODULES_EVENT, load);
  }, [load]);
  useRefreshListener(load);

  async function create() {
    setBusy(true);
    try {
      const m = await api.createModule({
        name: '新模块',
        rule: { mode: 'any', conditions: [] },
        defaultPer: 'each',
        defaultVisibility: 'private',
      });
      navigate(`/modules/${m.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '没建成，再试一次');
      setBusy(false);
    }
  }

  return (
    <main data-theme="default" data-ready={modules || error ? '' : undefined} className="list-page">
      <header className="list-head">
        <h1>模块</h1>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} aria-busy={busy || undefined} onClick={() => void create()}>
          <Plus className="i" aria-hidden="true" />
          新建模块
        </button>
      </header>
      <p className="list-note field-hint">模块是一组常带的东西。行程符合规则时会自动套用。</p>
      {error ? <p className="list-note text-warn">{error}</p> : null}
      <div className="module-list">
        {(modules ?? []).map((m) => (
          <Link key={m.id} to={`/modules/${m.id}`} className="module-card">
            <span className="module-card-text">
              <span className="module-card-name">{m.name}</span>
              <span className="module-card-rule">{describeRule(m.rule)}</span>
              <span className="module-card-meta">{`${m.items.length} 样 · ${PER_LABEL[m.defaultPer]} · ${VISIBILITY_LABEL[m.defaultVisibility]}`}</span>
            </span>
            <ChevronRight className="i chev" aria-hidden="true" />
          </Link>
        ))}
      </div>
    </main>
  );
}
