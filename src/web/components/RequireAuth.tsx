import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ApiError, useApi } from '../api/client';

type Owner = { id: string; name: string };
type Status =
  | { kind: 'loading' }
  | { kind: 'in'; owner: Owner }
  | { kind: 'out' }
  | { kind: 'error'; message: string };

const OwnerContext = createContext<Owner | null>(null);

/** The logged-in owner; only available below <RequireAuth>. */
export function useOwner(): Owner {
  const owner = useContext(OwnerContext);
  if (!owner) throw new Error('useOwner must be used below <RequireAuth>');
  return owner;
}

/** Protected layout: checks the session once, sends visitors to /login?next=… */
export default function RequireAuth() {
  const api = useApi();
  const location = useLocation();
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    api.authState().then(
      (s) => live && setStatus(s.owner ? { kind: 'in', owner: s.owner } : { kind: 'out' }),
      (err: unknown) => live && setStatus({ kind: 'error', message: err instanceof ApiError ? err.message : '出错了' }),
    );
    return () => {
      live = false;
    };
  }, [api, attempt]);

  if (status.kind === 'loading') return <div data-theme="default" className="min-h-dvh bg-bg" />;
  if (status.kind === 'out') {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (status.kind === 'error') {
    return (
      <main data-theme="default" data-ready="" className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
        <div>
          <p className="text-[15px] text-ink-2">{status.message}</p>
          <button
            type="button"
            className="btn btn-primary mt-5"
            onClick={() => {
              setStatus({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            重试
          </button>
        </div>
      </main>
    );
  }
  return (
    <OwnerContext value={status.owner}>
      <Outlet />
    </OwnerContext>
  );
}
