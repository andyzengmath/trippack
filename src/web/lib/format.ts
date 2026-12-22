import { isoToZonedLocal } from '../../shared/time';

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

/** "2/13 08:00" in the event's own time zone (or the wall time written in the ISO string). */
export function localDateTime(iso: string, tz: string | null): string {
  let local = iso;
  if (tz) {
    try {
      local = isoToZonedLocal(iso, tz);
    } catch {
      local = iso;
    }
  }
  const m = LOCAL.exec(local);
  return m ? `${Number(m[2])}/${Number(m[3])} ${m[4]}:${m[5]}` : '';
}

/** "2/23" from YYYY-MM-DD. */
export function monthDay(date: string): string {
  const [, m, d] = date.split('-');
  return `${Number(m)}/${Number(d)}`;
}
