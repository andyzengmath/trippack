import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { describeRule, deriveFacts, diffOverrides, moduleStates } from '../../shared/rules';
import type { ModuleWithItems, Settings } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import { useOwner } from '../components/RequireAuth';
import Toggle from '../components/Toggle';
import TripBasicsFields, { type TripBasics, basicsValid } from '../components/TripBasicsFields';

const DRAFT_KEY = 'tp:newTrip';
const DEFAULT_SETTINGS: Settings = { longFlightHours: 5, homeCountry: 'US' };

interface Draft extends TripBasics {
  travelers: { name: string; ownerId: string | null }[];
  /** Module switches the person flipped on step 2 (id → on). */
  chosen: Record<string, boolean>;
  destinationsTouched: boolean;
}

function loadDraft(): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

const emptyDraft = (owner: { id: string; name: string }): Draft => ({
  name: '',
  startDate: '',
  endDate: '',
  destinations: [{ city: '', country: DEFAULT_SETTINGS.homeCountry }],
  tags: [],
  travelers: [{ name: owner.name, ownerId: owner.id }],
  chosen: {},
  destinationsTouched: false,
});

function TravelersField({
  owners,
  value,
  onChange,
}: {
  owners: { id: string; name: string }[];
  value: Draft['travelers'];
  onChange(value: Draft['travelers']): void;
}) {
  const [name, setName] = useState('');
  const friends = value.filter((t) => t.ownerId === null);
  const add = () => {
    const n = name.trim();
    if (!n) return;
    onChange([...value, { name: n, ownerId: null }]);
    setName('');
  };
  return (
    <div className="field-row">
      <span className="field-label">同行的人</span>
      <div className="chips" role="group" aria-label="同行的人">
        {owners.map((o) => {
          const on = value.some((t) => t.ownerId === o.id);
          return (
            <button
              key={o.id}
              type="button"
              className="chip"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((t) => t.ownerId !== o.id) : [...value, { name: o.name, ownerId: o.id }])}
            >
              {o.name}
            </button>
          );
        })}
        {friends.map((f, i) => (
          <button
            key={`${f.name}-${i}`}
            type="button"
            className="chip"
            aria-label={`移除 ${f.name}`}
            onClick={() => onChange(value.filter((t) => t !== f))}
          >
            {f.name}
            <X className="i chip-x" aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="add-row mt-2">
        <input
          className="field"
          aria-label="朋友的名字"
          placeholder="加朋友"
          value={name}
          maxLength={40}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn btn-quiet" onClick={add} disabled={!name.trim()}>
          加上
        </button>
      </div>
      {value.length === 0 ? <p className="field-error">至少要有一个人</p> : null}
    </div>
  );
}

/** `/trips/new`: step 1 trip facts, step 2 (`?step=modules`) which modules to apply. */
export default function NewTripPage() {
  const api = useApi();
  const owner = useOwner();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const step = params.get('step') === 'modules' ? 2 : 1;
  const idPrefix = useId();

  const [draft, setDraft] = useState<Draft>(() => loadDraft() ?? emptyDraft(owner));
  const [owners, setOwners] = useState<{ id: string; name: string }[] | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [modules, setModules] = useState<ModuleWithItems[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const settingsApplied = useRef(false);

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  useEffect(() => {
    let live = true;
    api.owners().then(
      (list) => live && setOwners(list.map((o) => ({ id: o.id, name: o.name }))),
      () => live && setOwners([owner]),
    );
    api.getSettings().then(
      (s) => live && setSettings(s),
      () => live && setSettings(DEFAULT_SETTINGS),
    );
    return () => {
      live = false;
    };
  }, [api, owner]);

  useEffect(() => {
    if (!settings || settingsApplied.current) return;
    settingsApplied.current = true;
    setDraft((d) => (d.destinationsTouched ? d : { ...d, destinations: [{ city: d.destinations[0]?.city ?? '', country: settings.homeCountry }] }));
  }, [settings]);

  useEffect(() => {
    if (step !== 2 || modules) return;
    let live = true;
    api.listModules().then(
      (list) => live && setModules(list),
      (err: unknown) => live && setMessage(err instanceof ApiError ? err.message : '模块没加载出来'),
    );
    return () => {
      live = false;
    };
  }, [api, step, modules]);

  const valid = basicsValid(draft) && draft.travelers.length > 0;
  const states = useMemo(() => {
    if (!modules || !settings || !valid) return null;
    const facts = deriveFacts({
      trip: { ...draft, homeCountry: settings.homeCountry },
      itinerary: [],
      longFlightHours: settings.longFlightHours,
    });
    return moduleStates(modules, facts, {});
  }, [modules, settings, draft, valid]);

  if (step === 2 && !valid) return <Navigate to="/trips/new" replace />;

  const suggested = Object.fromEntries((states ?? []).map((s) => [s.id, s.suggested]));
  const chosen = { ...suggested, ...draft.chosen };

  async function generate() {
    setBusy(true);
    setMessage('');
    try {
      const detail = await api.createTrip({
        name: draft.name.trim(),
        startDate: draft.startDate,
        endDate: draft.endDate,
        destinations: draft.destinations.map((d) => ({ city: d.city.trim(), country: d.country })),
        tags: draft.tags,
        travelers: draft.travelers.map((t) => (t.ownerId ? { name: t.name, ownerId: t.ownerId } : { name: t.name })),
        moduleOverrides: diffOverrides(suggested, chosen),
      });
      sessionStorage.removeItem(DRAFT_KEY);
      navigate(`/trips/${detail.trip.id}`, { replace: true });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : '没建成，再试一次');
      setBusy(false);
    }
  }

  const ready = step === 1 ? owners !== null && settings !== null : states !== null;

  return (
    <main data-theme="default" data-ready={ready ? '' : undefined} data-step={step} className="form-page">
      <div className="form-col">
        <header className="page-head">
          <button
            type="button"
            className="icon-btn"
            aria-label={step === 1 ? '返回' : '上一步'}
            onClick={() => (step === 1 ? navigate('/') : navigate(-1))}
          >
            <ChevronLeft className="i" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1>新建行程</h1>
            <p className="page-sub">{step === 1 ? '第 1 步，共 2 步：行程信息' : '第 2 步，共 2 步：选模块'}</p>
          </div>
        </header>

        {step === 1 ? (
          <section className="form-card" aria-label="行程信息">
            <TripBasicsFields
              value={draft}
              idPrefix={idPrefix}
              homeCountry={settings?.homeCountry ?? DEFAULT_SETTINGS.homeCountry}
              onChange={(b) =>
                setDraft((d) => ({ ...d, ...b, destinationsTouched: d.destinationsTouched || b.destinations !== d.destinations }))
              }
            />
            <TravelersField owners={owners ?? [owner]} value={draft.travelers} onChange={(travelers) => setDraft((d) => ({ ...d, travelers }))} />
          </section>
        ) : (
          <section className="form-card" aria-label="选模块">
            <p className="field-hint">按行程信息建议了这些模块，可以手动开关。以后在行程的编辑页也能改。</p>
            {(modules ?? []).map((m) => (
              <div className="mod-row" key={m.id}>
                <Toggle
                  wide
                  label={m.name}
                  checked={chosen[m.id] ?? false}
                  describedBy={`${idPrefix}-mod-${m.id}`}
                  onCheckedChange={(on) => setDraft((d) => ({ ...d, chosen: { ...d.chosen, [m.id]: on } }))}
                />
                <p className="mod-desc" id={`${idPrefix}-mod-${m.id}`}>
                  {`${describeRule(m.rule)} · ${m.items.length} 样`}
                </p>
              </div>
            ))}
          </section>
        )}
        {message ? <p className="form-message">{message}</p> : null}
      </div>
      <div className="form-foot">
        {step === 1 ? (
          <button type="button" className="btn btn-primary" disabled={!valid} onClick={() => navigate('/trips/new?step=modules')}>
            下一步
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={busy || states === null} aria-busy={busy || undefined} onClick={() => void generate()}>
            生成清单
          </button>
        )}
      </div>
    </main>
  );
}
