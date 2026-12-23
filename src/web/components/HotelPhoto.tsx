import { BedDouble } from 'lucide-react';
import { useState } from 'react';

/**
 * A stay's photo in a box sized by `className`. The theme gradient and bed icon sit underneath, so a missing,
 * slow or broken photo never leaves a grey box. Nothing is sent to the photo's host about where it is shown.
 */
export default function HotelPhoto(props: { src: string | null; alt: string; className: string; eager?: boolean; onBroken?(): void }) {
  const { src, alt, className, eager, onBroken } = props;
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={`hotel-photo ${className}`}>
      <BedDouble className="i" aria-hidden="true" />
      {src && src !== broken ? (
        <img
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            setBroken(src);
            onBroken?.();
          }}
        />
      ) : null}
    </span>
  );
}
