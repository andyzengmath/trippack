/** `${itemId}|${travelerKey}|${legId}` */
export type CheckKey = string;

/**
 * Serializes check requests per key: one request in flight at a time, and when it settles the latest wanted
 * state is sent once more only if it differs. A failure reports to `onError` and drops the key's queue.
 */
export function createCheckSync(
  send: (key: CheckKey, checked: boolean) => Promise<void>,
  onError: (key: CheckKey, err: unknown) => void,
): { set(key: CheckKey, checked: boolean): void } {
  const inFlight = new Set<CheckKey>();
  const wanted = new Map<CheckKey, boolean>();

  function pump(key: CheckKey): void {
    const sending = wanted.get(key)!;
    inFlight.add(key);
    new Promise<void>((resolve) => resolve(send(key, sending))).then(
      () => {
        inFlight.delete(key);
        if (wanted.get(key) !== sending) pump(key);
        else wanted.delete(key);
      },
      (err: unknown) => {
        inFlight.delete(key);
        wanted.delete(key);
        onError(key, err);
      },
    );
  }

  return {
    set(key, checked) {
      wanted.set(key, checked);
      if (!inFlight.has(key)) pump(key);
    },
  };
}
