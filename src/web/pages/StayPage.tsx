import { ChevronLeft } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import HotelPhoto from '../components/HotelPhoto';
import { itineraryTitle } from '../components/ItineraryCard';
import { CopyConfirmation, StayLinks } from '../components/StayParts';
import { nightsOf, stayMoment } from '../lib/stays';
import { useTrip } from '../lib/useTrip';
import { TripLoadError } from './TripPage';

function Moment({ label, iso, tz }: { label: string; iso: string; tz: string | null }) {
  const { day, time } = stayMoment(iso, tz);
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {day} <b>{time}</b>
      </dd>
    </div>
  );
}

/** `/trips/:id/stays/:itemId`: one hotel stay, the way a hotel's own app shows it. */
export default function StayPage() {
  const { id = '', itemId } = useParams();
  const navigate = useNavigate();
  const { detail, error, refresh } = useTrip(id);
  if (!detail) {
    if (error) return <TripLoadError error={error} onRetry={() => void refresh()} />;
    return <main data-theme="default" className="min-h-dvh bg-bg" />;
  }
  const stay = detail.itinerary.find((i) => i.id === itemId && i.type === 'lodging');
  if (!stay) {
    return (
      <main data-theme={detail.theme} data-ready="" className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
        <div>
          <h1 className="text-[22px] font-bold">找不到这个住宿</h1>
          <Link to={`/trips/${id}`} className="btn btn-primary mt-6">
            回到行程
          </Link>
        </div>
      </main>
    );
  }

  const name = itineraryTitle(stay);
  const nights = nightsOf(stay);
  const booked = [nights ? `${nights} 晚` : '', stay.vendor === name ? '' : stay.vendor].filter(Boolean).join(' · ');
  return (
    <main data-theme={detail.theme} data-ready="" className="stay-page min-h-dvh bg-bg">
      <div className="stay-cols">
        <div className="stay-top">
          <HotelPhoto src={stay.imageUrl} alt={name} className="stay-page-photo" eager />
          <div className="stay-bar">
            <button type="button" className="icon-btn" aria-label="返回" onClick={() => navigate(`/trips/${id}`)}>
              <ChevronLeft className="i" aria-hidden="true" />
            </button>
            {/* Replaces this page in the history; saving comes back here, so 返回 never lands on the form. */}
            <Link className="stay-edit" to={`/trips/${id}/itinerary/${stay.id}`} replace>
              编辑
            </Link>
          </div>
        </div>
        <div className="stay-info">
          <h1>{name}</h1>
          {stay.address ? <p className="stay-address">{stay.address}</p> : null}
          {stay.startAt || stay.endAt ? (
            <dl className="stay-times">
              {stay.startAt ? <Moment label="入住" iso={stay.startAt} tz={stay.startTz} /> : null}
              {stay.endAt ? <Moment label="退房" iso={stay.endAt} tz={stay.endTz} /> : null}
            </dl>
          ) : null}
          {booked ? <p className="stay-booked">{booked}</p> : null}
          {stay.confirmation ? (
            <p className="stay-confirmation">
              <span>
                确认号 <b>{stay.confirmation}</b>
              </span>
              <CopyConfirmation value={stay.confirmation} />
            </p>
          ) : null}
          <StayLinks stay={stay} />
          {stay.note ? (
            <div className="stay-note">
              <h2>备注</h2>
              <p>{stay.note}</p>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
