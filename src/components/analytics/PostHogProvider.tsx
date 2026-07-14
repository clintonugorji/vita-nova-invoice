'use client'
import { Suspense, useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import posthog from 'posthog-js'

// Analytics is a no-op until NEXT_PUBLIC_POSTHOG_KEY is set (same pattern
// as Sentry). Session replay masks every input — this app handles money.
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com'

if (typeof window !== 'undefined' && KEY) {
  posthog.init(KEY, {
    api_host: HOST,
    capture_pageview: false, // App Router navigations don't reload the page; captured manually below
    capture_pageleave: true,
    session_recording: { maskAllInputs: true },
  })
}

/** Tie events and replays to the signed-in user. Call after profile loads. */
export function identifyUser(id: string, props: { email?: string; role?: string; name?: string }) {
  if (!KEY) return
  posthog.identify(id, props)
}

export function resetAnalytics() {
  if (!KEY) return
  posthog.reset()
}

function PageviewTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  useEffect(() => {
    if (!KEY || !pathname) return
    const query = searchParams?.toString()
    posthog.capture('$pageview', {
      $current_url: window.origin + pathname + (query ? `?${query}` : ''),
    })
  }, [pathname, searchParams])

  return null
}

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* useSearchParams requires a Suspense boundary during prerender */}
      <Suspense fallback={null}>
        <PageviewTracker />
      </Suspense>
      {children}
    </>
  )
}
