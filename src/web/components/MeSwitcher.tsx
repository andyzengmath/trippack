import type { Traveler } from '../../shared/types';

/** "我是" chips; hidden when the trip has a single traveler. */
export default function MeSwitcher({
  travelers,
  value,
  onChange,
}: {
  travelers: Traveler[];
  value: string;
  onChange(id: string): void;
}) {
  if (travelers.length <= 1) return null;
  return (
    <div className="me-row" role="group" aria-label="我是">
      <span className="me-label" aria-hidden="true">
        我是
      </span>
      {travelers.map((t) => (
        <button
          key={t.id}
          type="button"
          className={t.id === value ? 'me on' : 'me'}
          aria-pressed={t.id === value}
          onClick={() => onChange(t.id)}
        >
          {t.name}
        </button>
      ))}
    </div>
  );
}
