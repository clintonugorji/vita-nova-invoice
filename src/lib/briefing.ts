// AI Weekly Briefing — pure logic (no I/O), so it can be unit tested.
//
// Rule: the database and this file do ALL the arithmetic. Claude receives
// numbers that are already computed and formatted, and only explains them.

import { z } from 'zod'

// ── Shape returned by the briefing_metrics() SQL function ──────────────────

export interface BriefingMetrics {
  period_start: string
  period_end: string
  collections: {
    this_week_net: number
    last_week_net: number
    this_week_payment_count: number
    this_week_reversals_and_refunds: number
  }
  new_sales: {
    this_week_count: number
    this_week_value: number
    last_week_count: number
    last_week_value: number
  }
  receivables: {
    total_contract_value: number
    total_collected: number
    total_outstanding: number
    overdue_total: number
    overdue_1_30: number
    overdue_31_60: number
    overdue_61_90: number
    overdue_90_plus: number
    clients_overdue: number
  }
  top_overdue_clients: {
    client_name: string
    overdue_amount: number
    days_oldest_overdue: number
    overdue_installments: number
    last_payment_date: string | null
  }[]
  due_next_7_days: { amount: number; installments: number }
  estates: {
    estate_name: string
    plots_total: number
    plots_sold: number
    plots_reserved: number
    plots_available: number
    contract_value: number
    collected: number
    outstanding: number
    collection_rate_pct: number | null
  }[]
}

// Postgres NUMERIC arrives as strings through PostgREST; coerce everything once.
export function normalizeMetrics(raw: unknown): BriefingMetrics {
  const r = raw as BriefingMetrics
  const n = (v: unknown) => Number(v ?? 0)
  const nn = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return {
    period_start: String(r.period_start),
    period_end: String(r.period_end),
    collections: {
      this_week_net: n(r.collections?.this_week_net),
      last_week_net: n(r.collections?.last_week_net),
      this_week_payment_count: n(r.collections?.this_week_payment_count),
      this_week_reversals_and_refunds: n(r.collections?.this_week_reversals_and_refunds),
    },
    new_sales: {
      this_week_count: n(r.new_sales?.this_week_count),
      this_week_value: n(r.new_sales?.this_week_value),
      last_week_count: n(r.new_sales?.last_week_count),
      last_week_value: n(r.new_sales?.last_week_value),
    },
    receivables: {
      total_contract_value: n(r.receivables?.total_contract_value),
      total_collected: n(r.receivables?.total_collected),
      total_outstanding: n(r.receivables?.total_outstanding),
      overdue_total: n(r.receivables?.overdue_total),
      overdue_1_30: n(r.receivables?.overdue_1_30),
      overdue_31_60: n(r.receivables?.overdue_31_60),
      overdue_61_90: n(r.receivables?.overdue_61_90),
      overdue_90_plus: n(r.receivables?.overdue_90_plus),
      clients_overdue: n(r.receivables?.clients_overdue),
    },
    top_overdue_clients: (r.top_overdue_clients ?? []).map(c => ({
      client_name: String(c.client_name),
      overdue_amount: n(c.overdue_amount),
      days_oldest_overdue: n(c.days_oldest_overdue),
      overdue_installments: n(c.overdue_installments),
      last_payment_date: c.last_payment_date ?? null,
    })),
    due_next_7_days: {
      amount: n(r.due_next_7_days?.amount),
      installments: n(r.due_next_7_days?.installments),
    },
    estates: (r.estates ?? []).map(e => ({
      estate_name: String(e.estate_name),
      plots_total: n(e.plots_total),
      plots_sold: n(e.plots_sold),
      plots_reserved: n(e.plots_reserved),
      plots_available: n(e.plots_available),
      contract_value: n(e.contract_value),
      collected: n(e.collected),
      outstanding: n(e.outstanding),
      collection_rate_pct: nn(e.collection_rate_pct),
    })),
  }
}

// ── Dates ─────────────────────────────────────────────────────────────────

export const BRIEFING_TIMEZONE = process.env.BRIEFING_TIMEZONE || 'Africa/Lagos'

/** Today's date (YYYY-MM-DD) in the business's timezone, not the server's. */
export function businessToday(now: Date = new Date(), timeZone = BRIEFING_TIMEZONE): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

/** YYYY-MM-DD shifted by `days` (calendar math, timezone-free). */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

// ── Formatting (done here, so the AI never formats or computes money) ────────

export function naira(amount: number): string {
  return '₦' + Math.round(amount).toLocaleString('en-NG')
}

/** Percentage change, or null when there is no base to compare against. */
export function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10
}

function share(part: number, whole: number): number | null {
  if (whole === 0) return null
  return Math.round((part / whole) * 1000) / 10
}

function pct(v: number | null): string {
  return v === null ? 'n/a' : `${v}%`
}

function prettyDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}

/**
 * Turns raw metrics into the "fact sheet" Claude sees: every figure is
 * pre-computed and pre-formatted. Comparisons (week-on-week change, shares)
 * are computed here too.
 */
export function buildFactSheet(m: BriefingMetrics) {
  const c = m.collections
  const r = m.receivables
  return {
    period: `${prettyDate(m.period_start)} – ${prettyDate(m.period_end)}`,
    collections: {
      collected_this_week: naira(c.this_week_net),
      collected_last_week: naira(c.last_week_net),
      change_vs_last_week: pct(pctChange(c.this_week_net, c.last_week_net)),
      payments_received_this_week: c.this_week_payment_count,
      reversals_and_refunds_this_week: naira(c.this_week_reversals_and_refunds),
    },
    new_sales: {
      this_week: `${m.new_sales.this_week_count} sale(s) worth ${naira(m.new_sales.this_week_value)}`,
      last_week: `${m.new_sales.last_week_count} sale(s) worth ${naira(m.new_sales.last_week_value)}`,
    },
    receivables: {
      total_contract_value: naira(r.total_contract_value),
      total_collected_to_date: naira(r.total_collected),
      collected_share_of_contract_value: pct(share(r.total_collected, r.total_contract_value)),
      total_outstanding: naira(r.total_outstanding),
      overdue_total: naira(r.overdue_total),
      overdue_share_of_outstanding: pct(share(r.overdue_total, r.total_outstanding)),
      overdue_by_age: {
        '1-30 days': naira(r.overdue_1_30),
        '31-60 days': naira(r.overdue_31_60),
        '61-90 days': naira(r.overdue_61_90),
        '90+ days': naira(r.overdue_90_plus),
      },
      clients_with_overdue_balances: r.clients_overdue,
    },
    top_overdue_clients: m.top_overdue_clients.map(t => ({
      client: t.client_name,
      overdue: naira(t.overdue_amount),
      oldest_overdue_installment_days_late: t.days_oldest_overdue,
      overdue_installments: t.overdue_installments,
      last_payment: t.last_payment_date ? prettyDate(t.last_payment_date) : 'never paid',
    })),
    due_in_next_7_days: `${m.due_next_7_days.installments} installment(s) worth ${naira(m.due_next_7_days.amount)}`,
    estates: m.estates.map(e => ({
      estate: e.estate_name,
      plots: `${e.plots_sold} sold, ${e.plots_reserved} reserved, ${e.plots_available} available (of ${e.plots_total})`,
      contract_value: naira(e.contract_value),
      collected: naira(e.collected),
      outstanding: naira(e.outstanding),
      collection_rate: e.collection_rate_pct === null ? 'n/a (no sales)' : `${e.collection_rate_pct}%`,
    })),
  }
}

// ── Prompt + structured output ─────────────────────────────────────────────

export const BRIEFING_SYSTEM_PROMPT = `You write the weekly business briefing for the owner of a Nigerian real estate company that sells plots and houses on installment plans.

The owner is busy and reads this on a phone. Write in plain, direct English, the way a sharp in-house accountant would brief them. No jargon, no hype, no greetings.

Hard rules:
- Use ONLY the figures in the fact sheet, exactly as written. Never calculate, estimate, round differently or invent a number, name or date.
- If something is not in the fact sheet, do not mention it.
- Name specific clients and estates when the fact sheet gives them.
- Every action must be concrete and doable this week (who to call, what to chase, what to check).
- If a section has nothing meaningful (for example no overdue balances), say so briefly rather than inventing a problem.

Call the submit_briefing tool with your briefing.`

export const BRIEFING_TOOL = {
  name: 'submit_briefing',
  description: 'Submit the weekly briefing for the business owner.',
  input_schema: {
    type: 'object' as const,
    properties: {
      headline: {
        type: 'string',
        description: 'One sentence (max 25 words) summarising the week.',
      },
      wins: {
        type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3,
        description: 'Up to 3 things that went well, each one sentence.',
      },
      risks: {
        type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3,
        description: 'Up to 3 problems or risks, each one sentence, most serious first.',
      },
      actions: {
        type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3,
        description: 'Up to 3 concrete actions for this week, each one sentence, most important first.',
      },
    },
    required: ['headline', 'wins', 'risks', 'actions'],
  },
}

export const briefingContentSchema = z.object({
  headline: z.string().min(1).max(400),
  wins: z.array(z.string().min(1)).min(1).max(3),
  risks: z.array(z.string().min(1)).min(1).max(3),
  actions: z.array(z.string().min(1)).min(1).max(3),
})

export type BriefingContent = z.infer<typeof briefingContentSchema>

export function buildUserPrompt(m: BriefingMetrics): string {
  return `Fact sheet for the week ${prettyDate(m.period_start)} to ${prettyDate(m.period_end)}:\n\n` +
    JSON.stringify(buildFactSheet(m), null, 2)
}

export interface StoredBriefing {
  id: string
  period_start: string
  period_end: string
  metrics: BriefingMetrics
  content: BriefingContent
  model: string
  source: 'manual' | 'scheduled'
  created_by: string | null
  created_at: string
}

/** Plain-text version for pasting into WhatsApp (*bold* is WhatsApp markup). */
export function briefingToWhatsApp(b: Pick<StoredBriefing, 'period_start' | 'period_end' | 'content'>, businessName: string): string {
  const list = (items: string[]) => items.map((t, i) => `${i + 1}. ${t}`).join('\n')
  return [
    `*${businessName} — Weekly Briefing*`,
    `${prettyDate(b.period_start)} – ${prettyDate(b.period_end)}`,
    '',
    b.content.headline,
    '',
    '*Wins*', list(b.content.wins),
    '',
    '*Risks*', list(b.content.risks),
    '',
    '*Actions this week*', list(b.content.actions),
  ].join('\n')
}

export { prettyDate as formatBriefingDate }
