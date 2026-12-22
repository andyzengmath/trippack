import { LayoutGrid, Luggage, Settings } from 'lucide-react';
import { NavLink } from 'react-router';

const TABS = [
  { to: '/', label: '行程', Icon: Luggage, end: true },
  { to: '/modules', label: '模块', Icon: LayoutGrid, end: false },
  { to: '/settings', label: '设置', Icon: Settings, end: false },
] as const;

/** Bottom tab bar on phones, a top bar on wide screens; shown only on the three top-level pages. */
export default function TabBar() {
  return (
    <nav
      aria-label="主导航"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:top-0 lg:bottom-auto lg:border-t-0 lg:border-b lg:pb-0"
    >
      <div className="mx-auto flex max-w-(--col-w) items-center lg:max-w-5xl lg:gap-6 lg:px-6">
        <span className="hidden text-[17px] font-bold text-ink lg:mr-auto lg:block">TripPack</span>
        <ul className="flex flex-1 gap-2 px-2 lg:flex-none lg:px-0">
          {TABS.map(({ to, label, Icon, end }) => (
            <li key={to} className="flex-1 lg:flex-none">
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors active:opacity-70 lg:min-h-11 lg:flex-row lg:gap-2 lg:rounded-xl lg:px-4 lg:text-[15px] ${
                    isActive ? 'font-semibold text-accent lg:bg-accent-soft' : 'text-ink-3 lg:hover:bg-chip'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon aria-hidden="true" className="size-6 lg:size-5" strokeWidth={isActive ? 2.25 : 2} />
                    {label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
