'use client'
import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

// Catches React rendering crashes at the root and reports them to Sentry
// (when configured) instead of failing silently with a blank screen.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html>
      <body>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', fontFamily: 'sans-serif', gap: 12 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>Something went wrong</h2>
          <p style={{ color: '#6b7280', fontSize: 14 }}>The error has been reported. Please refresh the page.</p>
          <button onClick={() => window.location.reload()}
            style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', fontSize: 14 }}>
            Refresh
          </button>
        </div>
      </body>
    </html>
  )
}
