'use client'
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Badge } from '@/components/ui/Badge'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency, formatDate } from '@/lib/utils'

export type BreakdownType =
  | 'clients'
  | 'properties_sold'
  | 'total_revenue'
  | 'outstanding'
  | 'invoices_sent'
  | 'overdue'
  | 'payments'
  | 'all_properties'

interface BreakdownDrawerProps {
  type: BreakdownType | null
  onClose: () => void
}

const TITLES: Record<BreakdownType, string> = {
  clients: 'All Clients',
  properties_sold: 'Properties Sold',
  total_revenue: 'Total Revenue Breakdown',
  outstanding: 'Outstanding Balances',
  invoices_sent: 'Invoices Sent',
  overdue: 'Overdue Invoices',
  payments: 'All Payments',
  all_properties: 'All Properties',
}

export function BreakdownDrawer({ type, onClose }: BreakdownDrawerProps) {
  const [data, setData] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const supabase = createClient()

  useEffect(() => {
    if (!type) return
    setLoading(true)
    setData([])
    const fetch = async () => {
      let result: any[] = []

      if (type === 'clients') {
        const { data: d } = await supabase
          .from('clients').select('*').order('client_name')
        result = d ?? []
      } else if (type === 'properties_sold') {
        const { data: d } = await supabase
          .from('sales').select('*, client:clients(client_name), property:properties(estate_name, plot_number, plot_size)')
          .order('created_at', { ascending: false })
        result = d ?? []
      } else if (type === 'total_revenue') {
        const { data: d } = await supabase
          .from('sales').select('*, client:clients(client_name), property:properties(estate_name, plot_number)')
          .order('purchase_date', { ascending: false })
        result = d ?? []
      } else if (type === 'outstanding') {
        const { data: d } = await supabase
          .from('sales').select('*, client:clients(client_name), property:properties(estate_name, plot_number), payments(amount)')
          .order('created_at', { ascending: false })
        result = (d ?? []).map((s: any) => {
          const paid = (s.payments ?? []).reduce((t: number, p: any) => t + Number(p.amount), 0)
          return { ...s, paid, outstanding: Number(s.sale_price) - paid }
        }).filter((s: any) => s.outstanding > 0)
      } else if (type === 'invoices_sent') {
        const { data: d } = await supabase
          .from('invoices').select('*, client:clients(client_name), items:invoice_items(*)')
          .neq('status', 'draft').is('deleted_at', null)
          .order('invoice_date', { ascending: false })
        result = d ?? []
      } else if (type === 'overdue') {
        // Derived from due_date (not the cron-updated flag) and excludes
        // archived invoices — must always agree with the dashboard card.
        const { data: d } = await supabase
          .from('invoices').select('*, client:clients(client_name), items:invoice_items(*)')
          .in('status', ['sent', 'overdue'])
          .lt('due_date', new Date().toISOString().split('T')[0])
          .is('deleted_at', null)
          .order('due_date')
        result = d ?? []
      } else if (type === 'payments') {
        const { data: d } = await supabase
          .from('payments').select('*, sale:sales(sale_price, client:clients(client_name), property:properties(estate_name, plot_number))')
          .order('payment_date', { ascending: false })
        result = d ?? []
      } else if (type === 'all_properties') {
        const { data: d } = await supabase
          .from('properties').select('*').order('estate_name')
        result = d ?? []
      }

      setData(result)
      setLoading(false)
    }
    fetch()
  }, [type]) // eslint-disable-line

  if (!type) return null

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/30 z-40" onClick={onClose} />

      {/* Drawer */}
      <div className="fixed right-0 top-0 h-full w-full max-w-xl bg-white shadow-2xl z-50 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{TITLES[type]}</h2>
            {!loading && <p className="text-sm text-gray-400">{data.length} {data.length === 1 ? 'record' : 'records'}</p>}
          </div>
          <button onClick={onClose} aria-label="Close panel" className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-40"><PageLoader /></div>
          ) : data.length === 0 ? (
            <div className="text-center py-16 text-gray-400 text-sm">No records found</div>
          ) : (
            <div className="divide-y divide-gray-50">
              {type === 'clients' && data.map((c: any) => (
                <div key={c.id} className="px-6 py-4 hover:bg-gray-50">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 font-bold text-sm shrink-0">
                      {c.client_name?.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900">{c.client_name}</p>
                      <p className="text-xs text-gray-400">{c.email} {c.phone ? `· ${c.phone}` : ''}</p>
                    </div>
                    {c.company_name && <p className="text-xs text-gray-400 truncate max-w-[120px]">{c.company_name}</p>}
                  </div>
                </div>
              ))}

              {(type === 'properties_sold' || type === 'total_revenue') && data.map((s: any) => (
                <div key={s.id} className="px-6 py-4 hover:bg-gray-50">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-gray-900">{(s.property as any)?.estate_name} — Plot {(s.property as any)?.plot_number}</p>
                      <p className="text-xs text-gray-400">{(s.client as any)?.client_name} · {formatDate(s.purchase_date)}</p>
                    </div>
                    <p className="font-bold text-gray-900 shrink-0">{formatCurrency(s.sale_price)}</p>
                  </div>
                </div>
              ))}

              {type === 'outstanding' && data.map((s: any) => (
                <div key={s.id} className="px-6 py-4 hover:bg-gray-50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900">{(s.client as any)?.client_name}</p>
                      <p className="text-xs text-gray-400">{(s.property as any)?.estate_name} — {(s.property as any)?.plot_number}</p>
                      <div className="mt-2 h-1.5 bg-gray-100 rounded-full w-full">
                        <div
                          className="h-1.5 bg-gray-800 rounded-full"
                          style={{ width: `${Math.min(100, (s.paid / Number(s.sale_price)) * 100)}%` }}
                        />
                      </div>
                      <p className="text-xs text-gray-400 mt-1">{formatCurrency(s.paid)} paid of {formatCurrency(s.sale_price)}</p>
                    </div>
                    <p className="font-bold text-red-600 shrink-0">{formatCurrency(s.outstanding)}</p>
                  </div>
                </div>
              ))}

              {(type === 'invoices_sent' || type === 'overdue') && data.map((inv: any) => {
                const items = (inv.items as any[]) ?? []
                const subtotal = items.reduce((t: number, i: any) => t + Number(i.quantity) * Number(i.unit_price), 0)
                const total = subtotal - Number(inv.discount ?? 0) + (subtotal * Number(inv.vat_rate ?? 0) / 100)
                return (
                  <div key={inv.id} className="px-6 py-4 hover:bg-gray-50">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-gray-900 font-mono text-sm">{inv.invoice_number}</p>
                          <Badge status={inv.status} />
                        </div>
                        <p className="text-xs text-gray-400">{(inv.client as any)?.client_name} · Due {formatDate(inv.due_date)}</p>
                      </div>
                      <p className="font-bold text-gray-900 shrink-0">{formatCurrency(total)}</p>
                    </div>
                  </div>
                )
              })}

              {type === 'payments' && data.map((p: any) => (
                <div key={p.id} className="px-6 py-4 hover:bg-gray-50">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-gray-900">{(p.sale as any)?.client?.client_name ?? '—'}</p>
                      <p className="text-xs text-gray-400">
                        {(p.sale as any)?.property?.estate_name} · {(p.payment_method ?? 'N/A').replace('_', ' ')} · {formatDate(p.payment_date)}
                      </p>
                      {p.reference_number && <p className="text-xs text-gray-300 font-mono">{p.reference_number}</p>}
                    </div>
                    <p className="font-bold text-green-600 shrink-0">{formatCurrency(p.amount)}</p>
                  </div>
                </div>
              ))}

              {type === 'all_properties' && data.map((p: any) => (
                <div key={p.id} className="px-6 py-4 hover:bg-gray-50">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-gray-900">{p.estate_name} — Plot {p.plot_number}</p>
                      <p className="text-xs text-gray-400">{p.plot_size ?? 'Size not specified'}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-gray-900">{formatCurrency(p.selling_price)}</p>
                      <Badge status={p.status} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
