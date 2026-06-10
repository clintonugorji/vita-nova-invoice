import * as Sentry from '@sentry/nextjs'

// Server-side Sentry init. No-op unless SENTRY_DSN is configured,
// so local dev and environments without Sentry are unaffected.
export async function register() {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN
  if (!dsn) return
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    environment: process.env.VERCEL_ENV || 'development',
  })
}

export const onRequestError = Sentry.captureRequestError
