import * as Switch from '@radix-ui/react-switch';

/**
 * Radix Switch dressed as the mockup's .switch / .track / .knob; the label is part of the button.
 * `wide` puts the label first and the track at the far end (settings-style rows).
 */
export default function Toggle({
  checked,
  onCheckedChange,
  label,
  wide = false,
  describedBy,
  disabled,
}: {
  checked: boolean;
  onCheckedChange(checked: boolean): void;
  label: string;
  wide?: boolean;
  describedBy?: string;
  disabled?: boolean;
}) {
  const track = (
    <span className="track" aria-hidden="true">
      <Switch.Thumb className="knob" />
    </span>
  );
  return (
    <Switch.Root
      className={wide ? 'switch wide' : 'switch'}
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-describedby={describedBy}
      disabled={disabled}
    >
      {wide ? (
        <>
          <span className="switch-label">{label}</span>
          {track}
        </>
      ) : (
        <>
          {track}
          {label}
        </>
      )}
    </Switch.Root>
  );
}
