/**
 * Centralized error logging. Currently console-only — swap in Sentry/Logflare
 * by adding the SDK and replacing the `report` function body.
 */

interface LogContext {
  [key: string]: unknown
}

export function logError(message: string, error: unknown, context?: LogContext) {
  const msg = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error ? error.stack : undefined

  console.error('[ERROR]', message, { message: msg, ...context, stack })

  // Future: send to Sentry / Logflare here
  // if (process.env.SENTRY_DSN) { Sentry.captureException(error, { extra: context }) }
}

export function logInfo(message: string, context?: LogContext) {
  if (process.env.NODE_ENV !== 'production') {
    console.info('[INFO]', message, context ?? '')
  }
}
