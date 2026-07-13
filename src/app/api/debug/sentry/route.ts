import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// GET /api/debug/sentry — deliberately throws so error monitoring can be
// verified end-to-end. Admin-only; captured by Sentry via onRequestError
// (src/instrumentation.ts) when SENTRY_DSN is configured.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'Admin only' }, { status: 403 })

  throw new Error(`Sentry server test error — triggered by admin at ${new Date().toISOString()}`)
}
