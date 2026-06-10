'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BarChart3, Download } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency } from '@/lib/utils'

interface AgedRow {
  client_id: string
  client_name: string
  total_outstanding: number
  not_due: number
  overdue_1_30: number
  overdue_31_60: number
  overdue_61_90: number
  overdue_90_plus: number
}

const BUCKETS: { key: keyof AgedRow; label: string; tone: string }[] = [
  { key: 'not_due',        label: 'Not yet due', tone: 'text-gray-600' },
  { key: 'overdue_1_30',   label: '1–30 days',   tone: 'text-amber-600' },
  { key: 'overdue_31_60',  label: '31–60 days',  tone: 'text-orange-600' },
  { key: 'overdue_61_90',  label: '61–90 days',  tone: 'text-red-500' },
  { key: 'overdue_90_plus', label: '90+ days',   tone: 'text-red-700' },
]

function toCsv(rows: AgedRow[]): string {
  const header = ['Client', 'Total Outstanding', 'Not Yet Due', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days']
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = rows.map(r => [
    r.client_name, r.total_outstanding, r.not_due,
    r.overdue_1_30, r.overdue_31_60, r.overdue_61_90, r.overdue_90_plus,
  ].map(esc).join(','))
  return [header.join(','), ...lines].join('\n')
}

export default function ReceivablesPage() {
  const [rows, setRows] = useState<AgedRow[]>([])
  const [loading, setLoading] = useState(true)
  const supabase = createClient()

  useEffect(() => {
    supabase.rpc('aged_receivables').then(({ data }) => {
      setRows(((data ?? []) as AgedRow[]).map(r => ({
        ...r,
        total_outstanding: Number(r.total_outstanding),
        not_due: Number(r.not_due),
        overdue_1_30: Number(r.overdue_1_30),
        overdue_31_60: Number(r.overdue_31_60),
        overdue_61_90: Number(r.overdue_61_90),
        overdue_90_plus: Number(r.overdue_90_plus),
      })))
      setLoading(false)
    })
  }, []) // eslint-disable-line

  const sum = (key: keyof AgedRow) => rows.reduce((t, r) => t + Number(r[key]), 0)
  const totalOutstanding = sum('total_outstanding')
  const totalOverdue = sum('overdue_1_30') + sum('overdue_31_60') + sum('overdue_61_90') + sum('overdue_90_plus')

  const exportCsv = () => {
    const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aged-receivables-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <PageLoader />

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Aged Receivables</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Who owes what, and how long it has been overdue. Based on unpaid installments per client.
          </p>
        </div>
        <button onClick={exportCsv} disabled={!rows.length}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 shrink-0">
          <Download size={14} /> Export CSV
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-xs text-gray-500">Total outstanding</p>
          <p className="text-xl font-bold text-gray-900">{formatCurrency(totalOutstanding)}</p>
          <p className="text-xs text-gray-400">{rows.length} client(s) with a balance</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-xs text-gray-500">Overdue (past due date)</p>
          <p className="text-xl font-bold text-red-600">{formatCurrency(totalOverdue)}</p>
          <p className="text-xs text-gray-400">needs collection follow-up</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-xs text-gray-500">Not yet due / unscheduled</p>
          <p className="text-xl font-bold text-gray-600">{formatCurrency(sum('not_due'))}</p>
          <p className="text-xs text-gray-400">on track</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {rows.length === 0 ? (
          <div className="text-center py-16">
            <BarChart3 size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No outstanding receivables. All balances are settled.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Client</th>
                  <th className="text-right px-4 py-3 font-medium text-gray-600">Outstanding</th>
                  {BUCKETS.map(b => (
                    <th key={b.key} className={`text-right px-4 py-3 font-medium ${b.tone}`}>{b.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map(r => (
                  <tr key={r.client_id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">
                      <Link href={`/clients/${r.client_id}`} className="hover:text-amber-700">{r.client_name}</Link>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(r.total_outstanding)}
                    </td>
                    {BUCKETS.map(b => (
                      <td key={b.key} className={`px-4 py-3 text-right ${Number(r[b.key]) > 0 ? b.tone : 'text-gray-300'}`}
                        style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {Number(r[b.key]) > 0 ? formatCurrency(Number(r[b.key])) : '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold">
                  <td className="px-4 py-3 text-gray-900">Total</td>
                  <td className="px-4 py-3 text-right text-gray-900" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatCurrency(totalOutstanding)}
                  </td>
                  {BUCKETS.map(b => (
                    <td key={b.key} className={`px-4 py-3 text-right ${b.tone}`} style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(sum(b.key))}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
