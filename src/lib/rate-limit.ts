// Simple in-memory rate limiter for the Vercel serverless context.
// Good enough up to ~50 concurrent users. For higher scale, replace with Upstash Redis.
//
// IMPORTANT: Each serverless function instance has its own memory, so the
// effective rate is per-instance. This is an upper bound, not a hard cap.

interface Entry { count: number; resetAt: number }
const buckets = new Map<string, Entry>()

/**
 * Returns true if the request is allowed, false if rate-limited.
 * @param key  unique identifier (e.g. `email-send:userId` or `whatsapp:userId`)
 * @param max  max requests in the window
 * @param windowMs  window size in ms
 */
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const entry = buckets.get(key)

  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (entry.count >= max) return false
  entry.count++
  return true
}
