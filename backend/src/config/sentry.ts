/**
 * Optional Sentry error tracking. Inert unless SENTRY_DSN is set in the
 * environment, so this is safe to ship before a Sentry project exists —
 * add the DSN whenever you want crash reports to start flowing.
 */
import * as Sentry from '@sentry/node';

let enabled = false;

export function initSentry(): boolean {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  try {
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV ?? 'production',
      // Light tracing — we mostly care about exceptions, not perf spans.
      tracesSampleRate: 0.05,
      sendDefaultPii: false,
    });
    enabled = true;
    return true;
  } catch {
    // A bad DSN must never block startup.
    return false;
  }
}

export function isSentryEnabled(): boolean {
  return enabled;
}

/** Report an exception to Sentry if it's configured; otherwise a no-op. */
export function captureException(err: unknown): void {
  if (!enabled) return;
  try {
    Sentry.captureException(err);
  } catch {
    /* never let telemetry throw */
  }
}
