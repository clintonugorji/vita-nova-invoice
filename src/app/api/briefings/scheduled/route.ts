import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { BriefingError, generateBriefing } from '@/lib/briefing-server'
import { addDays, businessToday } from '@/lib/briefing'

export const maxDuration = 60

// Weekly briefing, called by Vercel Cron (see vercel.json).
// Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set.
export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization')
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // No user session in cron — service role, which bypasses RLS
  const supabase = await createAdminClient()
  try {
    // Runs Monday morning; report on the full week that just ended (Mon–Sun)
    const periodEnd = addDays(businessToday(), -1)
    const briefing = await generateBriefing(supabase, { source: 'scheduled', userId: null, periodEnd })
    return NextResponse.json({ ok: true, id: briefing.id, period_end: briefing.period_end })
  } catch (e) {
    if (e instanceof BriefingError && e.code === 'not_configured') {
      // Not an error worth alerting on — the feature simply isn't switched on
      return NextResponse.json({ ok: false, skipped: 'ANTHROPIC_API_KEY not set' })
    }
    const message = e instanceof Error ? e.message : 'Failed to generate briefing'
    console.error('[briefings/scheduled]', message)
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
