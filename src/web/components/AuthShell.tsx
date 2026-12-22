import { Luggage } from 'lucide-react';
import type { ReactNode } from 'react';
import { CANCELLED } from '../lib/passkey';

/** The centred card shared by the login, setup and invite pages. */
export default function AuthShell({ ready, children }: { ready: boolean; children: ReactNode }) {
  return (
    <main
      data-theme="default"
      data-ready={ready ? '' : undefined}
      className="flex min-h-dvh flex-col items-center justify-center bg-bg px-5 pt-[env(safe-area-inset-top)] pb-[calc(24px+env(safe-area-inset-bottom))]"
    >
      <div className="w-full max-w-sm rounded-3xl bg-surface px-6 py-8 shadow-[0_1px_2px_rgba(15,23,42,.06),0_16px_40px_-20px_rgba(15,23,42,.3)] dark:shadow-[0_0_0_1px_var(--line)]">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-accent text-accent-ink">
            <Luggage aria-hidden="true" className="size-7" />
          </div>
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-ink">TripPack</h1>
          <p className="mt-1 text-[15px] text-ink-2">旅行准备清单</p>
        </div>
        {children}
      </div>
    </main>
  );
}

/** Result of the last passkey attempt; cancelling is shown quietly, real problems in the warning colour. */
export function Notice({ message }: { message: string }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={`mt-3 min-h-6 text-center text-[15px] ${message === CANCELLED ? 'text-ink-3' : 'text-warn'}`}
    >
      {message}
    </p>
  );
}

/** Shown instead of the passkey button inside an app's built-in browser, where passkeys never work. */
export function OpenInBrowser({ app }: { app: string }) {
  return (
    <div className="text-center">
      <p className="text-[17px] font-semibold text-ink">请用浏览器打开</p>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
        {`「${app}」里的网页用不了 passkey。点右上角「···」，选「在浏览器打开」或「在 Safari 中打开」。`}
      </p>
    </div>
  );
}
