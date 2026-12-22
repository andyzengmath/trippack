import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { type Api, ApiContext } from '../../src/web/api/client';
import { routes } from '../../src/web/App';

/** Render the real route table at `path`; the router is returned so tests can check where navigation ended up. */
export function renderApp(path: string, api: Api) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const result = render(
    <ApiContext value={api}>
      <RouterProvider router={router} />
    </ApiContext>,
  );
  return Object.assign(result, { router });
}
