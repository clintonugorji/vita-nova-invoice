'use client'
import { useEffect, useState, useCallback } from 'react'
import { CreditCard } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Payment } from '@/types/database'
import { PageLoader } from '@/components/ui/Spinner'
import { Pagination } from '@/components/ui/Pagination'
import { formatCurrency, formatDate } from '@/lib/utils'

const PAGE_SIZE = 50

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const [totalReceived, setTotalReceived] = useState(0)
  const [clearedIds, setClearedIds] = useState<Set<string>>(new Set())
  const supabase = createClient()

  // Debounce the search box so we don't query on every keystroke
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 350)
    return () => clearTimeout(t)
  }, [search])

  const fetchPayments = useCallback(async () => {
    setLoading(true)

    // Resolve client-name matches to sale ids so search works across the whole table
    let saleIds: string[] = []
    if (debounced) {
      const { data: cl } = await supabase.from('clients').select('id').ilike('client_name', `%${debounced}%`).limit(500)
      const clientIds = (cl ?? []).map(c => c.id)
      if (clientIds.length) {
        const { data: sl } = await supabase.from('sales').select('id').in('client_id', clientIds).limit(1000)
        saleIds = (sl ?? []).map(s => s.id)
      }
    }

    let query = supabase
      .from('payments')
      .select('*, sale:sales(unit_number, client:clients(client_name), property:properties(estate_name, plot_number))', { count: 'exact' })

    if (debounced) {
      const orParts = [
        `reference_number.ilike.%${debounced}%`,
        `payment_method.ilike.%${debounced}%`,
      ]
      if (saleIds.length) orParts.push(`sale_id.in.(${saleIds.join(',')})`)
      query = query.or(orParts.join(','))
    }

    const from = page * PAGE_SIZE
    const { data, count } = await query
      .order('payment_date', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)

    const rows = (data ?? []) as Payment[]
    setPayments(rows)
    setTotal(count ?? 0)

    // Bank-reconciled payments on this page get a "cleared" tick
    if (rows.length) {
      const { data: cleared } = await supabase
        .from('bank_statement_lines')
        .select('matched_payment_id')
        .in('matched_payment_id', rows.map(r => r.id))
      setClearedIds(new Set((cleared ?? []).map(c => c.matched_payment_id as string)))
    } else {
      setClearedIds(new Set())
    }
    setLoading(false)
  }, [debounced, page]) // eslint-disable-line

  useEffect(() => { fetchPayments() }, [fetchPayments])

  // Total received across ALL payments — computed server-side, not by summing rows
  useEffect(() => {
    supabase.rpc('dashboard_stats').then(({ data }) => {
      setTotalReceived(Number((data as any)?.total_collected ?? 0))
    })
  }, []) // eslint-disable-line

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Payments</h1>
          <p className="text-sm text-gray-500">{total.toLocaleString()} total payments</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm">
          <span className="text-amber-700 font-medium">Total Received: </span>
          <span className="font-bold text-amber-900">{formatCurrency(totalReceived)}</span>
        </div>
      </div>

      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search by client, reference, or method..."
        className="w-full sm:w-80 px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-ink focus:ring-[3px] focus:ring-ink/10"
      />

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16"><PageLoader /></div>
        ) : payments.length === 0 ? (
          <div className="text-center py-16">
            <CreditCard size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No payments found</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Client</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600 hidden sm:table-cell">Property</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Amount</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Method</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Reference</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payments.map(p => (
                    <tr key={p.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-900">{(p.sale as any)?.client?.client_name ?? '—'}</td>
                      <td className="px-4 py-3 text-gray-600 hidden sm:table-cell">
                        {(p.sale as any)?.property ? `${(p.sale as any).property.estate_name} — ${(p.sale as any).property.plot_number}${(p.sale as any).unit_number ? ` — ${(p.sale as any).unit_number}` : ''}` : '—'}
                      </td>
                      <td className={`px-4 py-3 font-semibold ${Number(p.amount) < 0 ? 'text-red-600' : 'text-green-700'}`}>
                        {formatCurrency(p.amount)}
                        {(p.entry_type && p.entry_type !== 'payment') ? <span className="ml-1 text-[10px] uppercase text-red-500">{p.entry_type}</span> : null}
                        {clearedIds.has(p.id) ? <span className="ml-1 text-[10px] uppercase text-green-600" title="Reconciled against a bank statement line">✓ cleared</span> : null}
                      </td>
                      <td className="px-4 py-3 text-gray-500 capitalize hidden md:table-cell">{(p.payment_method ?? 'N/A').replace('_', ' ')}</td>
                      <td className="px-4 py-3 text-gray-400 font-mono text-xs hidden lg:table-cell">{p.reference_number ?? '—'}</td>
                      <td className="px-4 py-3 text-gray-500">{formatDate(p.payment_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  )
}
