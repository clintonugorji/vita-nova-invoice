'use client'
import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { Plus, FileText, Eye, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Invoice } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { PageLoader } from '@/components/ui/Spinner'
import { Pagination } from '@/components/ui/Pagination'
import { InvoiceForm } from '@/components/invoices/InvoiceForm'
import { formatCurrency, formatDate, calculateInvoiceTotals } from '@/lib/utils'

const STATUS_FILTERS = ['all', 'draft', 'sent', 'paid', 'overdue'] as const
const PAGE_SIZE = 50

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const supabase = createClient()

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 350)
    return () => clearTimeout(t)
  }, [search])

  // Reset to first page when the status filter changes
  useEffect(() => { setPage(0) }, [statusFilter])

  const fetchInvoices = useCallback(async () => {
    setLoading(true)
    // Auto-overdue handled by pg_cron (migration 007) — no per-load update needed

    // Resolve client-name matches so search spans the whole table, not just one page
    let clientIds: string[] = []
    if (debounced) {
      const { data: cl } = await supabase.from('clients').select('id')
        .or(`client_name.ilike.%${debounced}%,email.ilike.%${debounced}%`).limit(500)
      clientIds = (cl ?? []).map(c => c.id)
    }

    let query = supabase
      .from('invoices')
      .select('*, client:clients(client_name, email), items:invoice_items(*)', { count: 'exact' })
      .is('deleted_at', null)

    if (statusFilter !== 'all') query = query.eq('status', statusFilter)
    if (debounced) {
      const orParts = [`invoice_number.ilike.%${debounced}%`]
      if (clientIds.length) orParts.push(`client_id.in.(${clientIds.join(',')})`)
      query = query.or(orParts.join(','))
    }

    const from = page * PAGE_SIZE
    const { data, count } = await query
      .order('created_at', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)

    setInvoices((data ?? []) as Invoice[])
    setTotal(count ?? 0)
    setLoading(false)
  }, [debounced, statusFilter, page]) // eslint-disable-line

  useEffect(() => { fetchInvoices() }, [fetchInvoices])

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Invoices</h1>
          <p className="text-sm text-gray-500">{total.toLocaleString()} total invoices</p>
        </div>
        <Button onClick={() => setShowModal(true)}><Plus size={16} /> New Invoice</Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by invoice number or client..."
          className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-ink focus:ring-[3px] focus:ring-ink/10"
        />
        <div className="flex gap-2 flex-wrap">
          {STATUS_FILTERS.map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs rounded-full font-medium capitalize transition-colors ${
                statusFilter === s ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16"><PageLoader /></div>
        ) : invoices.length === 0 ? (
          <div className="text-center py-16">
            <FileText size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">{search || statusFilter !== 'all' ? 'No invoices match your filters' : 'No invoices created yet'}</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Invoice #</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Client</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Date</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Due</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Amount</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {invoices.map(inv => {
                    const items = (inv.items as any[]) ?? []
                    const parsed = items.map((i: any) => ({ quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
                    const { total } = calculateInvoiceTotals(parsed, Number(inv.vat_rate ?? 0), Number(inv.discount ?? 0))
                    return (
                      <tr key={inv.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-mono text-xs text-gray-700">{inv.invoice_number}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-900">{(inv.client as any)?.client_name}</p>
                          <p className="text-xs text-gray-400">{(inv.client as any)?.email}</p>
                        </td>
                        <td className="px-4 py-3 text-gray-500 hidden md:table-cell">{formatDate(inv.invoice_date)}</td>
                        <td className="px-4 py-3 text-gray-500 hidden lg:table-cell">{formatDate(inv.due_date)}</td>
                        <td className="px-4 py-3 font-semibold text-gray-900">{formatCurrency(total)}</td>
                        <td className="px-4 py-3"><Badge status={inv.status} /></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            <Link href={`/invoices/${inv.id}`}>
                              <button className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded"><Eye size={15} /></button>
                            </Link>
                            <button onClick={async () => {
                              const isDraft = inv.status === 'draft'
                              if (!confirm(isDraft ? 'Delete this draft invoice?' : 'Archive this invoice? Issued invoices are kept for audit and only hidden from lists.')) return
                              if (isDraft) {
                                await supabase.from('invoice_items').delete().eq('invoice_id', inv.id)
                                await supabase.from('invoices').delete().eq('id', inv.id)
                              } else {
                                await supabase.from('invoices').update({ deleted_at: new Date().toISOString() }).eq('id', inv.id)
                              }
                              fetchInvoices()
                            }} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded" title={inv.status === 'draft' ? 'Delete draft' : 'Archive invoice'}><Trash2 size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
          </>
        )}
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title="New Invoice" size="xl">
        <InvoiceForm
          onSuccess={() => { setShowModal(false); fetchInvoices() }}
          onCancel={() => setShowModal(false)}
        />
      </Modal>
    </div>
  )
}
