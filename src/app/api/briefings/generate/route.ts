import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { BriefingError, generateBriefing } from '@/lib/briefing-server'

// Claude can take a while on a cold start
export const maxDuration = 60

const STATUS: Record<BriefingError['code'], number> = {
  not_configured: 503,
  metrics_failed: 500,
  ai_failed: 502,
  save_failed: 500,
}

// Manual "Generate now" — admins only. Runs under the user's session,
// so RLS also enforces admin-only on the insert.
export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
  }

  if (!rateLimit(`briefing:${user.id}`, 5, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many briefings this hour. Try again later.' }, { status: 429 })
  }

  try {
    const briefing = await generateBriefing(supabase, { source: 'manual', userId: user.id })
    return NextResponse.json({ briefing })
  } catch (e) {
    if (e instanceof BriefingError) {
      const message = e.code === 'not_configured'
        ? 'AI briefings are not set up yet. Add ANTHROPIC_API_KEY to the environment.'
        : e.message
      return NextResponse.json({ error: message }, { status: STATUS[e.code] })
    }
    return NextResponse.json({ error: 'Failed to generate briefing' }, { status: 500 })
  }
}
