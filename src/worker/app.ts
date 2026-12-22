import { Hono } from 'hono';
import type { AppDeps, AppEnv } from './deps';
import { HttpError } from './http';
import { csrfGuard, requireOwner } from './middleware';
import { accountRoutes, authRoutes } from './routes/auth';
import { devRoutes } from './routes/dev';
import { itemRoutes } from './routes/items';
import { itineraryRoutes } from './routes/itinerary';
import { mcpRoutes } from './routes/mcp';
import { moduleRoutes } from './routes/modules';
import { settingsRoutes } from './routes/settings';
import { tokenRoutes } from './routes/tokens';
import { tripRoutes } from './routes/trips';

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json(
        { error: err.message, code: err.code, ...(err.issues === undefined ? {} : { issues: err.issues }) },
        err.status,
      );
    }
    console.error(err);
    return c.json({ error: '服务器出错了', code: 'internal' }, 500);
  });

  app.use('/api/*', csrfGuard);

  app.get('/api/health', (c) => c.json({ ok: true }));
  app.route('/api/auth', authRoutes(deps));
  app.route('/api/dev', devRoutes(deps));

  // One requireOwner for every protected route, so the session is looked up once per request.
  const api = new Hono<AppEnv>();
  api.use('*', requireOwner(deps));
  api.route('/', accountRoutes(deps));
  api.route('/', moduleRoutes(deps));
  api.route('/', tripRoutes(deps));
  api.route('/', itineraryRoutes(deps));
  api.route('/', itemRoutes(deps));
  api.route('/', settingsRoutes(deps));
  api.route('/', tokenRoutes(deps));
  app.route('/api', api);

  app.all('/api/*', (c) => c.json({ error: '没有这个接口', code: 'not_found' }, 404));

  // Outside /api: Bearer auth instead of cookie + CSRF header.
  app.route('/mcp', mcpRoutes(app, deps));

  return app;
}
