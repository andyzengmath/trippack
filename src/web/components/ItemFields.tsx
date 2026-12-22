import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { defaultNoReturn } from '../../shared/categories';
import type { Kind, Per, Phase, Qty, Visibility } from '../../shared/types';
import Toggle from './Toggle';

export interface ItemDraft {
  name: string;
  category: string;
  kind: Kind;
  /** null = the module's default (module items only) */
  per: Per | null;
  /** null = the module's default (module items only) */
  visibility: Visibility | null;
  qty: Qty;
  phase: Phase;
  /** null = follow the category's default until the person changes it. */
  noReturn: boolean | null;
  note: string;
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange(value: T): void;
}) {
  const labelId = useId();
  return (
    <div className="field-row">
      <span className="field-label" id={labelId}>
        {label}
      </span>
      <div className="seg" role="radiogroup" aria-labelledby={labelId}>
        {options.map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={v === value} className="seg-btn" onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function QtyField({ qty, onChange }: { qty: Qty; onChange(q: Qty): void }) {
  const labelId = useId();
  const perDay = qty.type === 'per_day';
  const value = perDay ? qty.k : qty.n;
  const [min, max] = perDay ? [-30, 30] : [1, 99];
  const set = (v: number) => {
    const clamped = Math.min(max, Math.max(min, v));
    onChange(perDay ? { type: 'per_day', k: clamped } : { type: 'fixed', n: clamped });
  };
  const text = perDay ? (qty.k < 0 ? `天数 − ${-qty.k}` : `天数 + ${qty.k}`) : String(qty.n);
  return (
    <div className="field-row">
      <span className="field-label" id={labelId}>
        数量
      </span>
      <div className="qty-row" role="group" aria-labelledby={labelId}>
        <div className="seg" role="radiogroup" aria-label="数量怎么算">
          <button
            type="button"
            role="radio"
            aria-checked={!perDay}
            className="seg-btn"
            onClick={() => perDay && onChange({ type: 'fixed', n: 1 })}
          >
            固定
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={perDay}
            className="seg-btn"
            onClick={() => !perDay && onChange({ type: 'per_day', k: 0 })}
          >
            按天数
          </button>
        </div>
        <div className="stepper">
          <button type="button" aria-label="少一个" onClick={() => set(value - 1)} disabled={value <= min}>
            <Minus className="i" aria-hidden="true" />
          </button>
          <output aria-live="polite">{text}</output>
          <button type="button" aria-label="多一个" onClick={() => set(value + 1)} disabled={value >= max}>
            <Plus className="i" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

const PER_LABEL: Record<Per, string> = { each: '每人', group: '全队' };
const VISIBILITY_LABEL: Record<Visibility, string> = { private: '私人', public: '公开' };
const INHERIT = 'inherit';

/**
 * The item form shared by trip items and module items. With `inherit` (a module's defaults), 份数, 可见 and
 * 带回 also offer "跟随默认", stored as null.
 */
export default function ItemFields({
  value,
  onChange,
  categories,
  nameError,
  inherit,
  autoFocusName = false,
}: {
  value: ItemDraft;
  onChange(value: ItemDraft): void;
  categories: string[];
  nameError?: string;
  inherit?: { per: Per; visibility: Visibility };
  /** Focus 名称 when the form appears (opened from quick add's 更多设置). */
  autoFocusName?: boolean;
}) {
  const id = useId();
  const set = <K extends keyof ItemDraft>(key: K, v: ItemDraft[K]) => onChange({ ...value, [key]: v });
  const options = categories.includes(value.category) ? categories : [...categories, value.category];
  return (
    <div className="fields">
      <div className="field-row">
        <label htmlFor={`${id}-name`} className="field-label">
          名称
        </label>
        <input
          id={`${id}-name`}
          className="field"
          value={value.name}
          onChange={(e) => set('name', e.target.value)}
          maxLength={60}
          autoFocus={autoFocusName}
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? `${id}-name-error` : undefined}
        />
        {nameError ? (
          <p className="field-error" id={`${id}-name-error`}>
            {nameError}
          </p>
        ) : null}
      </div>
      <div className="field-row">
        <label htmlFor={`${id}-category`} className="field-label">
          类别
        </label>
        <select id={`${id}-category`} className="field" value={value.category} onChange={(e) => set('category', e.target.value)}>
          {options.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <Segmented label="种类" value={value.kind} options={[['pack', '装'], ['todo', '做']] as const} onChange={(v) => set('kind', v)} />
      {inherit ? (
        <>
          <Segmented<Per | typeof INHERIT>
            label="份数"
            value={value.per ?? INHERIT}
            options={[[INHERIT, `跟随默认（${PER_LABEL[inherit.per]}）`], ['each', '每人'], ['group', '全队']]}
            onChange={(v) => set('per', v === INHERIT ? null : v)}
          />
          <Segmented<Visibility | typeof INHERIT>
            label="可见"
            value={value.visibility ?? INHERIT}
            options={[[INHERIT, `跟随默认（${VISIBILITY_LABEL[inherit.visibility]}）`], ['private', '私人'], ['public', '公开']]}
            onChange={(v) => set('visibility', v === INHERIT ? null : v)}
          />
        </>
      ) : (
        <>
          <Segmented<Per>
            label="份数"
            value={value.per ?? 'each'}
            options={[['each', '每人'], ['group', '全队']]}
            onChange={(v) => set('per', v)}
          />
          <Segmented<Visibility>
            label="可见"
            value={value.visibility ?? 'private'}
            options={[['private', '私人'], ['public', '公开']]}
            onChange={(v) => set('visibility', v)}
          />
        </>
      )}
      <QtyField qty={value.qty} onChange={(q) => set('qty', q)} />
      <Segmented label="阶段" value={value.phase} options={[['outbound', '出发'], ['return', '回程']] as const} onChange={(v) => set('phase', v)} />
      {inherit ? (
        <Segmented<'inherit' | 'back' | 'gone'>
          label="带回"
          value={value.noReturn === null ? INHERIT : value.noReturn ? 'gone' : 'back'}
          options={[
            [INHERIT, `跟随默认（${defaultNoReturn(value.category) ? '不带回' : '带回'}）`],
            ['back', '带回'],
            ['gone', '不带回'],
          ]}
          onChange={(v) => set('noReturn', v === INHERIT ? null : v === 'gone')}
        />
      ) : (
        <div className="field-switch">
          <Toggle checked={value.noReturn ?? defaultNoReturn(value.category)} onCheckedChange={(v) => set('noReturn', v)} label="不带回" />
          <span className="field-hint">吃掉、用完或送掉的，不进退房检查</span>
        </div>
      )}
      <div className="field-row">
        <label htmlFor={`${id}-note`} className="field-label">
          备注
        </label>
        <input id={`${id}-note`} className="field" value={value.note} onChange={(e) => set('note', e.target.value)} maxLength={200} autoComplete="off" />
      </div>
    </div>
  );
}
