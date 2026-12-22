import { Check, ChevronLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import CheckRow from '../components/CheckRow';
import Dock from '../components/Dock';
import ItemSheet from '../components/ItemSheet';
import MeSwitcher from '../components/MeSwitcher';
import { packTags } from '../components/PackingCard';
import { useOwner } from '../components/RequireAuth';
import { buildReturnView, type PackRow } from '../lib/tripView';
import { useCheckToggle } from '../lib/useCheckToggle';
import { usePressFor } from '../lib/useLongPress';
import { useTrip } from '../lib/useTrip';
import { TripLoadError, resolveMe } from './TripPage';

const counted = (rows: PackRow[]) => rows.filter((r) => !r.skip);

/** `/trips/:id/return`: everything that came along must go back, plus things to bring home. */
export default function ReturnPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const owner = useOwner();
  const { detail, error, setDetail, refresh } = useTrip(id);
  const toggle = useCheckToggle(setDetail, owner.id);
  const [chosenMe, setChosenMe] = useState<string | null>(null);
  const [onlyUnpacked, setOnlyUnpacked] = useState(false);
  const [sheet, setSheet] = useState<{ mode: 'edit'; itemId: string } | { mode: 'add' } | null>(null);
  const pressFor = usePressFor((itemId: string) => setSheet({ mode: 'edit', itemId }));

  const me = detail ? resolveMe(detail, chosenMe) : '';
  const full = useMemo(() => (detail ? buildReturnView(detail, { me, onlyUnpacked: false }) : null), [detail, me]);
  const shown = useMemo(
    () => (detail && onlyUnpacked ? buildReturnView(detail, { me, onlyUnpacked: true }) : full),
    [detail, me, onlyUnpacked, full],
  );

  if (!detail || !full || !shown) {
    if (error) return <TripLoadError error={error} onRetry={() => void refresh()} />;
    return <main data-theme="default" className="min-h-dvh bg-bg" />;
  }

  const packedRows = counted(full.packedBack.flatMap((g) => g.rows));
  const bringRows = counted(full.bringBack);
  const indexOf = (name: string | null) => detail.travelers.findIndex((t) => t.name === name);
  const row = (r: PackRow) => (
    <CheckRow
      key={`${r.itemId}|${r.travelerKey}`}
      label={r.label}
      note={r.note}
      qtyLabel={r.qtyLabel}
      checked={r.checked}
      skip={r.skip}
      tags={packTags(r)}
      assigneeName={r.assigneeName}
      assigneeIndex={indexOf(r.assigneeName)}
      onActivate={() => toggle(r, !r.checked)}
      pressHandlers={pressFor(r.itemId)}
    />
  );
  const editItem = sheet?.mode === 'edit' ? detail.items.find((i) => i.id === sheet.itemId) : undefined;

  return (
    <main data-theme={detail.theme} data-ready="" className="dock-page min-h-dvh bg-bg">
      <div className="mx-auto max-w-(--col-w)">
        <header className="page-head">
          <button type="button" className="icon-btn" aria-label="返回" onClick={() => navigate(`/trips/${id}`)}>
            <ChevronLeft className="i" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1>回程 · 退房检查</h1>
            <p className="page-sub">{detail.trip.name}</p>
          </div>
        </header>
        <MeSwitcher travelers={detail.travelers} value={me} onChange={setChosenMe} />

        <section className="card" aria-labelledby="packed-back-title">
          <div className="card-head">
            <h2 id="packed-back-title">带回去的</h2>
            <span className="count">
              <b>{packedRows.filter((r) => r.checked).length}</b>/{packedRows.length}
            </span>
          </div>
          {full.packedBack.length === 0 ? <p className="card-empty">去程还没勾过东西</p> : null}
          {shown.packedBack.map((g) => (
            <div key={g.category} role="group" aria-label={g.category}>
              <div className="group" aria-hidden="true">
                {g.category}
              </div>
              {g.rows.map(row)}
            </div>
          ))}
        </section>

        <section className="card" aria-labelledby="bring-back-title">
          <div className="card-head">
            <h2 id="bring-back-title">要带回的</h2>
            <span className="count">
              <b>{bringRows.filter((r) => r.checked).length}</b>/{bringRows.length}
            </span>
          </div>
          {full.bringBack.length === 0 ? <p className="card-empty">还没有要带回的东西</p> : null}
          {shown.bringBack.map(row)}
        </section>

        {onlyUnpacked && full.allPacked ? (
          <div className="all-packed">
            <Check className="i" aria-hidden="true" />
            都装好了
          </div>
        ) : null}
      </div>
      <Dock onlyUnpacked={onlyUnpacked} onToggleOnlyUnpacked={setOnlyUnpacked} onAdd={() => setSheet({ mode: 'add' })} />
      {sheet?.mode === 'add' || editItem ? (
        <ItemSheet
          mode={sheet?.mode === 'add' ? 'add' : 'edit'}
          item={editItem}
          detail={detail}
          defaultPhase="return"
          onClose={() => setSheet(null)}
          setDetail={setDetail}
        />
      ) : null}
    </main>
  );
}
