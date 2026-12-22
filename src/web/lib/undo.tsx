import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

type Undo = () => void | Promise<void>;
interface Toast {
  id: number;
  message: string;
  undo?: Undo;
}
interface UndoApi {
  /** Shows `message` for 5 seconds, replacing any toast already on screen; with `undo`, adds a 撤销 button. */
  show(message: string, undo?: Undo): void;
}

const UndoContext = createContext<UndoApi | null>(null);
const TOAST_MS = 5000;
let nextId = 1;

export function UndoProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast((t) => (t === toast ? null : t)), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const show = useCallback((message: string, undo?: Undo) => setToast({ id: nextId++, message, undo }), []);
  const value = useMemo(() => ({ show }), [show]);

  function runUndo(undo: Undo) {
    setToast(null);
    const failed = () => show('撤销没成功，再试一次');
    try {
      Promise.resolve(undo()).catch(failed);
    } catch {
      failed();
    }
  }

  return (
    <UndoContext value={value}>
      {children}
      <div role="status" aria-live="polite" className="toast-slot">
        {toast && (
          <div key={toast.id} className="toast">
            <span className="toast-msg">{toast.message}</span>
            {toast.undo && (
              <button type="button" className="toast-undo" onClick={() => runUndo(toast.undo!)}>
                撤销
              </button>
            )}
          </div>
        )}
      </div>
    </UndoContext>
  );
}

export function useUndo(): UndoApi {
  const api = useContext(UndoContext);
  if (!api) throw new Error('useUndo needs an <UndoProvider>');
  return api;
}
