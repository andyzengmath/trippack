import { useId } from 'react';
import { Link } from 'react-router';
import { localDateTime } from '../lib/format';
import { type FeaturedStay, stayMoment } from '../lib/stays';
import HotelPhoto from './HotelPhoto';
import { itineraryTitle } from './ItineraryCard';
import { CopyConfirmation, StayLinks } from './StayParts';

function statusLine({ stay, status }: FeaturedStay): string {
  switch (status.kind) {
    case 'tonight':
      return `今晚 · 第 ${status.night} 晚，共 ${status.nights} 晚`;
    case 'checkout':
      return `今天退房 · ${stayMoment(stay.endAt!, stay.endTz).time}`;
    case 'next':
      return `下一站 · ${localDateTime(stay.startAt!, stay.startTz).split(' ')[0]} 入住`;
  }
}

/** Tonight's hotel (or the next one) on top of the trip page; the whole card opens the stay page. */
export default function StayCard({ tripId, featured }: { tripId: string; featured: FeaturedStay }) {
  const { stay, status } = featured;
  const titleId = useId();
  const name = itineraryTitle(stay);
  const checkIn = localDateTime(stay.startAt!, stay.startTz);
  const checkOut = localDateTime(stay.endAt!, stay.endTz);

  return (
    <section className="card stay-card" aria-labelledby={titleId}>
      <div className="stay-hero">
        <HotelPhoto src={stay.imageUrl} alt={name} className={stay.imageUrl ? 'stay-card-photo' : 'stay-card-photo empty'} />
        <Link className="stay-cap" to={`/trips/${tripId}/stays/${stay.id}`}>
          <span className="stay-status">{statusLine(featured)}</span>
          <h2 id={titleId}>{name}</h2>
        </Link>
      </div>
      <div className="stay-body">
        <div className="stay-facts">
          <span>{status.kind === 'next' ? `入住 ${checkIn}` : `退房 ${checkOut}`}</span>
          {stay.confirmation ? <CopyConfirmation value={stay.confirmation} full /> : null}
        </div>
        <StayLinks stay={stay} />
      </div>
    </section>
  );
}
