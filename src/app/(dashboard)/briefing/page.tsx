'use client'
import { useEffect, useState } from 'react'
import { Sparkles, TrendingUp, AlertTriangle, ListChecks, Copy, Check, CalendarClock } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PageLoader } from '@/components/ui/Spinner'
import { BRAND } from '@/config/branding'
import {
  briefingToWhatsApp, formatBriefingDate, naira, normalizeMetrics, type StoredBriefing,
} from '@/lib/briefing'

export default function BriefingPage() {
  const supabase = createClient()
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null)
  const [briefings, setBriefings] = useState<StoredBriefing[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      setIsAdmin(prof?.role === 'admin')
    }
    const { data } = await supabase
      .from('ai_briefings')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20)
    const rows = ((data ?? []) as StoredBriefing[]).map(b => ({ ...b, metrics: normalizeMetrics(b.metrics) }))
    setBriefings(rows)
    setSelectedId(prev => prev ?? rows[0]?.id ?? null)
    setLoading(false)
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  const generate = async () => {
    setGenerating(true)
    setError(null)
    try {
      const res = await fetch('/api/briefings/generate', { method: 'POST' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Failed to generate briefing')
      const b = json.briefing as StoredBriefing
      setBriefings(prev => [{ ...b, metrics: normalizeMetrics(b.metrics) }, ...prev])
      setSelectedId(b.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate briefing')
    } finally {
      setGenerating(false)
    }
  }

  const selected = briefings.find(b => b.id === selectedId) ?? null

  const copyForWhatsApp = async () => {
    if (!selected) return
    try {
      await navigator.clipboard.writeText(briefingToWhatsApp(selected, BRAND.name))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy to clipboard')
    }
  }

  if (loading) return <PageLoader />

  if (isAdmin === false) {
    return (
      <Card className="max-w-xl">
        <h1 className="text-lg font-semibold text-gray-900">Weekly Briefing</h1>
        <p className="text-sm text-gray-500 mt-1">The AI weekly briefing is available to admins only.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Sparkles size={22} className="text-amber-500" /> Weekly Briefing
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Your week in plain English. Every figure comes straight from your records; the AI only explains them.
          </p>
        </div>
        <Button onClick={generate} loading={generating} className="shrink-0">
          {!generating && <Sparkles size={14} />}
          {generating ? 'Writing briefing…' : 'Generate now'}
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {!selected ? (
        <Card className="text-center py-12">
          <Sparkles size={28} className="mx-auto text-gray-300" />
          <p className="mt-3 font-medium text-gray-900">No briefings yet</p>
          <p className="text-sm text-gray-500 mt-1">
            Click <span className="font-medium">Generate now</span> for this week&apos;s briefing.
            A new one is also created automatically every Monday morning.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                  {formatBriefingDate(selected.period_start)} – {formatBriefingDate(selected.period_end)}
                  {' · '}{selected.source === 'scheduled' ? 'Automatic' : 'On demand'}
                </p>
                <Button variant="outline" size="sm" onClick={copyForWhatsApp}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? 'Copied' : 'Copy for WhatsApp'}
                </Button>
              </div>
              <p className="mt-3 text-lg font-semibold text-gray-900 leading-snug">{selected.content.headline}</p>

              <Section title="Wins" icon={TrendingUp} tone="text-emerald-600" items={selected.content.wins} />
              <Section title="Risks" icon={AlertTriangle} tone="text-red-600" items={selected.content.risks} />
              <Section title="Actions this week" icon={ListChecks} tone="text-ink" items={selected.content.actions} numbered />
            </Card>

            <Card>
              <h2 className="text-sm font-semibold text-gray-900">The numbers behind this briefing</h2>
              <p className="text-xs text-gray-500 mt-0.5">Snapshot taken when the briefing was written.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">
                <Figure label="Collected this week" value={naira(selected.metrics.collections.this_week_net)}
                  sub={`Last week ${naira(selected.metrics.collections.last_week_net)}`} />
                <Figure label="Outstanding" value={naira(selected.metrics.receivables.total_outstanding)} />
                <Figure label="Overdue" value={naira(selected.metrics.receivables.overdue_total)} danger
                  sub={`${selected.metrics.receivables.clients_overdue} client(s)`} />
                <Figure label="Due in next 7 days" value={naira(selected.metrics.due_next_7_days.amount)}
                  sub={`${selected.metrics.due_next_7_days.installments} installment(s)`} />
                <Figure label="New sales this week" value={naira(selected.metrics.new_sales.this_week_value)}
                  sub={`${selected.metrics.new_sales.this_week_count} sale(s)`} />
                <Figure label="Collected to date" value={naira(selected.metrics.receivables.total_collected)} />
              </div>

              {selected.metrics.top_overdue_clients.length > 0 && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                        <th className="py-2 pr-3 font-medium">Most overdue</th>
                        <th className="py-2 pr-3 font-medium text-right">Overdue</th>
                        <th className="py-2 pr-3 font-medium text-right">Days late</th>
                        <th className="py-2 font-medium text-right">Last paid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.metrics.top_overdue_clients.map(c => (
                        <tr key={c.client_name} className="border-b border-gray-50 last:border-0">
                          <td className="py-2 pr-3 text-gray-900">{c.client_name}</td>
                          <td className="py-2 pr-3 text-right text-red-600 font-medium">{naira(c.overdue_amount)}</td>
                          <td className="py-2 pr-3 text-right text-gray-600">{c.days_oldest_overdue}</td>
                          <td className="py-2 text-right text-gray-500">
                            {c.last_payment_date ? formatBriefingDate(c.last_payment_date) : 'Never'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <Card noPadding className="h-fit">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
              <CalendarClock size={15} className="text-gray-400" />
              <h2 className="text-sm font-semibold text-gray-900">Past briefings</h2>
            </div>
            <ul className="divide-y divide-gray-50">
              {briefings.map(b => (
                <li key={b.id}>
                  <button
                    onClick={() => setSelectedId(b.id)}
                    className={`w-full text-left px-5 py-3 hover:bg-gray-50 transition ${b.id === selectedId ? 'bg-gray-50' : ''}`}
                  >
                    <p className="text-sm font-medium text-gray-900">
                      {formatBriefingDate(b.period_start)} – {formatBriefingDate(b.period_end)}
                    </p>
                    <p className="text-xs text-gray-500 line-clamp-2 mt-0.5">{b.content.headline}</p>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  )
}

function Section({ title, icon: Icon, tone, items, numbered }: {
  title: string; icon: React.ElementType; tone: string; items: string[]; numbered?: boolean
}) {
  return (
    <div className="mt-5">
      <h3 className={`flex items-center gap-1.5 text-sm font-semibold ${tone}`}>
        <Icon size={15} /> {title}
      </h3>
      <ul className="mt-2 space-y-1.5">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2 text-sm text-gray-700 leading-relaxed">
            <span className="text-gray-400 shrink-0 w-4">{numbered ? `${i + 1}.` : '•'}</span>
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Figure({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-gray-100 p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-base font-bold mt-0.5 ${danger ? 'text-red-600' : 'text-gray-900'}`}>{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  )
}
