import * as Sentry from '@sentry/react';

const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;

export function initSentry() {
  if (!dsn) return; // dormant in dev until DSN is set

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    // Capture 100% of errors, 10% of performance traces in production
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    // Filter out noisy non-actionable errors
    beforeSend(event) {
      // Drop network-cancelled requests
      if (event.exception?.values?.some(v => v.value?.includes('NetworkError') || v.value?.includes('Failed to fetch'))) {
        return null;
      }
      return event;
    },
  });
}

export { Sentry };
