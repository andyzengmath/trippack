import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ApiContext, createApi } from './api/client';
import { routes } from './App';
import './styles/index.css';

const router = createBrowserRouter(routes);
const api = createApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ApiContext value={api}>
      <RouterProvider router={router} />
    </ApiContext>
  </StrictMode>,
);
