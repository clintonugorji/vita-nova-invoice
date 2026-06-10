import * as Sentry from '@sentry/nextjs'

// Browser-side Sentry init. No-op unless NEXT_PUBLIC_SENTRY_DSN is configured.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN
if (dsn) {
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV || 'development',
  })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
