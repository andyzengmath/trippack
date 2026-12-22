import { House, Plane, Plus, Snowflake } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { TripSummary } from '../../shared/api';
import { formatDateRange } from '../../shared/quantity';
import { countryName } from '../../shared/rules';
import { ApiError, useApi } from '../api/client';
import { useRefreshListener } from '../lib/refresh';

const THEME_ICON = { ski: Snowflake, home: House, default: Plane } as const;
const DAY_MS = 86_400_000;

/** The device's local date as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

function status(t: TripSummary, today: string): { text: string; tone: 'soon' | 'now' | 'done' } {
  if (t.endDate < today) return { text: '已结束', tone: 'done' };
  if (t.startDate <= today) return { text: '进行中', tone: 'now' };
  return { text: `还有 ${Math.round((utc(t.startDate) - utc(today)) / DAY_MS)} 天`, tone: 'soon' };
}

function TripCard({ trip, today, year }: { trip: TripSummary; today: string; year: number }) {
  const Icon = THEME_ICON[trip.theme];
  const s = status(trip, today);
  const places = trip.destinations
    .map((d) => d.city.trim() || countryName(d.country))
    .filter(Boolean)
    .join('、');
  return (
    <Link to={`/trips/${trip.id}`} className="trip-card" data-theme={trip.theme}>
      <span className="trip-card-ic" aria-hidden="true">
        <Icon className="i" />
      </span>
      <span className="trip-card-text">
        <span className="trip-card-name">{trip.name}</span>
        <span className="trip-card-meta">{`${formatDateRange(trip.startDate, trip.endDate, year)} · ${trip.travelerCount} 人`}</span>
        {places ? <span className="trip-card-places">{places}</span> : null}
      </span>
      <span className={`status ${s.tone}`}>{s.text}</span>
    </Link>
  );
}

/** `/`: upcoming trips first (soonest on top), then past ones (latest on top). */
export default function TripsPage() {
  const api = useApi();
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [error, setError] = useState('');

  /** Only the latest request may set state (and none after unmount). */
  const latest = useRef(0);

  const load = useCallback(() => {
    const request = ++latest.current;
    api.listTrips().then(
      (list) => {
        if (request !== latest.current) return;
        setTrips(list);
        setError('');
      },
      (err: unknown) => request === latest.current && setError(err instanceof ApiError ? err.message : '出错了'),
    );
  }, [api]);

  useEffect(() => {
    load();
    return () => {
      latest.current++;
    };
  }, [load]);
  useRefreshListener(load);

  const today = localToday();
  const year = new Date().getFullYear();
  const upcoming = (trips ?? []).filter((t) => t.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = (trips ?? []).filter((t) => t.endDate < today).sort((a, b) => b.startDate.localeCompare(a.startDate));

  return (
    <main data-theme="default" data-ready={trips || error ? '' : undefined} className="list-page">
      <header className="list-head">
        <h1>行程</h1>
        <Link to="/trips/new" className="btn btn-primary btn-sm">
          <Plus className="i" aria-hidden="true" />
          新建
        </Link>
      </header>
      {error ? <p className="list-note text-warn">{error}</p> : null}
      {trips && trips.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">还没有行程</p>
          <p className="empty-sub">新建一趟，清单会按行程自动生成。</p>
          <Link to="/trips/new" className="btn btn-primary">
            新建行程
          </Link>
        </div>
      ) : null}
      {upcoming.length > 0 ? (
        <section aria-labelledby="upcoming-title" className="trip-group">
          <h2 id="upcoming-title">接下来</h2>
          {upcoming.map((t) => (
            <TripCard key={t.id} trip={t} today={today} year={year} />
          ))}
        </section>
      ) : null}
      {past.length > 0 ? (
        <section aria-labelledby="past-title" className="trip-group">
          <h2 id="past-title">过去的</h2>
          {past.map((t) => (
            <TripCard key={t.id} trip={t} today={today} year={year} />
          ))}
        </section>
      ) : null}
    </main>
  );
}
