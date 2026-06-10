'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CreditCard, Plus, FileText, Download, Pencil, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Sale, Payment, PaymentSchedule } from '@/types/database'
import { Calendar, FilePlus } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { PageLoader } from '@/components/ui/Spinner'
import { PaymentForm } from '@/components/payments/PaymentForm'
import { SaleForm } from '@/components/sales/SaleForm'
import { formatCurrency, formatDate } from '@/lib/utils'

export default function SaleDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [sale, setSale] = useState<Sale | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [schedule, setSchedule] = useState<PaymentSchedule[]>([])
  const [showPayment, setShowPayment] = useState(false)
  const [showEdit, setShowEdit]       = useState(false)
  const [loading, setLoading]         = useState(true)
  const supabase = createClient()

  const load = async () => {
    const [{ data: s }, { data: p }, { data: sch }] = await Promise.all([
      supabase.from('sales').select('*, client:clients(*), property:properties(*)').eq('id', id).is('deleted_at', null).single(),
      supabase.from('payments').select('*').eq('sale_id', id).order('payment_date', { ascending: false }),
      supabase.from('payment_schedules').select('*').eq('sale_id', id).order('installment_number'),
    ])
    setSale(s)
    setPayments(p ?? [])
    setSchedule(sch ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  if (loading) return <PageLoader />
  if (!sale) return <div className="p-6 text-gray-500">Sale not found</div>

  const totalPaid = payments.reduce((s, p) => s + Number(p.amount), 0)
  const outstanding = Number(sale.sale_price) - totalPaid
  const pct = Math.min(100, (totalPaid / Number(sale.sale_price)) * 100)

  const generateInstallmentInvoice = async (s: PaymentSchedule) => {
    const amount = Number(s.amount) - Number(s.paid_amount)
    const label = s.installment_number === 0 ? 'Down Payment' : `Installment ${s.installment_number}`
    if (!confirm(`Create invoice for ${label} (${formatCurrency(amount)})?`)) return
    const { data: invoice, error } = await supabase.from('invoices').insert({
      client_id: sale.client_id,
      sale_id: id,
      invoice_date: new Date().toISOString().split('T')[0],
      due_date: s.due_date,
      vat_rate: 0,
      discount: 0,
      status: 'draft',
      notes: `Auto-generated for ${label}`,
    }).select().single()
    if (error) { alert(error.message); return }
    const propLabel = (sale.property as any)?.estate_name
      ? `${label} — ${(sale.property as any).estate_name}${(sale.property as any).plot_number ? ` Plot ${(sale.property as any).plot_number}` : ''}`
      : label
    await supabase.from('invoice_items').insert({
      invoice_id: invoice.id,
      description: propLabel,
      quantity: 1,
      unit_price: amount,
    })
    router.push(`/invoices/${invoice.id}`)
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => router.back()} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Sale Detail</h1>
          <p className="text-sm text-gray-500">
            {(sale.client as any)?.client_name} — {(sale.property as any)?.estate_name}{(sale.property as any)?.plot_number ? ` Plot ${(sale.property as any).plot_number}` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowEdit(true)}><Pencil size={14} /> Edit</Button>
          <button onClick={async () => {
            if (!confirm('Archive this sale? It will be hidden from lists, but its payment and receipt history is preserved for audit.')) return
            // Restore property to available before archiving the sale
            if (sale?.property_id) {
              await supabase.from('properties').update({ status: 'available' }).eq('id', (sale as any).property_id)
            }
            await supabase.from('sales').update({ deleted_at: new Date().toISOString() }).eq('id', id)
            router.push('/sales')
          }} className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg" title="Archive sale"><Trash2 size={16} /></button>
          <Link href={`/invoices/new?sale=${id}`}>
            <Button variant="outline" size="sm"><FileText size={14} /> Create Invoice</Button>
          </Link>
        </div>
      </div>

      {/* Payment Progress */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
        <h2 className="font-semibold text-gray-900">Payment Summary</h2>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div className="bg-gray-50 rounded-lg p-3">
            <p className="text-xs text-gray-500">Sale Price</p>
            <p className="font-bold text-gray-900 text-lg">{formatCurrency(sale.sale_price)}</p>
          </div>
          <div className="bg-green-50 rounded-lg p-3">
            <p className="text-xs text-gray-500">Amount Paid</p>
            <p className="font-bold text-green-700 text-lg">{formatCurrency(totalPaid)}</p>
          </div>
          <div className="bg-red-50 rounded-lg p-3">
            <p className="text-xs text-gray-500">Outstanding</p>
            <p className="font-bold text-red-600 text-lg">{formatCurrency(outstanding)}</p>
          </div>
        </div>
        <div>
          <div className="flex justify-between text-xs text-gray-500 mb-1">
            <span>Payment Progress</span>
            <span>{pct.toFixed(1)}%</span>
          </div>
          <div className="bg-gray-100 rounded-full h-3">
            <div className="bg-amber-500 rounded-full h-3 transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      {/* Installment Schedule */}
      {schedule.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100">
            <Calendar size={16} className="text-amber-600" />
            <h3 className="font-semibold text-gray-900">Installment Schedule ({schedule.length})</h3>
          </div>
          <div className="divide-y divide-gray-100">
            {schedule.map(s => {
              const isOverdue = s.status === 'overdue'
              const isPaid = s.status === 'paid'
              const isPartial = s.status === 'partial'
              return (
                <div key={s.id} className="flex items-center justify-between px-5 py-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                      isPaid ? 'bg-green-100 text-green-700' :
                      isOverdue ? 'bg-red-100 text-red-700' :
                      isPartial ? 'bg-amber-100 text-amber-700' :
                      'bg-gray-100 text-gray-600'
                    }`}>
                      {s.installment_number === 0 ? 'D' : s.installment_number}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {s.installment_number === 0 ? 'Down Payment' : `Installment ${s.installment_number}`}
                      </p>
                      <p className="text-xs text-gray-400">Due {formatDate(s.due_date)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-sm font-semibold text-gray-900">{formatCurrency(s.amount)}</p>
                      <div className="flex items-center gap-2 justify-end mt-0.5">
                        {Number(s.paid_amount) > 0 && Number(s.paid_amount) < Number(s.amount) && (
                          <span className="text-xs text-gray-500">Paid {formatCurrency(s.paid_amount)}</span>
                        )}
                        <Badge status={s.status} />
                      </div>
                    </div>
                    {!isPaid && (
                      <button
                        onClick={() => generateInstallmentInvoice(s)}
                        className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded"
                        title="Generate invoice for this installment"
                      >
                        <FilePlus size={15} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Payments List */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <CreditCard size={16} className="text-amber-600" />
            <h3 className="font-semibold text-gray-900">Payments ({payments.length})</h3>
          </div>
          {outstanding > 0 && (
            <Button size="sm" onClick={() => setShowPayment(true)}><Plus size={14} /> Record Payment</Button>
          )}
        </div>
        {payments.length === 0 ? (
          <p className="text-sm text-gray-400 px-5 py-6">No payments recorded</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {payments.map(p => (
              <div key={p.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">{formatCurrency(p.amount)}</p>
                  <p className="text-xs text-gray-400">{p.payment_method ?? 'N/A'} · Ref: {p.reference_number ?? '—'}</p>
                </div>
                <p className="text-sm text-gray-500">{formatDate(p.payment_date)}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={showPayment} onClose={() => setShowPayment(false)} title="Record Payment">
        <PaymentForm saleId={id} onSuccess={() => { setShowPayment(false); load() }} onCancel={() => setShowPayment(false)} />
      </Modal>

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Sale">
        <SaleForm defaultValues={sale} onSuccess={() => { setShowEdit(false); load() }} onCancel={() => setShowEdit(false)} />
      </Modal>
    </div>
  )
}
