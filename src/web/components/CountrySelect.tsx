import { useState } from 'react';
import { countryName } from '../../shared/rules';

const COMMON = ['US', 'CN', 'JP', 'CA', 'KR', 'MX', 'GB', 'FR', 'DE', 'IT', 'ES', 'TH', 'SG', 'AU', 'NZ'];
const OTHER = '__other__';

const recognized = (code: string) => /^[A-Z]{2}$/.test(code) && countryName(code) !== code;

/** Common countries by Chinese name, then "其他…" for any ISO code that Intl recognises. */
export default function CountrySelect({
  value,
  onChange,
  id,
  label,
}: {
  value: string;
  onChange(code: string): void;
  id?: string;
  label?: string;
}) {
  const [custom, setCustom] = useState<string | null>(null);
  const options = !value || COMMON.includes(value) ? COMMON : [...COMMON, value];
  return (
    <div className="country-select">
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
        {options.map((c) => (
          <option key={c} value={c}>
            {countryName(c)}
          </option>
        ))}
        <option value={OTHER}>其他…</option>
      </select>
      {custom === null ? null : (
        <div className="mt-2">
          <input
            className="field"
            aria-label={label ? `${label}代码` : '国家代码'}
            placeholder="两个字母，比如 IS"
            maxLength={2}
            autoCapitalize="characters"
            autoComplete="off"
            value={custom}
            onChange={(e) => {
              const code = e.target.value.toUpperCase();
              setCustom(code);
              if (recognized(code)) onChange(code);
            }}
          />
          {custom.length === 2 && !recognized(custom) ? <p className="field-error">认不出这个代码</p> : null}
          {recognized(custom) ? <p className="field-hint mt-1">{countryName(custom)}</p> : null}
        </div>
      )}
    </div>
  );
}
