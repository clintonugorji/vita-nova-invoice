// AI Weekly Briefing — server side: fetch metrics, ask Claude, store result.
// Server-only: uses ANTHROPIC_API_KEY. Never import from a client component.

import Anthropic from '@anthropic-ai/sdk'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  BRIEFING_SYSTEM_PROMPT, BRIEFING_TOOL, briefingContentSchema, buildUserPrompt,
  businessToday, normalizeMetrics, type BriefingContent, type BriefingMetrics, type StoredBriefing,
} from './briefing'

export const BRIEFING_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'

export class BriefingError extends Error {
  constructor(public code: 'not_configured' | 'metrics_failed' | 'ai_failed' | 'save_failed', message: string) {
    super(message)
  }
}

export async function fetchBriefingMetrics(supabase: SupabaseClient, periodEnd: string): Promise<BriefingMetrics> {
  const { data, error } = await supabase.rpc('briefing_metrics', { p_end: periodEnd })
  if (error || !data) throw new BriefingError('metrics_failed', error?.message ?? 'No metrics returned')
  return normalizeMetrics(data)
}

export async function writeBriefing(metrics: BriefingMetrics): Promise<BriefingContent> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new BriefingError('not_configured', 'ANTHROPIC_API_KEY is not set')

  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 })
  let response
  try {
    response = await client.messages.create({
      model: BRIEFING_MODEL,
      max_tokens: 1500,
      system: BRIEFING_SYSTEM_PROMPT,
      tools: [BRIEFING_TOOL],
      tool_choice: { type: 'tool', name: BRIEFING_TOOL.name },
      messages: [{ role: 'user', content: buildUserPrompt(metrics) }],
    })
  } catch (e) {
    throw new BriefingError('ai_failed', e instanceof Error ? e.message : 'Claude request failed')
  }

  const toolUse = response.content.find(b => b.type === 'tool_use')
  const parsed = briefingContentSchema.safeParse(toolUse && 'input' in toolUse ? toolUse.input : null)
  if (!parsed.success) throw new BriefingError('ai_failed', 'Claude returned an unexpected briefing format')
  return parsed.data
}

/**
 * Full pipeline. `supabase` decides permissions: pass the user's session client
 * for manual runs (RLS enforces admin-only) or the service-role client for cron.
 */
export async function generateBriefing(
  supabase: SupabaseClient,
  opts: { source: 'manual' | 'scheduled'; userId: string | null; periodEnd?: string },
): Promise<StoredBriefing> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new BriefingError('not_configured', 'ANTHROPIC_API_KEY is not set')
  }

  const periodEnd = opts.periodEnd ?? businessToday()
  const metrics = await fetchBriefingMetrics(supabase, periodEnd)
  const content = await writeBriefing(metrics)

  const { data, error } = await supabase
    .from('ai_briefings')
    .insert({
      period_start: metrics.period_start,
      period_end: metrics.period_end,
      metrics,
      content,
      model: BRIEFING_MODEL,
      source: opts.source,
      created_by: opts.userId,
    })
    .select()
    .single()

  if (error || !data) throw new BriefingError('save_failed', error?.message ?? 'Could not save briefing')
  return data as StoredBriefing
}
