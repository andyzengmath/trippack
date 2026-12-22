import { useState } from 'react';
import { normalizeName } from '../../shared/categories';

/** Toggle chips: presets plus anything typed in; a custom chip switched off disappears. */
export default function ChipsInput({
  value,
  onChange,
  presets = [],
  label,
  placeholder,
}: {
  value: string[];
  onChange(value: string[]): void;
  presets?: string[];
  label: string;
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const chips = [...presets, ...value.filter((v) => !presets.includes(v))];
  const toggle = (chip: string) => onChange(value.includes(chip) ? value.filter((v) => v !== chip) : [...value, chip]);
  const add = () => {
    const t = text.trim();
    if (!t) return;
    if (!value.some((v) => normalizeName(v) === normalizeName(t))) {
      const preset = presets.find((p) => normalizeName(p) === normalizeName(t));
      onChange([...value, preset ?? t]);
    }
    setText('');
  };
  return (
    <div className="chips-input">
      <div className="chips" role="group" aria-label={label}>
        {chips.map((chip) => (
          <button key={chip} type="button" className="chip" aria-pressed={value.includes(chip)} onClick={() => toggle(chip)}>
            {chip}
          </button>
        ))}
      </div>
      <div className="add-row">
        <input
          className="field"
          aria-label={`添加${label}`}
          placeholder={placeholder}
          value={text}
          maxLength={20}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn btn-quiet" onClick={add} disabled={!text.trim()}>
          加上
        </button>
      </div>
    </div>
  );
}
