import { ChevronLeft, House, PencilLine, Plane, Snowflake } from 'lucide-react';
import type { TripDetail } from '../../shared/api';
import { formatDateRange } from '../../shared/quantity';
import { countryName } from '../../shared/rules';
import { THEME_LABEL } from '../../shared/themes';
import type { ItineraryItem } from '../../shared/types';
import { localDateTime } from '../lib/format';
import Avatar from './Avatar';

const EYEBROW_ICON = { ski: Snowflake, home: House, default: Plane } as const;

const airportCode = (place: string | undefined) => {
  const s = place?.trim() ?? '';
  return /^[A-Za-z]{3}$/.test(s) ? s.toUpperCase() : null;
};

const firstFlight = (items: ItineraryItem[]) =>
  items
    .filter((i) => i.type === 'flight')
    .sort((a, b) => (a.startAt ? Date.parse(a.startAt) : Infinity) - (b.startAt ? Date.parse(b.startAt) : Infinity))[0];

function Ridge() {
  return (
    <svg className="ridge" viewBox="0 0 390 110" preserveAspectRatio="none" aria-hidden="true">
      <polygon fill="var(--m1)" points="0,110 0,70 40,52 80,66 130,28 170,58 210,40 250,62 300,22 350,56 390,44 390,110" />
      <polygon fill="var(--snow)" points="130,28 111.6,42 118,39.5 124,44 131,39 138,44 148.7,42" />
      <polygon fill="var(--snow)" points="300,22 282.5,36 289,33.5 295,38 302,33 309,38 320.6,36" />
      <polygon fill="var(--snow)" points="210,40 192.2,48 198,46.5 204,50 210,46 217,50 224.5,48" />
      <polygon fill="var(--m2)" points="0,110 0,88 60,66 110,84 160,58 220,86 270,64 330,90 390,72 390,110" />
      <rect x="0" y="104" width="390" height="6" fill="var(--bg)" />
    </svg>
  );
}

/** Trip header in the trip's theme: snowy ridge (ski), boarding pass (home) or a plain gradient. */
export default function TripHero({ detail, onBack, onEdit }: { detail: TripDetail; onBack(): void; onEdit(): void }) {
  const { trip, theme, days, travelers } = detail;
  const dateLabel = formatDateRange(trip.startDate, trip.endDate, new Date().getFullYear());
  const people = `${travelers.length} 人`;
  const Icon = EYEBROW_ICON[theme];
  const eyebrow = (
    <span className="eyebrow">
      <Icon className="i" aria-hidden="true" />
      {THEME_LABEL[theme]}
    </span>
  );
  const top = (
    <div className="hero-top">
      <button type="button" className="icon-btn" aria-label="返回" onClick={onBack}>
        <ChevronLeft className="i" aria-hidden="true" />
      </button>
      <button type="button" className="icon-btn" aria-label="编辑行程" onClick={onEdit}>
        <PencilLine className="i" aria-hidden="true" />
      </button>
    </div>
  );

  if (theme === 'home') {
    const flight = firstFlight(detail.itinerary);
    const dest = trip.destinations[0];
    const fromCode = airportCode(flight?.fromPlace);
    const toCode = airportCode(flight?.toPlace);
    const from = fromCode ?? countryName(trip.homeCountry);
    const to = toCode ?? (dest ? dest.city || countryName(dest.country) : '');
    return (
      <header className="hero hero-home">
        {top}
        <div className="pass">
          <div className="pass-head">
            {eyebrow}
            <span>
              {dateLabel} · {days} 天
            </span>
          </div>
          <div className="route">
            <div>
              <div className={fromCode ? 'code' : 'code small'}>{from}</div>
              {flight?.startAt ? <div className="city">{localDateTime(flight.startAt, flight.startTz)}</div> : null}
            </div>
            <div className="flight" aria-hidden="true">
              <span className="dash" />
              <Plane className="i" />
              <span className="dash" />
            </div>
            <div className="end">
              <div className={toCode ? 'code' : 'code small'}>{to}</div>
              {flight?.endAt ? <div className="city">{localDateTime(flight.endAt, flight.endTz)}</div> : null}
            </div>
          </div>
          <div className="perf" />
          <div className="pass-foot">
            <h1 className="pass-title">{trip.name}</h1>
            <span aria-hidden="true">·</span>
            <span>{people}</span>
          </div>
          <div className="stamp" aria-hidden="true">
            回家
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className={`hero hero-${theme}`}>
      {top}
      <div className="hero-body">
        {eyebrow}
        <h1>{trip.name}</h1>
        <div className="meta">
          {dateLabel} · {days} 天 · {people}
        </div>
        <div className="people">
          <span className="avs">
            {travelers.map((t, i) => (
              <Avatar key={t.id} name={t.name} index={i} />
            ))}
          </span>
        </div>
      </div>
      {theme === 'ski' ? <Ridge /> : null}
    </header>
  );
}
