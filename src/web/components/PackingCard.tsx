import { Check } from 'lucide-react';
import type { Traveler } from '../../shared/types';
import type { PackRow, TripView } from '../lib/tripView';
import CheckRow, { type PressHandlers, type RowTag } from './CheckRow';

export function packTags(r: PackRow): RowTag[] {
  const tags: RowTag[] = [];
  if (r.skip) tags.push({ text: '这次不带', tone: 'plain' });
  if (r.undecided) tags.push({ text: '待定', tone: 'warn' });
  if (r.stale) tags.push({ text: '模块已不适用', tone: 'plain' });
  return tags;
}

/** "行李": progress, then rows grouped by category. */
export default function PackingCard({
  packing,
  onlyUnpacked,
  travelers,
  onToggle,
  pressHandlersFor,
  editing = false,
  onToggleEditing,
}: {
  packing: TripView['packing'];
  onlyUnpacked: boolean;
  travelers: Traveler[];
  onToggle(row: PackRow): void;
  pressHandlersFor?(row: PackRow): PressHandlers;
  /** Edit mode: tapping a row opens it instead of checking it. */
  editing?: boolean;
  onToggleEditing?(): void;
}) {
  const pct = packing.total ? Math.round((packing.done / packing.total) * 100) : 0;
  return (
    <section className="card" aria-labelledby="packing-title">
      <div className="card-head tools">
        <h2 id="packing-title">行李</h2>
        <div className="head-tools">
          <span
            className="count"
            role="progressbar"
            aria-label="行李进度"
            aria-valuemin={0}
            aria-valuemax={packing.total}
            aria-valuenow={packing.done}
            aria-valuetext={`已装 ${packing.done} 件，共 ${packing.total} 件`}
          >
            <b>{packing.done}</b>/{packing.total}
          </span>
          {onToggleEditing ? (
            <button type="button" className="head-btn" aria-pressed={editing} onClick={onToggleEditing}>
              编辑
            </button>
          ) : null}
        </div>
      </div>
      {editing ? <p className="edit-hint">点一行来编辑；再点"编辑"回到打勾</p> : null}
      <div className="bar" aria-hidden="true">
        <span className="fill" style={{ width: `${pct}%` }} />
      </div>
      {packing.groups.map((g) => (
        <div key={g.category} role="group" aria-label={g.category}>
          <div className="group" aria-hidden="true">
            {g.category}
          </div>
          {g.rows.map((r) => (
            <CheckRow
              key={`${r.itemId}|${r.travelerKey}`}
              label={r.label}
              note={r.note}
              qtyLabel={r.qtyLabel}
              checked={r.checked}
              skip={r.skip}
              tags={packTags(r)}
              assigneeName={r.assigneeName}
              assigneeIndex={travelers.findIndex((t) => t.name === r.assigneeName)}
              onActivate={() => onToggle(r)}
              pressHandlers={pressHandlersFor?.(r)}
            />
          ))}
        </div>
      ))}
      {onlyUnpacked && packing.allPacked ? (
        <div className="all-packed">
          <Check className="i" aria-hidden="true" />
          都装好了
        </div>
      ) : null}
      {packing.total === 0 && packing.groups.length === 0 ? <p className="card-empty">还没有要装的东西</p> : null}
    </section>
  );
}
