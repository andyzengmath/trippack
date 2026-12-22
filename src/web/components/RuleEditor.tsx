import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { describeRule } from '../../shared/rules';
import type { Condition, Rule } from '../../shared/types';
import CountrySelect from './CountrySelect';
import { Segmented } from './ItemFields';

type Fact = Condition['fact'];

/** Same wording as describeRule's conditions. */
const FACT_OPTIONS: [Fact, string][] = [
  ['always', '总是'],
  ['has_flight', '有航班'],
  ['international', '出国'],
  ['long_flight', '长途飞行'],
  ['has_car', '有租车'],
  ['kitchen', '住处有厨房'],
  ['country', '国家是…'],
  ['tag', '标签含…'],
  ['min_days', '天数至少…'],
];

function blank(fact: Fact): Condition {
  switch (fact) {
    case 'country':
      return { fact, value: 'US' };
    case 'tag':
      return { fact, value: '' };
    case 'min_days':
      return { fact, value: 7 };
    default:
      return { fact };
  }
}

/** Why a rule can't be saved yet, or null. */
export function ruleProblem(rule: Rule): string | null {
  for (const c of rule.conditions) {
    if (c.fact === 'tag' && !c.value.trim()) return '标签条件要填标签';
    if (c.fact === 'min_days' && (!Number.isInteger(c.value) || c.value < 1 || c.value > 365)) return '天数要在 1 到 365 之间';
  }
  return null;
}

/** Edits a module rule; keeps its own copy and reports every change. */
export default function RuleEditor({ value, onChange }: { value: Rule; onChange(rule: Rule): void }) {
  const id = useId();
  const [rule, setRule] = useState<Rule>(value);
  const update = (next: Rule) => {
    setRule(next);
    onChange(next);
  };
  const setCondition = (i: number, c: Condition) => update({ ...rule, conditions: rule.conditions.map((x, j) => (j === i ? c : x)) });
  const problem = ruleProblem(rule);

  return (
    <div className="rule-editor">
      <Segmented<Rule['mode']>
        label="怎么算"
        value={rule.mode}
        options={[
          ['all', '全部满足'],
          ['any', '任一满足'],
        ]}
        onChange={(mode) => update({ ...rule, mode })}
      />
      <ol className="conditions">
        {rule.conditions.map((c, i) => {
          const n = i + 1;
          return (
            <li key={i} className="condition-row">
              <select
                id={`${id}-fact-${i}`}
                aria-label={`条件 ${n} 类型`}
                className="field"
                value={c.fact}
                onChange={(e) => setCondition(i, blank(e.target.value as Fact))}
              >
                {FACT_OPTIONS.map(([fact, label]) => (
                  <option key={fact} value={fact}>
                    {label}
                  </option>
                ))}
              </select>
              {c.fact === 'country' ? (
                <CountrySelect label={`条件 ${n} 的值`} value={c.value} onChange={(value) => setCondition(i, { fact: 'country', value })} />
              ) : null}
              {c.fact === 'tag' ? (
                <input
                  aria-label={`条件 ${n} 的值`}
                  className="field"
                  placeholder="比如 海边"
                  maxLength={20}
                  value={c.value}
                  onChange={(e) => setCondition(i, { fact: 'tag', value: e.target.value })}
                />
              ) : null}
              {c.fact === 'min_days' ? (
                <input
                  aria-label={`条件 ${n} 的值`}
                  className="field"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={365}
                  value={Number.isNaN(c.value) ? '' : c.value}
                  onChange={(e) => setCondition(i, { fact: 'min_days', value: e.target.valueAsNumber })}
                />
              ) : null}
              <button
                type="button"
                className="icon-btn plain"
                aria-label={`删掉条件 ${n}`}
                onClick={() => update({ ...rule, conditions: rule.conditions.filter((_, j) => j !== i) })}
              >
                <X className="i" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="btn btn-quiet self-start"
        disabled={rule.conditions.length >= 10}
        onClick={() => update({ ...rule, conditions: [...rule.conditions, blank('always')] })}
      >
        + 条件
      </button>
      <p className="rule-summary" aria-live="polite">
        <span className="field-hint">现在的规则：</span>
        <span>{problem ? '' : describeRule(rule)}</span>
      </p>
      {problem ? <p className="field-error">{problem}</p> : null}
    </div>
  );
}
