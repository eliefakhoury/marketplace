import * as Sentry from '@sentry/node';
import type { Express } from 'express';
import { logger } from './logger';

const dsn = process.env['SENTRY_DSN'];

export function initSentry(app: Express) {
  if (!dsn) {
    logger.info('SENTRY_DSN not set — error reporting disabled');
    return;
  }

  Sentry.init({
    dsn,
    environment: process.env['NODE_ENV'] ?? 'development',
    tracesSampleRate: process.env['NODE_ENV'] === 'production' ? 0.1 : 1.0,
  });

  // Must be registered before any routes
  app.use(Sentry.requestHandler());
  app.use(Sentry.tracingHandler());

  logger.info('Sentry initialised');
}

/** Must be called after all routes, before the custom errorHandler */
export function sentryErrorHandler() {
  return Sentry.errorHandler();
}
