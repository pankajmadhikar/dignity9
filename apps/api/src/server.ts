import 'dotenv/config';
import http from 'http';
import * as Sentry from '@sentry/node';
import { createApp } from './app';
import { env } from './config/env';
import { ensureStorage, prisma } from './lib';
import { logger } from './utils/logger';
import { attachSockets } from './sockets';

if (env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    tracesSampleRate: 0,
    beforeSend(event) {
      delete event.request;
      delete event.user;
      delete event.breadcrumbs;
      return event;
    },
  });
}

ensureStorage();

const app = createApp();
const server = http.createServer(app);
const io = attachSockets(server, app);

server.listen(env.PORT, env.API_HOST, () => {
  logger.info({ port: env.PORT }, 'Dignity API listening');
});

function close() {
  const deadline = setTimeout(() => process.exit(1), 15_000);
  deadline.unref();
  void io.close().then(() => prisma.$disconnect()).then(() => clearTimeout(deadline)).catch(() => {
    logger.error('API shutdown failed');
    process.exitCode = 1;
  });
}

process.once('SIGTERM', close);
process.once('SIGINT', close);
