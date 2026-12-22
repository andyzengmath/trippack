import type { TodoRow } from '../lib/tripView';
import CheckRow, { type PressHandlers, type RowTag } from './CheckRow';

/** "出发前": to-dos and things still to buy; hidden when empty. */
export default function BeforeCard({
  rows,
  remaining,
  onToggle,
  onBuy,
  pressHandlersFor,
}: {
  rows: TodoRow[];
  remaining: number;
  onToggle(row: TodoRow): void;
  onBuy?(row: TodoRow): void;
  pressHandlersFor?(row: TodoRow): PressHandlers;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="card" aria-labelledby="before-title">
      <div className="card-head">
        <h2 id="before-title">出发前</h2>
        <span className="count">{remaining}</span>
      </div>
      {rows.map((r) => {
        const tags: RowTag[] = [];
        if (r.undecided) tags.push({ text: '待定', tone: 'warn' });
        if (r.kind === 'buy') tags.push({ text: '要买', tone: 'plain' });
        return (
          <CheckRow
            key={`${r.kind}-${r.itemId}`}
            label={r.label}
            checked={r.done}
            tags={tags}
            onActivate={() => (r.kind === 'todo' ? onToggle(r) : onBuy?.(r))}
            pressHandlers={pressHandlersFor?.(r)}
          />
        );
      })}
    </section>
  );
}
