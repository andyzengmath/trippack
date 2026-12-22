import { BedDouble, Car, ChevronLeft, MapPin, Plane, Ticket, TrainFront } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { TripDetail } from '../../shared/api';
import { END_TIME_BEFORE_START } from '../../shared/messages';
import { defaultHasKitchen } from '../../shared/rules';
import { isoToZonedLocal, zonedLocalToIso } from '../../shared/time';
import type { ItineraryItem, ItineraryType } from '../../shared/types';
import { ApiError, useApi } from '../api/client';
import CountrySelect from '../components/CountrySelect';
import { ITINERARY_TYPE_LABEL, itineraryTitle } from '../components/ItineraryCard';
import TimeZoneSelect, { deviceTimeZone } from '../components/TimeZoneSelect';
import Toggle from '../components/Toggle';
import { useUndo } from '../lib/undo';
import { focusFirstInvalid } from '../lib/focus';
import { publishTrip, useTrip } from '../lib/useTrip';
import { TripLoadError } from './TripPage';

const TYPES: [ItineraryType, typeof Plane][] = [
  ['flight', Plane],
  ['lodging', BedDouble],
  ['car', Car],
  ['train', TrainFront],
  ['ticket', Ticket],
  ['other', MapPin],
];

/** Labels for the start / end time of each type. */
const TIME_LABELS: Record<ItineraryType, [string, string | null]> = {
  flight: ['起飞', '到达'],
  lodging: ['入住', '退房'],
  car: ['取车', '还车'],
  train: ['', null],
  ticket: ['', null],
  other: ['', null],
};

interface Form {
  type: ItineraryType;
  title: string;
  vendor: string;
  address: string;
  fromPlace: string;
  toPlace: string;
  fromCountry: string;
  toCountry: string;
  startLocal: string;
  startTz: string;
  endLocal: string;
  endTz: string;
  /** null = follow defaultHasKitchen(vendor, title) */
  hasKitchen: boolean | null;
  confirmation: string;
  note: string;
}

const toLocal = (iso: string | null, tz: string | null) => (iso ? (tz ? isoToZonedLocal(iso, tz) : iso.slice(0, 16)) : '');

function formFromItem(i: ItineraryItem, device: string): Form {
  return {
    type: i.type,
    title: i.title,
    vendor: i.vendor,
    address: i.address,
    fromPlace: i.fromPlace,
    toPlace: i.toPlace,
    fromCountry: i.fromCountry ?? '',
    toCountry: i.toCountry ?? '',
    startLocal: toLocal(i.startAt, i.startTz),
    startTz: i.startTz ?? (i.startAt ? '' : device),
    endLocal: toLocal(i.endAt, i.endTz),
    endTz: i.endTz ?? (i.endAt ? '' : device),
    hasKitchen: i.hasKitchen,
    confirmation: i.confirmation,
    note: i.note,
  };
}

function emptyForm(type: ItineraryType, d: TripDetail, device: string): Form {
  return {
    type,
    title: '',
    vendor: '',
    address: '',
    fromPlace: '',
    toPlace: '',
    fromCountry: d.trip.homeCountry,
    toCountry: d.trip.destinations[0]?.country ?? d.trip.homeCountry,
    startLocal: '',
    startTz: device,
    endLocal: '',
    endTz: device,
    hasKitchen: null,
    confirmation: '',
    note: '',
  };
}

/** The ItineraryInput that recreates an item exactly (used by undo). */
export const inputOf = (i: ItineraryItem) => ({
  type: i.type,
  title: i.title,
  startAt: i.startAt,
  endAt: i.endAt,
  startTz: i.startTz,
  endTz: i.endTz,
  fromPlace: i.fromPlace,
  toPlace: i.toPlace,
  fromCountry: i.fromCountry,
  toCountry: i.toCountry,
  address: i.address,
  vendor: i.vendor,
  confirmation: i.confirmation,
  hasKitchen: i.hasKitchen,
  note: i.note,
  externalRef: i.externalRef,
});

function Text({ label, value, onChange, placeholder }: { label: string; value: string; onChange(v: string): void; placeholder?: string }) {
  const id = useId();
  return (
    <div className="field-row">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <input id={id} className="field" value={value} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function TimeField(props: {
  label: string;
  local: string;
  tz: string;
  onLocal(v: string): void;
  onTz(v: string): void;
  error?: string;
}) {
  const id = useId();
  const time = props.label ? `${props.label}时间` : '时间';
  const zone = props.label ? `${props.label}时区` : '时区';
  return (
    <div className="field-row">
      <div className="time-pair">
        <div className="field-row">
          <label htmlFor={`${id}-t`} className="field-label">
            {time}
          </label>
          <input
            id={`${id}-t`}
            type="datetime-local"
            className="field"
            value={props.local}
            aria-invalid={props.error ? true : undefined}
            aria-describedby={props.error ? `${id}-error` : undefined}
            onChange={(e) => props.onLocal(e.target.value)}
          />
        </div>
        <div className="field-row">
          <label htmlFor={`${id}-z`} className="field-label">
            {zone}
          </label>
          <TimeZoneSelect id={`${id}-z`} value={props.tz} onChange={props.onTz} />
        </div>
      </div>
      {props.error ? (
        <p className="field-error" id={`${id}-error`}>
          {props.error}
        </p>
      ) : null}
    </div>
  );
}

function Countries({ form, set }: { form: Form; set(patch: Partial<Form>): void }) {
  const id = useId();
  return (
    <div className="date-row">
      <div className="field-row">
        <label htmlFor={`${id}-from`} className="field-label">
          出发国家
        </label>
        <CountrySelect id={`${id}-from`} value={form.fromCountry} onChange={(fromCountry) => set({ fromCountry })} />
      </div>
      <div className="field-row">
        <label htmlFor={`${id}-to`} className="field-label">
          到达国家
        </label>
        <CountrySelect id={`${id}-to`} value={form.toCountry} onChange={(toCountry) => set({ toCountry })} />
      </div>
    </div>
  );
}

/** `/trips/:id/itinerary/new` and `/trips/:id/itinerary/:itemId`. */
export default function ItineraryFormPage() {
  const { id = '', itemId } = useParams();
  const { detail, error, refresh } = useTrip(id);
  if (!detail) {
    if (error) return <TripLoadError error={error} onRetry={() => void refresh()} />;
    return <main data-theme="default" className="min-h-dvh bg-bg" />;
  }
  const item = itemId ? detail.itinerary.find((i) => i.id === itemId) : undefined;
  if (itemId && !item) {
    return (
      <main data-theme={detail.theme} data-ready="" className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
        <div>
          <h1 className="text-[22px] font-bold">找不到这个行程项</h1>
          <Link to={`/trips/${id}`} className="btn btn-primary mt-6">
            回到行程
          </Link>
        </div>
      </main>
    );
  }
  return <ItineraryForm key={itemId ?? 'new'} detail={detail} item={item} />;
}

function ItineraryForm({ detail, item }: { detail: TripDetail; item?: ItineraryItem }) {
  const api = useApi();
  const navigate = useNavigate();
  const { show } = useUndo();
  const [params] = useSearchParams();
  const tripId = detail.trip.id;
  const [form, setForm] = useState<Form>(() => {
    const device = deviceTimeZone();
    if (item) return formFromItem(item, device);
    const asked = params.get('type') as ItineraryType | null;
    return emptyForm(asked && asked in ITINERARY_TYPE_LABEL ? asked : 'flight', detail, device);
  });
  const [errors, setErrors] = useState<{ start?: string; end?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const back = () => navigate(`/trips/${tripId}`, { replace: true });
  const [startLabel, endLabel] = TIME_LABELS[form.type];
  const original = item ? formFromItem(item, '') : null;

  /** ISO with offset; an item whose zone was never known keeps its original time until the time is changed. */
  function iso(local: string, tz: string, which: 'start' | 'end'): string | null | Error {
    if (!local) return null;
    if (tz) return zonedLocalToIso(local, tz);
    const before = which === 'start' ? item?.startAt : item?.endAt;
    const beforeLocal = which === 'start' ? original?.startLocal : original?.endLocal;
    if (before && local === beforeLocal) return before;
    return new Error('选一下时区');
  }

  async function save() {
    const hasEnd = endLabel !== null;
    const startAt = iso(form.startLocal, form.startTz, 'start');
    const endAt = hasEnd ? iso(form.endLocal, form.endTz, 'end') : null;
    const next: typeof errors = {};
    if (startAt instanceof Error) next.start = startAt.message;
    if (endAt instanceof Error) next.end = endAt.message;
    if (!next.start && !next.end && typeof startAt === 'string' && typeof endAt === 'string' && Date.parse(endAt) < Date.parse(startAt)) {
      next.end = END_TIME_BEFORE_START;
    }
    setErrors(next);
    if (next.start || next.end) {
      focusFirstInvalid();
      return;
    }

    const t = form.type;
    const body = {
      type: t,
      title: t === 'car' ? '' : form.title.trim(),
      vendor: t === 'lodging' || t === 'car' ? form.vendor.trim() : '',
      address: t === 'lodging' || t === 'train' || t === 'ticket' || t === 'other' ? form.address.trim() : '',
      fromPlace: t === 'flight' || t === 'car' ? form.fromPlace.trim() : '',
      toPlace: t === 'flight' ? form.toPlace.trim() : '',
      fromCountry: t === 'flight' && form.fromCountry ? form.fromCountry : null,
      toCountry: t === 'flight' && form.toCountry ? form.toCountry : null,
      startAt: startAt as string | null,
      startTz: startAt ? form.startTz || item?.startTz || null : null,
      endAt: endAt as string | null,
      endTz: endAt ? form.endTz || item?.endTz || null : null,
      hasKitchen: t === 'lodging' ? form.hasKitchen : null,
      confirmation: t === 'flight' || t === 'lodging' || t === 'car' ? form.confirmation.trim() : '',
      note: form.note.trim(),
    };
    setBusy(true);
    try {
      if (item) await api.patchItinerary(item.id, body);
      else await api.addItinerary(tripId, body);
      back();
    } catch (err) {
      setErrors({ form: err instanceof ApiError ? err.message : '没保存上，再试一次' });
      setBusy(false);
    }
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    try {
      await api.deleteItinerary(item.id);
    } catch (err) {
      setErrors({ form: err instanceof ApiError ? err.message : '删除没成功，再试一次' });
      setBusy(false);
      return;
    }
    back();
    show(`已删除「${itineraryTitle(item)}」`, async () => publishTrip(await api.addItinerary(tripId, inputOf(item))));
  }

  const fields: Record<ItineraryType, ReactNode> = {
    flight: (
      <>
        <Text label="航班号" value={form.title} onChange={(title) => set({ title })} placeholder="比如 UA 857" />
        <div className="date-row">
          <Text label="出发地" value={form.fromPlace} onChange={(fromPlace) => set({ fromPlace })} placeholder="JFK" />
          <Text label="到达地" value={form.toPlace} onChange={(toPlace) => set({ toPlace })} placeholder="PVG" />
        </div>
        <Countries form={form} set={set} />
      </>
    ),
    lodging: (
      <>
        <Text label="名称" value={form.title} onChange={(title) => set({ title })} placeholder="比如 Breckenridge 小木屋" />
        <Text label="商家" value={form.vendor} onChange={(vendor) => set({ vendor })} placeholder="Airbnb、Hyatt…" />
        <Text label="地址" value={form.address} onChange={(address) => set({ address })} />
      </>
    ),
    car: <Text label="公司" value={form.vendor} onChange={(vendor) => set({ vendor })} placeholder="比如 Hertz" />,
    train: <Text label="标题" value={form.title} onChange={(title) => set({ title })} />,
    ticket: <Text label="标题" value={form.title} onChange={(title) => set({ title })} />,
    other: <Text label="标题" value={form.title} onChange={(title) => set({ title })} />,
  };

  return (
    <main data-theme={detail.theme} data-ready="" className="form-page">
      <div className="form-col">
        <header className="page-head">
          <button type="button" className="icon-btn" aria-label="返回" onClick={back}>
            <ChevronLeft className="i" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1>{item ? '编辑行程项' : '添加行程项'}</h1>
            <p className="page-sub">{detail.trip.name}</p>
          </div>
        </header>
        <section className="form-card" aria-label="行程项">
          <div className="type-grid" role="radiogroup" aria-label="类型">
            {TYPES.map(([type, Icon]) => (
              <button key={type} type="button" role="radio" aria-checked={form.type === type} className="type-btn" onClick={() => set({ type })}>
                <Icon className="i" aria-hidden="true" />
                {ITINERARY_TYPE_LABEL[type]}
              </button>
            ))}
          </div>
          <div className="fields">
            {fields[form.type]}
            <TimeField
              label={startLabel}
              local={form.startLocal}
              tz={form.startTz}
              onLocal={(startLocal) => set({ startLocal, endLocal: form.endLocal || (endLabel ? startLocal : '') })}
              onTz={(startTz) => set({ startTz })}
              error={errors.start}
            />
            {endLabel !== null ? (
              <TimeField
                label={endLabel}
                local={form.endLocal}
                tz={form.endTz}
                onLocal={(endLocal) => set({ endLocal })}
                onTz={(endTz) => set({ endTz })}
                error={errors.end}
              />
            ) : null}
            {form.type === 'car' ? <Text label="地点" value={form.fromPlace} onChange={(fromPlace) => set({ fromPlace })} /> : null}
            {form.type === 'train' || form.type === 'ticket' || form.type === 'other' ? (
              <Text label="地点" value={form.address} onChange={(address) => set({ address })} />
            ) : null}
            {form.type === 'lodging' ? (
              <Toggle
                label="有厨房"
                checked={form.hasKitchen ?? defaultHasKitchen(form.vendor, form.title)}
                onCheckedChange={(hasKitchen) => set({ hasKitchen })}
              />
            ) : null}
            {form.type === 'flight' || form.type === 'lodging' || form.type === 'car' ? (
              <Text label="确认号" value={form.confirmation} onChange={(confirmation) => set({ confirmation })} />
            ) : null}
            <Text label="备注" value={form.note} onChange={(note) => set({ note })} />
          </div>
        </section>
        {errors.form ? <p className="form-message">{errors.form}</p> : null}
      </div>
      <div className="form-foot">
        {item ? (
          <button type="button" className="btn btn-quiet btn-danger" disabled={busy} onClick={() => void remove()}>
            删除
          </button>
        ) : null}
        <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => void save()}>
          保存
        </button>
      </div>
    </main>
  );
}
