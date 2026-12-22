import { useState } from 'react';
import { isValidTimeZone } from '../../shared/time';

const COMMON: [string, string][] = [
  ['America/New_York', '纽约'],
  ['America/Chicago', '芝加哥'],
  ['America/Denver', '丹佛'],
  ['America/Los_Angeles', '洛杉矶'],
  ['America/Phoenix', '凤凰城'],
  ['Pacific/Honolulu', '檀香山'],
  ['Asia/Shanghai', '北京 / 上海'],
  ['Asia/Tokyo', '东京'],
  ['Asia/Hong_Kong', '香港'],
  ['Europe/London', '伦敦'],
  ['Europe/Paris', '巴黎'],
];
const OTHER = '__other__';

export const deviceTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
const nameOf = (tz: string) => COMMON.find(([z]) => z === tz)?.[1] ?? tz;

/** The device's zone first, then common zones, then "其他…" for any IANA name. '' means not chosen yet. */
export default function TimeZoneSelect({
  value,
  onChange,
  id,
  label,
}: {
  value: string;
  onChange(tz: string): void;
  id?: string;
  label?: string;
}) {
  const [custom, setCustom] = useState<string | null>(null);
  const device = deviceTimeZone();
  const options: [string, string][] = [[device, `本机（${nameOf(device)}）`], ...COMMON.filter(([tz]) => tz !== device)];
  if (value && !options.some(([tz]) => tz === value)) options.push([value, value]);
  return (
    <div className="tz-select">
      <select
        id={id}
        aria-label={label}
        className="field"
        value={custom === null ? value : OTHER}
        onChange={(e) => {
          if (e.target.value === OTHER) setCustom('');
          else {
            setCustom(null);
            onChange(e.target.value);
          }
        }}
      >
        {value === '' && custom === null ? <option value="">选时区</option> : null}
        {options.map(([tz, name]) => (
          <option key={tz} value={tz}>
            {name}
          </option>
        ))}
        <option value={OTHER}>其他…</option>
      </select>
      {custom === null ? null : (
        <div className="mt-2">
          <input
            className="field"
            aria-label={label ? `${label}名称` : '时区名称'}
            placeholder="比如 Europe/Berlin"
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            value={custom}
            onChange={(e) => {
              const tz = e.target.value.trim();
              setCustom(e.target.value);
              if (tz.includes('/') && isValidTimeZone(tz)) onChange(tz);
            }}
          />
          {custom.trim() && !(custom.includes('/') && isValidTimeZone(custom.trim())) ? (
            <p className="field-error">认不出这个时区</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
