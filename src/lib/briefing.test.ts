import { describe, it, expect } from 'vitest'
import {
  addDays, briefingContentSchema, briefingToWhatsApp, buildFactSheet, buildUserPrompt,
  businessToday, naira, normalizeMetrics, pctChange,
} from './briefing'

// Raw shape as PostgREST returns it: NUMERIC columns arrive as strings.
// Figures match the SQL fixture used to verify briefing_metrics().
const raw = {
  period_start: '2026-10-07',
  period_end: '2026-10-13',
  collections: { this_week_net: '4000000.00', last_week_net: '2000000.00', this_week_payment_count: 2, this_week_reversals_and_refunds: 0 },
  new_sales: { this_week_count: 1, this_week_value: '6000000.00', last_week_count: 0, last_week_value: 0 },
  receivables: {
    total_contract_value: '24000000.00', total_collected: '11000000.00', total_outstanding: '13000000.00',
    overdue_total: '5000000.00', overdue_1_30: '2500000.00', overdue_31_60: '2500000.00',
    overdue_61_90: 0, overdue_90_plus: 0, clients_overdue: 1,
  },
  top_overdue_clients: [
    { client_name: 'Ada', overdue_amount: '5000000.00', days_oldest_overdue: 42, overdue_installments: 2, last_payment_date: '2026-08-05' },
  ],
  due_next_7_days: { amount: '3000000.00', installments: 1 },
  estates: [
    { estate_name: 'Estate A', plots_total: 3, plots_sold: 2, plots_reserved: 0, plots_available: 1,
      contract_value: '16000000.00', collected: '8000000.00', outstanding: '8000000.00', collection_rate_pct: '50.0' },
    { estate_name: 'Estate C', plots_total: 2, plots_sold: 0, plots_reserved: 0, plots_available: 2,
      contract_value: 0, collected: 0, outstanding: 0, collection_rate_pct: null },
  ],
}

describe('normalizeMetrics', () => {
  it('coerces NUMERIC strings to numbers', () => {
    const m = normalizeMetrics(raw)
    expect(m.collections.this_week_net).toBe(4_000_000)
    expect(m.receivables.total_outstanding).toBe(13_000_000)
    expect(m.top_overdue_clients[0].overdue_amount).toBe(5_000_000)
    expect(m.estates[0].collection_rate_pct).toBe(50)
  })

  it('keeps a null collection rate as null (estate with no sales)', () => {
    expect(normalizeMetrics(raw).estates[1].collection_rate_pct).toBeNull()
  })

  it('tolerates missing sections', () => {
    const m = normalizeMetrics({ period_start: '2026-10-07', period_end: '2026-10-13' })
    expect(m.collections.this_week_net).toBe(0)
    expect(m.top_overdue_clients).toEqual([])
    expect(m.estates).toEqual([])
  })
})

describe('pctChange', () => {
  it('computes week-on-week change', () => {
    expect(pctChange(4_000_000, 2_000_000)).toBe(100)
    expect(pctChange(1_500_000, 2_000_000)).toBe(-25)
  })
  it('returns null when there is no base', () => {
    expect(pctChange(1000, 0)).toBeNull()
  })
})

describe('naira', () => {
  it('formats whole naira with separators', () => {
    expect(naira(13_000_000)).toBe('₦13,000,000')
    expect(naira(0)).toBe('₦0')
  })
})

describe('dates', () => {
  it('uses the business timezone, not UTC', () => {
    // 23:30 UTC on Oct 12 is already Oct 13 in Lagos (UTC+1)
    expect(businessToday(new Date('2026-10-12T23:30:00Z'), 'Africa/Lagos')).toBe('2026-10-13')
  })
  it('adds days across month boundaries', () => {
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('buildFactSheet', () => {
  const facts = buildFactSheet(normalizeMetrics(raw))

  it('pre-computes comparisons so the AI never does arithmetic', () => {
    expect(facts.collections.change_vs_last_week).toBe('100%')
    expect(facts.receivables.overdue_share_of_outstanding).toBe('38.5%')
    expect(facts.receivables.collected_share_of_contract_value).toBe('45.8%')
  })

  it('formats money and clients', () => {
    expect(facts.collections.collected_this_week).toBe('₦4,000,000')
    expect(facts.top_overdue_clients[0]).toMatchObject({ client: 'Ada', overdue: '₦5,000,000', oldest_overdue_installment_days_late: 42 })
    expect(facts.due_in_next_7_days).toBe('1 installment(s) worth ₦3,000,000')
  })

  it('handles an estate with no sales', () => {
    expect(facts.estates[1].collection_rate).toBe('n/a (no sales)')
  })

  it('shows n/a instead of dividing by zero', () => {
    const empty = buildFactSheet(normalizeMetrics({ period_start: '2026-10-07', period_end: '2026-10-13' }))
    expect(empty.collections.change_vs_last_week).toBe('n/a')
    expect(empty.receivables.overdue_share_of_outstanding).toBe('n/a')
  })

  it('puts the formatted facts in the prompt, not raw numbers', () => {
    const prompt = buildUserPrompt(normalizeMetrics(raw))
    expect(prompt).toContain('₦13,000,000')
    expect(prompt).not.toContain('13000000')
  })
})

describe('briefingContentSchema', () => {
  const valid = { headline: 'Good week.', wins: ['a'], risks: ['b'], actions: ['c'] }
  it('accepts a well-formed briefing', () => {
    expect(briefingContentSchema.safeParse(valid).success).toBe(true)
  })
  it('rejects more than 3 items or missing sections', () => {
    expect(briefingContentSchema.safeParse({ ...valid, wins: ['1', '2', '3', '4'] }).success).toBe(false)
    expect(briefingContentSchema.safeParse({ headline: 'x', wins: ['a'] }).success).toBe(false)
  })
})

describe('briefingToWhatsApp', () => {
  it('produces a pasteable message', () => {
    const text = briefingToWhatsApp({
      period_start: '2026-10-07', period_end: '2026-10-13',
      content: { headline: 'Collections doubled.', wins: ['W1'], risks: ['R1', 'R2'], actions: ['A1'] },
    }, 'Reycord')
    expect(text).toContain('*Reycord — Weekly Briefing*')
    expect(text).toContain('Collections doubled.')
    expect(text).toContain('*Risks*\n1. R1\n2. R2')
  })
})
