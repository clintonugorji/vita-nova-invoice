'use client'
import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { Plus, TrendingUp, Eye, Pencil, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Sale } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { PageLoader } from '@/components/ui/Spinner'
import { SaleForm } from '@/components/sales/SaleForm'
import { formatCurrency, formatDate } from '@/lib/utils'

export default function SalesPage() {
  const [sales, setSales]       = useState<Sale[]>([])
  const [loading, setLoading]   = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing]   = useState<Sale | null>(null)
  const supabase = createClient()

  const fetchSales = useCallback(async () => {
    const { data } = await supabase
      .from('sales')
      .select('*, client:clients(client_name, email), property:properties(estate_name, plot_number), payments(amount)')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
    setSales(data ?? [])
    setLoading(false)
  }, []) // eslint-disable-line

  useEffect(() => { fetchSales() }, [fetchSales])

  if (loading) return <PageLoader />

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Sales</h1>
          <p className="text-sm text-gray-500">{sales.length} total sales</p>
        </div>
        <Button onClick={() => { setEditing(null); setShowModal(true) }}><Plus size={16} /> New Sale</Button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {sales.length === 0 ? (
          <div className="text-center py-16">
            <TrendingUp size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No sales recorded yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Client</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden sm:table-cell">Property</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Sale Price</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Paid</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Outstanding</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Date</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sales.map(sale => {
                  const paid = (sale.payments ?? []).reduce((s: number, p: {amount: number}) => s + Number(p.amount), 0)
                  const outstanding = Number(sale.sale_price) - paid
                  return (
                    <tr key={sale.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-900">{(sale.client as any)?.client_name}</td>
                      <td className="px-4 py-3 text-gray-600 hidden sm:table-cell">{(sale.property as any)?.estate_name} — {(sale.property as any)?.plot_number}{sale.unit_number ? ` — ${sale.unit_number}` : ''}</td>
                      <td className="px-4 py-3 font-semibold text-gray-900">{formatCurrency(sale.sale_price)}</td>
                      <td className="px-4 py-3 text-green-600 hidden md:table-cell">{formatCurrency(paid)}</td>
                      <td className="px-4 py-3 text-red-500 hidden md:table-cell">{formatCurrency(outstanding)}</td>
                      <td className="px-4 py-3 text-gray-400 hidden lg:table-cell">{formatDate(sale.purchase_date)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 justify-end">
                          <Link href={`/sales/${sale.id}`}>
                            <button className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded" aria-label="View sale"><Eye size={15} /></button>
                          </Link>
                          <button onClick={() => { setEditing(sale); setShowModal(true) }}
                            className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded" aria-label="Edit sale"><Pencil size={15} /></button>
                          <button onClick={async () => {
                            if (!confirm('Archive this sale? It will be hidden from lists, but its payment and receipt history is preserved for audit.')) return
                            await supabase.from('properties').update({ status: 'available' }).eq('id', sale.property_id)
                            await supabase.from('sales').update({ deleted_at: new Date().toISOString() }).eq('id', sale.id)
                            fetchSales()
                          }} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded" title="Archive sale"><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={showModal} onClose={() => { setShowModal(false); setEditing(null) }} title={editing ? 'Edit Sale' : 'New Sale'}>
        <SaleForm defaultValues={editing ?? undefined} onSuccess={() => { setShowModal(false); setEditing(null); fetchSales() }} onCancel={() => { setShowModal(false); setEditing(null) }} />
      </Modal>
    </div>
  )
}
