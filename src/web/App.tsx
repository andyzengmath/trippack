import { Link, Outlet, type RouteObject } from 'react-router';
import AgentPanel from './components/AgentPanel';
import RequireAuth from './components/RequireAuth';
import TabBar from './components/TabBar';
import { UndoProvider } from './lib/undo';
import InvitePage from './pages/InvitePage';
import ItineraryFormPage from './pages/ItineraryFormPage';
import LoginPage from './pages/LoginPage';
import ModuleEditPage from './pages/ModuleEditPage';
import ModulesPage from './pages/ModulesPage';
import NewTripPage from './pages/NewTripPage';
import ReturnPage from './pages/ReturnPage';
import SettingsPage from './pages/SettingsPage';
import SetupPage from './pages/SetupPage';
import StayPage from './pages/StayPage';
import TripEditPage from './pages/TripEditPage';
import TripPage from './pages/TripPage';
import TripsPage from './pages/TripsPage';
import ThemeStyle from './theme/ThemeStyle';

function Root() {
  return (
    <UndoProvider>
      <ThemeStyle />
      <Outlet />
    </UndoProvider>
  );
}

/**
 * Top-level pages share the tab bar; leave room for it at the bottom (phones) or top (wide screens).
 * The nav comes first in the DOM (it is at the top on wide screens), after a skip link.
 */
function TabLayout() {
  return (
    <>
      <a
        href="#main"
        className="skip-link sr-only"
        data-probe-skip
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        跳到主要内容
      </a>
      <TabBar />
      <div id="main" tabIndex={-1} className="pb-[calc(56px+env(safe-area-inset-bottom))] outline-none lg:pt-14 lg:pb-0">
        <Outlet />
      </div>
    </>
  );
}

/** Every logged-in page; the Mac app's assistant panel lives here so it survives navigation. */
function AgentLayout() {
  return (
    <>
      <Outlet />
      <AgentPanel />
    </>
  );
}

function NotFound() {
  return (
    <main data-theme="default" data-ready="" className="grid min-h-dvh place-items-center bg-bg px-6 text-center">
      <div>
        <h1 className="text-[22px] font-bold">找不到这个页面</h1>
        <p className="mt-2 text-[15px] text-ink-2">链接可能输错了，或者这一页已经删掉了。</p>
        <Link to="/" className="btn btn-primary mt-6">
          回到行程
        </Link>
      </div>
    </main>
  );
}

/** Every page of this phase is registered here; later tasks add theirs. */
export const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/setup', element: <SetupPage /> },
      { path: '/invite/:token', element: <InvitePage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AgentLayout />,
            children: [
              {
                element: <TabLayout />,
                children: [
                  { path: '/', element: <TripsPage /> },
                  { path: '/modules', element: <ModulesPage /> },
                  { path: '/settings', element: <SettingsPage /> },
                ],
              },
              { path: '/modules/:id', element: <ModuleEditPage /> },
              { path: '/trips/new', element: <NewTripPage /> },
              { path: '/trips/:id', element: <TripPage /> },
              { path: '/trips/:id/edit', element: <TripEditPage /> },
              { path: '/trips/:id/return', element: <ReturnPage /> },
              { path: '/trips/:id/stays/:itemId', element: <StayPage /> },
              { path: '/trips/:id/itinerary/new', element: <ItineraryFormPage /> },
              { path: '/trips/:id/itinerary/:itemId', element: <ItineraryFormPage /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
];
