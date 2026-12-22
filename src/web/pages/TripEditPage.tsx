import { ChevronLeft, RefreshCw, Trash2, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { TripDetail } from '../../shared/api';
import { tripDays } from '../../shared/quantity';
import type { ThemeId } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import ConfirmDialog from '../components/ConfirmDialog';
import { Segmented } from '../components/ItemFields';
import ItineraryCard from '../components/ItineraryCard';
import Toggle from '../components/Toggle';
import TripBasicsFields, { type TripBasics, basicsValid } from '../components/TripBasicsFields';
import { useUndo } from '../lib/undo';
import { useTrip } from '../lib/useTrip';
import { TripLoadError } from './TripPage';

type SetDetail = (f: (d: TripDetail) => TripDetail) => void;
type ThemeChoice = ThemeId | 'auto';

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

function BasicsSection({ detail, setDetail, onSaved }: { detail: TripDetail; setDetail: SetDetail; onSaved(): void }) {
  const api = useApi();
  const { show } = useUndo();
  const idPrefix = useId();
  const { trip } = detail;
  const [basics, setBasics] = useState<TripBasics>({
    name: trip.name,
    startDate: trip.startDate,
    endDate: trip.endDate,
    destinations: trip.destinations.length ? trip.destinations : [{ city: '', country: trip.homeCountry }],
    tags: trip.tags,
  });
  const [theme, setTheme] = useState<ThemeChoice>(trip.theme ?? 'auto');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const next = await api.patchTrip(trip.id, {
        name: basics.name.trim(),
        startDate: basics.startDate,
        endDate: basics.endDate,
        destinations: basics.destinations.map((d) => ({ city: d.city.trim(), country: d.country })),
        tags: basics.tags,
        theme: theme === 'auto' ? null : theme,
      });
      setDetail(() => next);
      show('已保存');
      onSaved();
    } catch (err) {
      show(errorText(err, '没保存上，再试一次'));
    }
    setBusy(false);
  }

  return (
    <section className="form-card" aria-labelledby={`${idPrefix}-title`}>
      <h2 id={`${idPrefix}-title`}>基本信息</h2>
      <TripBasicsFields value={basics} onChange={setBasics} idPrefix={idPrefix} homeCountry={trip.homeCountry} />
      <Segmented<ThemeChoice>
        label="主题"
        value={theme}
        options={[['auto', '自动'], ['ski', '滑雪'], ['home', '回国'], ['default', '默认']] as const}
        onChange={setTheme}
      />
      <button type="button" className="btn btn-primary" disabled={busy || !basicsValid(basics)} aria-busy={busy || undefined} onClick={() => void save()}>
        保存
      </button>
    </section>
  );
}

type TravelerDraft = { id?: string; name: string; ownerId: string | null };

function TravelersSection({ detail, setDetail }: { detail: TripDetail; setDetail: SetDetail }) {
  const api = useApi();
  const { show } = useUndo();
  const titleId = useId();
  const [list, setList] = useState<TravelerDraft[]>(detail.travelers.map((t) => ({ id: t.id, name: t.name, ownerId: t.ownerId })));
  const [newName, setNewName] = useState('');
  const [confirm, setConfirm] = useState<{ index: number; name: string; checks: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = (index: number) => setList((l) => l.filter((_, i) => i !== index));
  function askRemove(index: number) {
    const t = list[index];
    const checks = t.id ? detail.checks.filter((c) => c.travelerKey === t.id).length : 0;
    if (checks > 0) setConfirm({ index, name: t.name, checks });
    else remove(index);
  }
  function add() {
    const name = newName.trim();
    if (!name) return;
    setList((l) => [...l, { name, ownerId: null }]);
    setNewName('');
  }
  async function save() {
    setBusy(true);
    try {
      const next = await api.putTravelers(
        detail.trip.id,
        list.map((t) => (t.id ? { id: t.id, name: t.name.trim(), ownerId: t.ownerId } : { name: t.name.trim() })),
      );
      setDetail(() => next);
      setList(next.travelers.map((t) => ({ id: t.id, name: t.name, ownerId: t.ownerId })));
      show('已保存');
    } catch (err) {
      show(errorText(err, '没保存上，再试一次'));
    }
    setBusy(false);
  }

  return (
    <section className="form-card" aria-labelledby={titleId}>
      <h2 id={titleId}>同行的人</h2>
      <ul className="people-list">
        {list.map((t, i) => (
          <li key={t.id ?? `new-${i}`} className="people-row">
            <input
              className="field"
              aria-label={`第 ${i + 1} 个人的名字`}
              value={t.name}
              maxLength={40}
              autoComplete="off"
              onChange={(e) => setList((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
            />
            {t.ownerId ? <span className="tag">主人</span> : null}
            <button
              type="button"
              className="icon-btn plain"
              aria-label={`移除 ${t.name}`}
              disabled={list.length <= 1}
              onClick={() => askRemove(i)}
            >
              <X className="i" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="add-row">
        <input
          className="field"
          aria-label="新同行的人的名字"
          placeholder="加一个人"
          value={newName}
          maxLength={40}
          autoComplete="off"
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn btn-quiet" onClick={add} disabled={!newName.trim()}>
          加上
        </button>
      </div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || list.some((t) => !t.name.trim())}
        aria-busy={busy || undefined}
        onClick={() => void save()}
      >
        保存
      </button>
      <ConfirmDialog
        open={confirm !== null}
        title="移除同行的人"
        body={confirm ? `移除 ${confirm.name}？Ta 勾过的 ${confirm.checks} 项记录会清除。` : ''}
        confirmText="移除"
        theme={detail.theme}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) remove(confirm.index);
          setConfirm(null);
        }}
      />
    </section>
  );
}

function ModulesSection({ detail, setDetail }: { detail: TripDetail; setDetail: SetDetail }) {
  const api = useApi();
  const { show } = useUndo();
  const titleId = useId();
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<TripDetail>, done?: string) {
    setBusy(true);
    try {
      const next = await work();
      setDetail(() => next);
      if (done) show(done);
    } catch (err) {
      show(errorText(err, '没保存上，再试一次'));
    }
    setBusy(false);
  }

  return (
    <section className="form-card" aria-labelledby={titleId}>
      <h2 id={titleId}>套用的模块</h2>
      {detail.modules.map((m) => (
        <div className="mod-row" key={m.id}>
          <Toggle
            wide
            label={m.name}
            checked={m.active}
            disabled={busy}
            describedBy={`${titleId}-${m.id}`}
            onCheckedChange={(on) => {
              const state = on === m.suggested ? 'auto' : on ? 'on' : 'off';
              void run(() => api.setModuleState(detail.trip.id, m.id, { state }));
            }}
          />
          <p className="mod-desc" id={`${titleId}-${m.id}`}>
            <span className="tag">{m.override ? '手动' : '自动'}</span>
          </p>
        </div>
      ))}
      <p className="field-hint">改过模块或偏好设置后，点这里让清单跟上。勾过和改过的东西不会被删。</p>
      <button
        type="button"
        className="btn btn-quiet"
        disabled={busy}
        aria-busy={busy || undefined}
        onClick={() => void run(() => api.regenerate(detail.trip.id), '已重新套用模块')}
      >
        <RefreshCw className="i" aria-hidden="true" />
        重新套用模块
      </button>
    </section>
  );
}

/** `/trips/:id/edit`: trip facts, people, itinerary, modules, and deleting the trip. */
export default function TripEditPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const api = useApi();
  const { show } = useUndo();
  const { detail, error, setDetail, refresh } = useTrip(id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [basicsSaves, setBasicsSaves] = useState(0);

  if (!detail) {
    if (error) return <TripLoadError error={error} onRetry={() => void refresh()} />;
    return <main data-theme="default" className="min-h-dvh bg-bg" />;
  }

  const itinerary = [...detail.itinerary].sort(
    (a, b) => (a.startAt ? Date.parse(a.startAt) : Infinity) - (b.startAt ? Date.parse(b.startAt) : Infinity) || 0,
  );

  async function deleteTrip() {
    if (!detail) return;
    setConfirmDelete(false);
    try {
      await api.deleteTrip(detail.trip.id);
      show(`已删除「${detail.trip.name}」`);
      navigate('/', { replace: true });
    } catch (err) {
      show(errorText(err, '删除没成功，再试一次'));
    }
  }

  return (
    <main data-theme={detail.theme} data-ready="" className="form-page">
      <div className="form-col">
        <header className="page-head">
          <button type="button" className="icon-btn" aria-label="返回" onClick={() => navigate(`/trips/${id}`)}>
            <ChevronLeft className="i" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1>编辑行程</h1>
            <p className="page-sub">{`${detail.trip.name} · ${tripDays(detail.trip.startDate, detail.trip.endDate)} 天`}</p>
          </div>
        </header>
        {/* Remounted after its own save (to show the server's normalised values), not after other sections save. */}
        <BasicsSection key={basicsSaves} detail={detail} setDetail={setDetail} onSaved={() => setBasicsSaves((n) => n + 1)} />
        <TravelersSection key={`people-${detail.travelers.map((t) => `${t.id}:${t.name}`).join('|')}`} detail={detail} setDetail={setDetail} />
        <ItineraryCard tripId={id} items={itinerary} />
        <ModulesSection detail={detail} setDetail={setDetail} />
        <section className="form-card" aria-label="删除行程">
          <p className="field-hint">清单和勾选记录会一起删掉，不能撤销。</p>
          <button type="button" className="btn btn-warn" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="i" aria-hidden="true" />
            删除行程
          </button>
        </section>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        title="删除行程"
        body={`删除「${detail.trip.name}」？清单和勾选记录都会删掉，不能撤销。`}
        confirmText="删除"
        theme={detail.theme}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void deleteTrip()}
      />
    </main>
  );
}
