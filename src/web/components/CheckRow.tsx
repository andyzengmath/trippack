import { Check } from 'lucide-react';
import { type ButtonHTMLAttributes, useEffect, useState } from 'react';
import Avatar from './Avatar';

export interface RowTag {
  text: string;
  tone: 'warn' | 'plain';
}

export type PressHandlers = Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onPointerDown' | 'onPointerUp' | 'onPointerLeave' | 'onPointerMove' | 'onContextMenu' | 'onClickCapture'
>;

interface Props {
  label: string;
  note?: string;
  qtyLabel?: string;
  checked: boolean;
  skip?: boolean;
  tags?: RowTag[];
  assigneeName?: string | null;
  /** Position of the assignee on the trip, for the avatar colour. */
  assigneeIndex?: number;
  onActivate(): void;
  pressHandlers?: PressHandlers;
}

/** One checklist line; the whole row is a single checkbox button. */
export default function CheckRow({
  label,
  note,
  qtyLabel,
  checked,
  skip = false,
  tags = [],
  assigneeName,
  assigneeIndex = 0,
  onActivate,
  pressHandlers,
}: Props) {
  const [pop, setPop] = useState(false);
  useEffect(() => {
    if (!pop) return;
    const timer = setTimeout(() => setPop(false), 200);
    return () => clearTimeout(timer);
  }, [pop]);

  const className = ['row', checked && 'done', skip && 'skip', pop && 'pop'].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      className={className}
      onClick={() => {
        if (!checked) setPop(true);
        onActivate();
      }}
      {...pressHandlers}
    >
      <span className="box" aria-hidden="true">
        <Check className="i" />
      </span>
      <span className="label">
        {label}
        {note ? <small>{note}</small> : null}
      </span>
      {qtyLabel ? <span className="qty">{qtyLabel}</span> : null}
      {tags.map((t) => (
        <span key={t.text} className={t.tone === 'warn' ? 'tag warn' : 'tag'}>
          {t.text}
        </span>
      ))}
      {assigneeName ? (
        <span className="who">
          <Avatar name={assigneeName} index={assigneeIndex} />
          {assigneeName}
        </span>
      ) : null}
    </button>
  );
}
