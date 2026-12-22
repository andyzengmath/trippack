import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { END_BEFORE_START } from '../../shared/messages';
import type { Destination } from '../../shared/types';
import ChipsInput from './ChipsInput';
import CountrySelect from './CountrySelect';

export const TAG_PRESETS = ['滑雪', '工作', '自驾', '火锅', '国家公园'];
const MAX_DESTINATIONS = 10;

export interface TripBasics {
  name: string;
  startDate: string;
  endDate: string;
  destinations: Destination[];
  tags: string[];
}

export const dateError = (b: Pick<TripBasics, 'startDate' | 'endDate'>): string | null =>
  b.startDate && b.endDate && b.endDate < b.startDate ? END_BEFORE_START : null;

export const basicsValid = (b: TripBasics): boolean =>
  b.name.trim() !== '' && b.startDate !== '' && b.endDate !== '' && dateError(b) === null;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="field-row">
      <span className="field-label">{title}</span>
      {children}
    </div>
  );
}

/** Name, dates, destinations and tags: shared by the new-trip flow and the edit page. */
export default function TripBasicsFields({
  value,
  onChange,
  idPrefix,
  homeCountry,
}: {
  value: TripBasics;
  onChange(value: TripBasics): void;
  idPrefix: string;
  homeCountry: string;
}) {
  const error = dateError(value);
  const setDest = (i: number, d: Destination) =>
    onChange({ ...value, destinations: value.destinations.map((x, j) => (j === i ? d : x)) });
  return (
    <div className="fields">
      <div className="field-row">
        <label htmlFor={`${idPrefix}-name`} className="field-label">
          名称
        </label>
        <input
          id={`${idPrefix}-name`}
          className="field"
          placeholder="比如 Colorado 滑雪"
          value={value.name}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
      </div>
      <div>
        <div className="date-row">
          <div className="field-row">
            <label htmlFor={`${idPrefix}-start`} className="field-label">
              出发
            </label>
            <input
              id={`${idPrefix}-start`}
              type="date"
              className="field"
              value={value.startDate}
              onChange={(e) => {
                const start = e.target.value;
                // The end date follows the start until it has been set to something else.
                const followEnd = !value.endDate || value.endDate === value.startDate;
                onChange({ ...value, startDate: start, endDate: followEnd ? start : value.endDate });
              }}
            />
          </div>
          <div className="field-row">
            <label htmlFor={`${idPrefix}-end`} className="field-label">
              结束
            </label>
            <input
              id={`${idPrefix}-end`}
              type="date"
              className="field"
              value={value.endDate}
              min={value.startDate || undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${idPrefix}-date-error` : undefined}
              onChange={(e) => onChange({ ...value, endDate: e.target.value })}
            />
          </div>
        </div>
        {error ? (
          <p className="field-error" id={`${idPrefix}-date-error`}>
            {error}
          </p>
        ) : null}
      </div>
      <Section title="目的地">
        <div className="dest-list">
          {value.destinations.map((d, i) => (
            <div className="dest-row" key={i}>
              <input
                className="field"
                aria-label={`目的地 ${i + 1} 城市`}
                placeholder="城市"
                value={d.city}
                maxLength={60}
                autoComplete="off"
                onChange={(e) => setDest(i, { ...d, city: e.target.value })}
              />
              <CountrySelect value={d.country} onChange={(country) => setDest(i, { ...d, country })} label={`目的地 ${i + 1} 国家`} />
              {value.destinations.length > 1 ? (
                <button
                  type="button"
                  className="icon-btn plain"
                  aria-label={`删掉目的地 ${i + 1}`}
                  onClick={() => onChange({ ...value, destinations: value.destinations.filter((_, j) => j !== i) })}
                >
                  <X className="i" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ))}
          {value.destinations.length < MAX_DESTINATIONS ? (
            <button
              type="button"
              className="btn btn-quiet self-start"
              onClick={() => onChange({ ...value, destinations: [...value.destinations, { city: '', country: homeCountry }] })}
            >
              再加一个
            </button>
          ) : null}
        </div>
      </Section>
      <Section title="标签">
        <ChipsInput value={value.tags} onChange={(tags) => onChange({ ...value, tags })} presets={TAG_PRESETS} label="标签" placeholder="自己写一个" />
      </Section>
    </div>
  );
}
