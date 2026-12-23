import { ChevronRight, ShoppingBag, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { TripDetail } from '../../shared/api';
import type { ApiError } from '../api/client';
import BeforeCard from '../components/BeforeCard';
import Dock from '../components/Dock';
import ItemSheet from '../components/ItemSheet';
import ItineraryCard from '../components/ItineraryCard';
import MeSwitcher from '../components/MeSwitcher';
import PackingCard from '../components/PackingCard';
import { useOwner } from '../components/RequireAuth';
import StayCard from '../components/StayCard';
import TripHero from '../components/TripHero';
import { monthDay } from '../lib/format';
import { useItemActions } from '../lib/itemActions';
import { featuredStay } from '../lib/stays';
import { type TodoRow, buildTripView } from '../lib/tripView';
import { useCheckToggle } from '../lib/useCheckToggle';
import { usePressFor } from '../lib/useLongPress';
import { useTrip } from '../lib/useTrip';

/** The traveler whose list is shown: the chosen chip, else the owner on this trip, else the first traveler. */
export function resolveMe(d: TripDetail, chosen: string | null): string {
  if (chosen && d.travelers.some((t) => t.id === chosen)) return chosen;
  return d.me ?? d.travelers[0]?.id ?? '';
}

export function TripLoadError({ error, onRetry }: { error: ApiError; onRetry(): void }) {
  return (
    <main data-theme="default" data-ready="" className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
      <div>
        <h1 className="text-[22px] font-bold">{error.status === 404 ? '找不到这趟行程' : '没能打开这趟行程'}</h1>
        <p className="mt-2 text-[15px] text-ink-2">{error.status === 404 ? '它可能已经被删掉了。' : error.message}</p>
        <div className="mt-6 flex justify-center gap-3">
          {error.status === 404 ? null : (
            <button type="button" className="btn btn-quiet" onClick={onRetry}>
              重试
            </button>
          )}
          <Link to="/" className="btn btn-primary">
            回到行程
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function TripPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const owner = useOwner();
  const { detail, error, setDetail, refresh } = useTrip(id);
  const toggle = useCheckToggle(setDetail, owner.id);
  const [chosenMe, setChosenMe] = useState<string | null>(null);
  const [onlyUnpacked, setOnlyUnpacked] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<{ mode: 'edit'; itemId: string } | { mode: 'add' } | null>(null);
  const actions = useItemActions(setDetail);
  const openEdit = (itemId: string) => setSheet({ mode: 'edit', itemId });
  const pressFor = usePressFor(openEdit);

  const me = detail ? resolveMe(detail, chosenMe) : '';
  const view = useMemo(
    () => (detail ? buildTripView(detail, { me, onlyUnpacked }, new Date().getFullYear()) : null),
    [detail, me, onlyUnpacked],
  );

  if (!detail || !view) {
    if (error) return <TripLoadError error={error} onRetry={() => void refresh()} />;
    return <main data-theme="default" className="min-h-dvh bg-bg" />;
  }

  function bought(row: TodoRow) {
    const item = detail?.items.find((i) => i.id === row.itemId);
    if (item) void actions.patch(item, { toBuy: false }, { message: `「${item.name}」买好了`, undo: { toBuy: true } });
  }
  const editItem = sheet?.mode === 'edit' ? detail.items.find((i) => i.id === sheet.itemId) : undefined;
  const featured = featuredStay(detail.itinerary, new Date());

  return (
    <main data-theme={detail.theme} data-ready="" className="trip-page dock-page min-h-dvh bg-bg">
      <div className="trip-cols">
        <div className="trip-col">
          <TripHero detail={detail} onBack={() => navigate('/')} onEdit={() => navigate(`/trips/${id}/edit`)} />
          <MeSwitcher travelers={detail.travelers} value={me} onChange={setChosenMe} />
          {featured ? <StayCard tripId={id} featured={featured} /> : null}
          <ItineraryCard tripId={id} items={view.itinerary} />
          <BeforeCard
            rows={view.before.rows}
            remaining={view.before.remaining}
            onToggle={(r) => (editing ? openEdit(r.itemId) : toggle(r, !r.done))}
            onBuy={(r) => (editing ? openEdit(r.itemId) : bought(r))}
            pressHandlersFor={(r) => pressFor(r.itemId)}
          />
        </div>
        <div className="trip-col trip-col-side">
          <PackingCard
            packing={view.packing}
            onlyUnpacked={onlyUnpacked}
            travelers={detail.travelers}
            onToggle={(r) => (editing ? openEdit(r.itemId) : toggle(r, !r.checked))}
            pressHandlersFor={(r) => pressFor(r.itemId)}
            editing={editing}
            onToggleEditing={() => setEditing((on) => !on)}
          />
          <section className="card" aria-labelledby="return-title">
            <div className="card-head">
              <h2 id="return-title">回程</h2>
              <span className="count">{monthDay(detail.trip.endDate)}</span>
            </div>
            <Link className="row link" to={`/trips/${id}/return`}>
              <span className="lic">
                <Undo2 className="i" aria-hidden="true" />
              </span>
              <span className="label">
                退房检查<small>带来的东西都装回去了吗</small>
              </span>
              <span className="qty">
                {view.ret.packedBack.done}/{view.ret.packedBack.total}
              </span>
              <ChevronRight className="i chev" aria-hidden="true" />
            </Link>
            <Link className="row link" to={`/trips/${id}/return`}>
              <span className="lic">
                <ShoppingBag className="i" aria-hidden="true" />
              </span>
              <span className="label">要带回的</span>
              <span className="qty">
                {view.ret.bringBack.done}/{view.ret.bringBack.total}
              </span>
              <ChevronRight className="i chev" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </div>
      <Dock onlyUnpacked={onlyUnpacked} onToggleOnlyUnpacked={setOnlyUnpacked} onAdd={() => setSheet({ mode: 'add' })} />
      {sheet?.mode === 'add' || editItem ? (
        <ItemSheet
          mode={sheet?.mode === 'add' ? 'add' : 'edit'}
          item={editItem}
          detail={detail}
          defaultPhase="outbound"
          onClose={() => setSheet(null)}
          setDetail={setDetail}
        />
      ) : null}
    </main>
  );
}
