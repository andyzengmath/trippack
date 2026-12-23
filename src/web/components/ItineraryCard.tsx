import { BedDouble, Car, Mail, MapPin, Plane, Plus, Ticket, TrainFront } from 'lucide-react';
import { Link } from 'react-router';
import type { ItineraryItem, ItineraryType } from '../../shared/types';
import { localDateTime } from '../lib/format';
import { stayDates } from '../lib/stays';
import HotelPhoto from './HotelPhoto';

const TYPE_ICON = { flight: Plane, lodging: BedDouble, car: Car, train: TrainFront, ticket: Ticket, other: MapPin } as const;
export const ITINERARY_TYPE_LABEL: Record<ItineraryType, string> = {
  flight: '航班',
  lodging: '住宿',
  car: '租车',
  train: '火车',
  ticket: '门票',
  other: '其他',
};

const isRoute = (i: ItineraryItem) => (i.type === 'flight' || i.type === 'train') && i.fromPlace && i.toPlace;

export function itineraryTitle(i: ItineraryItem): string {
  if (isRoute(i)) return `${i.fromPlace} → ${i.toPlace}`;
  return i.title || i.vendor || ITINERARY_TYPE_LABEL[i.type];
}

function subOf(i: ItineraryItem): string {
  const dates = stayDates(i);
  if (dates) return dates;
  const parts: string[] = [];
  if (i.startAt) parts.push(localDateTime(i.startAt, i.startTz));
  if (isRoute(i)) {
    if (i.title) parts.push(i.title);
  } else {
    const place = i.address || i.toPlace || i.fromPlace;
    if (place) parts.push(place);
  }
  return parts.join(' · ');
}

/** Itinerary in time order; a stay opens its own page, other lines open their form, the last line adds a new one. */
export default function ItineraryCard({ tripId, items }: { tripId: string; items: ItineraryItem[] }) {
  return (
    <section className="card" aria-labelledby="itinerary-title">
      <div className="card-head">
        <h2 id="itinerary-title">行程</h2>
        <span className="count">{items.length}</span>
      </div>
      {items.length === 0 ? <p className="card-empty">还没有行程项</p> : null}
      {items.map((i) => {
        const Icon = TYPE_ICON[i.type];
        const sub = subOf(i);
        return (
          <Link key={i.id} className="it-row" to={`/trips/${tripId}/${i.type === 'lodging' ? 'stays' : 'itinerary'}/${i.id}`}>
            {i.type === 'lodging' ? (
              <HotelPhoto src={i.imageUrl} alt="" className="it-photo" />
            ) : (
              <span className="it-ic">
                <Icon className="i" aria-hidden="true" />
              </span>
            )}
            <span className="it-text">
              <span className="it-title">{itineraryTitle(i)}</span>
              {sub ? <span className="it-sub">{sub}</span> : null}
            </span>
            {i.externalRef ? (
              <span className="src">
                <Mail className="i" aria-hidden="true" />
                导入
              </span>
            ) : null}
          </Link>
        );
      })}
      <Link className="it-row add-it" to={`/trips/${tripId}/itinerary/new`}>
        <span className="it-ic">
          <Plus className="i" aria-hidden="true" />
        </span>
        <span className="it-text">
          <span className="it-title">添加行程项</span>
        </span>
      </Link>
    </section>
  );
}
