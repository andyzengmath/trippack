import { createApp } from './app';
import { realDeps } from './deps';

export default {
  fetch: createApp(realDeps).fetch,
} satisfies ExportedHandler<Env>;
