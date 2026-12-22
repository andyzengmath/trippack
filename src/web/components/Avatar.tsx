const TONES = ['a', 'l', 'z', 'r', 't'] as const;

export function initial(name: string): string {
  return (Array.from(name.trim())[0] ?? '?').toUpperCase();
}

/** Initial in a coloured circle; colours follow the traveler's position on the trip. */
export default function Avatar({ name, index }: { name: string; index: number }) {
  return (
    <span className={`av ${TONES[Math.max(0, index) % TONES.length]}`} aria-hidden="true">
      {initial(name)}
    </span>
  );
}
