import { describe, it, expect, vi, beforeEach } from 'vitest'

const create = vi.fn()
vi.mock('@anthropic-ai/sdk', () => ({
  default: class { messages = { create } },
}))

import { BriefingError, generateBriefing, writeBriefing } from './briefing-server'
import { normalizeMetrics } from './briefing'

const metrics = normalizeMetrics({ period_start: '2026-10-07', period_end: '2026-10-13' })
const content = { headline: 'Steady week.', wins: ['W'], risks: ['R'], actions: ['A'] }

function fakeSupabase() {
  const inserted: unknown[] = []
  const supabase = {
    rpc: vi.fn(async () => ({ data: { period_start: '2026-10-07', period_end: '2026-10-13' }, error: null })),
    from: vi.fn(() => ({
      insert: (row: unknown) => {
        inserted.push(row)
        return { select: () => ({ single: async () => ({ data: { id: 'b1', ...(row as object) }, error: null }) }) }
      },
    })),
  }
  return { supabase, inserted }
}

beforeEach(() => {
  create.mockReset()
  process.env.ANTHROPIC_API_KEY = 'test-key'
})

describe('writeBriefing', () => {
  it('forces the structured tool and returns parsed content', async () => {
    create.mockResolvedValue({ content: [{ type: 'tool_use', name: 'submit_briefing', input: content }] })
    await expect(writeBriefing(metrics)).resolves.toEqual(content)
    const req = create.mock.calls[0][0]
    expect(req.tool_choice).toEqual({ type: 'tool', name: 'submit_briefing' })
    expect(req.system).toContain('Never calculate')
  })

  it('rejects malformed AI output instead of saving it', async () => {
    create.mockResolvedValue({ content: [{ type: 'tool_use', name: 'submit_briefing', input: { headline: 'x' } }] })
    await expect(writeBriefing(metrics)).rejects.toMatchObject({ code: 'ai_failed' })
  })

  it('wraps API failures', async () => {
    create.mockRejectedValue(new Error('overloaded'))
    await expect(writeBriefing(metrics)).rejects.toBeInstanceOf(BriefingError)
  })
})

describe('generateBriefing', () => {
  it('refuses cleanly when no API key is configured', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const { supabase } = fakeSupabase()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await expect(generateBriefing(supabase as any, { source: 'manual', userId: 'u1' }))
      .rejects.toMatchObject({ code: 'not_configured' })
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('fetches metrics for the given period, then stores metrics + content', async () => {
    create.mockResolvedValue({ content: [{ type: 'tool_use', name: 'submit_briefing', input: content }] })
    const { supabase, inserted } = fakeSupabase()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = await generateBriefing(supabase as any, { source: 'scheduled', userId: null, periodEnd: '2026-10-12' })
    expect(supabase.rpc).toHaveBeenCalledWith('briefing_metrics', { p_end: '2026-10-12' })
    expect(inserted[0]).toMatchObject({ source: 'scheduled', created_by: null, content })
    expect(b.id).toBe('b1')
  })
})
