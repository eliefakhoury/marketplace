import * as Sentry from '@sentry/node';
import type { Express } from 'express';
import { logger } from './logger';

const dsn = process.env['SENTRY_DSN'];

export function initSentry() {
  if (!dsn) {
    logger.info('SENTRY_DSN not set — error reporting disabled');
    return;
  }

  Sentry.init({
    dsn,
    environment: process.env['NODE_ENV'] ?? 'development',
    tracesSampleRate: process.env['NODE_ENV'] === 'production' ? 0.1 : 1.0,
  });

  logger.info('Sentry initialised');
}

/** Register request/tracing handlers before routes (no-op when DSN absent). */
export function setupSentryRequestHandlers(app: Express) {
  if (!dsn) return;
  app.use(Sentry.Handlers.requestHandler());
  app.use(Sentry.Handlers.tracingHandler());
}

/** Must be called after all routes, before the custom errorHandler. */
export function setupSentryErrorHandler(app: Express) {
  if (!dsn) return;
  app.use(Sentry.Handlers.errorHandler());
}
