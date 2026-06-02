'use client'
import { useEffect, useState } from 'react'
import { CreditCard } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Payment } from '@/types/database'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency, formatDate } from '@/lib/utils'

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('payments')
        .select('*, sale:sales(client:clients(client_name), property:properties(estate_name, plot_number))')
        .order('payment_date', { ascending: false })
      setPayments(data ?? [])
      setLoading(false)
    }
    load()
  }, []) // eslint-disable-line

  if (loading) return <PageLoader />

  const filtered = payments.filter(p => {
    const q = search.toLowerCase()
    if (!q) return true
    const client = (p.sale as any)?.client?.client_name ?? ''
    const ref = p.reference_number ?? ''
    const method = p.payment_method ?? ''
    return client.toLowerCase().includes(q) || ref.toLowerCase().includes(q) || method.toLowerCase().includes(q)
  })

  const total = filtered.reduce((s, p) => s + Number(p.amount), 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Payments</h1>
          <p className="text-sm text-gray-500">{payments.length} total payments</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm">
          <span className="text-amber-700 font-medium">Total Received: </span>
          <span className="font-bold text-amber-900">{formatCurrency(total)}</span>
        </div>
      </div>

      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search by client, reference, or method..."
        className="w-full sm:w-80 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
      />

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="text-center py-16">
            <CreditCard size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No payments found</p>
          </div>
        ) : (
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
                {filtered.map(p => (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{(p.sale as any)?.client?.client_name ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-600 hidden sm:table-cell">
                      {(p.sale as any)?.property ? `${(p.sale as any).property.estate_name} — ${(p.sale as any).property.plot_number}` : '—'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-green-700">{formatCurrency(p.amount)}</td>
                    <td className="px-4 py-3 text-gray-500 capitalize hidden md:table-cell">{(p.payment_method ?? 'N/A').replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-gray-400 font-mono text-xs hidden lg:table-cell">{p.reference_number ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500">{formatDate(p.payment_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
