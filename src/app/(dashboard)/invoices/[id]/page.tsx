'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Download, Send, Edit2, Printer, MessageCircle, Trash2, CheckCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Invoice } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { PageLoader } from '@/components/ui/Spinner'
import { InvoiceForm } from '@/components/invoices/InvoiceForm'
import { formatCurrency, formatDate, calculateInvoiceTotals } from '@/lib/utils'

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [invoice, setInvoice]           = useState<Invoice | null>(null)
  const [loading, setLoading]           = useState(true)
  const [showEdit, setShowEdit]         = useState(false)
  const [showMarkPaid, setShowMarkPaid] = useState(false)
  const [sendingEmail, setSendingEmail] = useState(false)
  const [sendingWA, setSendingWA]       = useState(false)
  const [emailMsg, setEmailMsg]         = useState('')
  const [waMsg, setWaMsg]               = useState('')
  const [markPaidLoading, setMarkPaidLoading] = useState(false)
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    payment_date: new Date().toISOString().split('T')[0],
    payment_method: 'bank_transfer',
    reference_number: '',
  })
  const supabase = createClient()

  const load = async () => {
    const { data } = await supabase
      .from('invoices')
      .select('*, client:clients(*), sale:sales(*, property:properties(*))')
      .eq('id', id)
      .single()
    if (data) {
      const { data: items } = await supabase.from('invoice_items').select('*').eq('invoice_id', id)
      setInvoice({ ...data, items: items ?? [] })
    }
    setLoading(false)
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  // Pre-fill amount when modal opens
  useEffect(() => {
    if (showMarkPaid && invoice) {
      const items = (invoice.items as any[]) ?? []
      const parsed = items.map(i => ({ quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
      const totals = calculateInvoiceTotals(parsed, Number(invoice.vat_rate ?? 0), Number(invoice.discount ?? 0))
      setPaymentForm(f => ({ ...f, amount: totals.total.toString() }))
    }
  }, [showMarkPaid, invoice])

  const downloadPDF = async () => {
    if (!invoice) return
    const { generateInvoicePDF } = await import('@/components/pdf/generateInvoicePDF')
    await generateInvoicePDF(invoice)
  }

  const printInvoice = () => window.print()

  const sendEmail = async () => {
    if (!invoice) return
    setSendingEmail(true)
    setEmailMsg('')
    try {
      const { generateInvoicePDF } = await import('@/components/pdf/generateInvoicePDF')
      const pdfBase64 = await generateInvoicePDF(invoice, { returnBase64: true })
      const res = await fetch(`/api/invoices/${id}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdfBase64, pdfFilename: `${invoice.invoice_number}.pdf` }),
      })
      const body = await res.json()
      if (!res.ok) setEmailMsg(body.error ?? 'Failed to send email')
      else {
        setEmailMsg('Email sent — PDF attached')
        await supabase.from('invoices').update({ status: 'sent' }).eq('id', id)
        load()
      }
    } catch { setEmailMsg('Failed to send email') }
    finally { setSendingEmail(false) }
  }

  const sendWhatsApp = async () => {
    setSendingWA(true)
    setWaMsg('')
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateKey: 'invoice', invoiceId: id }),
      })
      const body = await res.json()
      if (!res.ok) setWaMsg(body.error ?? 'Failed to send WhatsApp')
      else setWaMsg('WhatsApp message sent successfully')
    } catch { setWaMsg('Failed to send WhatsApp message') }
    finally { setSendingWA(false) }
  }

  // ── Mark Paid: record payment + receipt + update invoice ───────────────────
  const handleMarkPaid = async () => {
    if (!invoice) return
    setMarkPaidLoading(true)
    try {
      const amount = parseFloat(paymentForm.amount)
      if (isNaN(amount) || amount <= 0) throw new Error('Enter a valid amount')

      // If invoice is linked to a sale — create a payment record + auto-receipt
      if (invoice.sale_id) {
        const { data: payment, error: payErr } = await supabase
          .from('payments')
          .insert({
            sale_id:          invoice.sale_id,
            amount,
            payment_date:     paymentForm.payment_date,
            payment_method:   paymentForm.payment_method || null,
            reference_number: paymentForm.reference_number || null,
          })
          .select()
          .single()
        if (payErr) throw payErr

        // Auto-create receipt
        await supabase.from('receipts').insert({
          payment_id: payment.id,
          client_id:  invoice.client_id,
        })
      } else {
        // No sale linked — create a standalone payment record via a direct receipt
        // We can't create a payment (requires sale_id) but we can note it in email history
        // Invoice status update below handles the paid flag
      }

      // Update invoice status
      await supabase.from('invoices').update({ status: 'paid' }).eq('id', id)
      setShowMarkPaid(false)
      load()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to mark as paid')
    } finally {
      setMarkPaidLoading(false)
    }
  }

  // ── Delete invoice ─────────────────────────────────────────────────────────
  const handleDelete = async () => {
    if (!confirm('Delete this invoice permanently? This cannot be undone.')) return
    await supabase.from('invoice_items').delete().eq('invoice_id', id)
    await supabase.from('invoices').delete().eq('id', id)
    router.push('/invoices')
  }

  if (loading) return <PageLoader />
  if (!invoice) return <div className="p-6 text-gray-500">Invoice not found</div>

  const items = (invoice.items as any[]) ?? []
  const parsedItems = items.map(i => ({ quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
  const totals = calculateInvoiceTotals(parsedItems, Number(invoice.vat_rate ?? 0), Number(invoice.discount ?? 0))
  const client = invoice.client as any
  const sale   = invoice.sale as any

  return (
    <div className="max-w-4xl space-y-5">
      {/* Header */}
      <div className="flex items-center gap-4 no-print">
        <button onClick={() => router.back()} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{invoice.invoice_number}</h1>
            <Badge status={invoice.status} />
          </div>
          <p className="text-sm text-gray-500">{client?.client_name} · Issued {formatDate(invoice.invoice_date)}</p>
        </div>
        <div className="flex gap-2 flex-wrap justify-end">
          {invoice.status !== 'paid' && (
            <Button variant="outline" size="sm" onClick={() => setShowMarkPaid(true)}>
              <CheckCircle size={14} /> Mark Paid
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={printInvoice}><Printer size={14} /> Print</Button>
          <Button variant="outline" size="sm" onClick={() => setShowEdit(true)}><Edit2 size={14} /> Edit</Button>
          <Button variant="outline" size="sm" loading={sendingEmail} onClick={sendEmail}><Send size={14} /> Email</Button>
          <Button variant="outline" size="sm" loading={sendingWA} onClick={sendWhatsApp}
            className="border-green-300 text-green-700 hover:bg-green-50">
            <MessageCircle size={14} /> WhatsApp
          </Button>
          <Button size="sm" onClick={downloadPDF}><Download size={14} /> Download PDF</Button>
          <button onClick={handleDelete} className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg" title="Delete invoice">
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {emailMsg && (
        <div className={`p-3 rounded-lg text-sm ${emailMsg.includes('sent') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {emailMsg}
        </div>
      )}
      {waMsg && (
        <div className={`p-3 rounded-lg text-sm ${waMsg.includes('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {waMsg}
        </div>
      )}

      {/* Invoice Preview */}
      <div id="invoice-print" className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden relative">
        <div className="bg-gray-900 text-white px-8 py-6 flex justify-between items-start">
          <div>
            <h2 className="text-xl font-bold">{process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'VITA NOVA GROUP'}</h2>
            <p className="text-gray-300 text-sm mt-1">{process.env.NEXT_PUBLIC_COMPANY_ADDRESS ?? 'No.8, Lake Chad Crescent, Maitama, Abuja.'}</p>
            {process.env.NEXT_PUBLIC_COMPANY_PHONE && <p className="text-gray-300 text-sm">{process.env.NEXT_PUBLIC_COMPANY_PHONE}</p>}
          </div>
          <div className="text-right">
            <p className="text-3xl font-bold tracking-wide">INVOICE</p>
            <p className="text-gray-300 font-mono mt-1">{invoice.invoice_number}</p>
          </div>
        </div>

        <div className="p-8">
          <div className="grid grid-cols-2 gap-8 mb-8">
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Bill To</p>
              <p className="font-semibold text-gray-900 text-base">{client?.client_name}</p>
              {client?.company_name && <p className="text-gray-600 text-sm">{client.company_name}</p>}
              {client?.email    && <p className="text-gray-500 text-sm">{client.email}</p>}
              {client?.phone    && <p className="text-gray-500 text-sm">{client.phone}</p>}
              {client?.address  && <p className="text-gray-500 text-sm">{client.address}</p>}
            </div>
            <div className="text-right">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Invoice Details</p>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between gap-8"><span className="text-gray-500">Invoice Date</span><span className="font-medium">{formatDate(invoice.invoice_date)}</span></div>
                <div className="flex justify-between gap-8"><span className="text-gray-500">Due Date</span><span className="font-medium">{formatDate(invoice.due_date)}</span></div>
                <div className="flex justify-between gap-8"><span className="text-gray-500">Status</span><Badge status={invoice.status} /></div>
                {sale?.property && (
                  <div className="flex justify-between gap-8">
                    <span className="text-gray-500">Property</span>
                    <span className="font-medium text-right">
                      {sale.property.estate_name}{sale.property.plot_number ? ` — ${sale.property.plot_number}` : ''}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <table className="w-full text-sm mb-6">
            <thead>
              <tr className="bg-gray-900 text-white">
                <th className="text-left px-4 py-3 font-semibold rounded-tl-lg">Description</th>
                <th className="text-center px-4 py-3 font-semibold w-20">Qty</th>
                <th className="text-right px-4 py-3 font-semibold w-36">Unit Price</th>
                <th className="text-right px-4 py-3 font-semibold w-36 rounded-tr-lg">Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item: any, i: number) => (
                <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-4 py-3 text-gray-800">{item.description}</td>
                  <td className="px-4 py-3 text-center text-gray-600">{Number(item.quantity).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-gray-600">{formatCurrency(item.unit_price)}</td>
                  <td className="px-4 py-3 text-right font-medium text-gray-900">{formatCurrency(Number(item.quantity) * Number(item.unit_price))}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-end">
            <div className="w-72 space-y-2 text-sm">
              <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{formatCurrency(totals.subtotal)}</span></div>
              {totals.discountAmount > 0 && <div className="flex justify-between text-red-600"><span>Discount</span><span>-{formatCurrency(totals.discountAmount)}</span></div>}
              {Number(invoice.vat_rate) > 0 && <div className="flex justify-between text-gray-600"><span>VAT ({invoice.vat_rate}%)</span><span>{formatCurrency(totals.vatAmount)}</span></div>}
              <div className="flex justify-between font-bold text-gray-900 border-t-2 border-gray-900 pt-2 text-base">
                <span>Total Due</span><span>{formatCurrency(totals.total)}</span>
              </div>
            </div>
          </div>

          {invoice.notes && (
            <div className="mt-8 pt-6 border-t border-gray-100">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Notes</p>
              <p className="text-sm text-gray-600">{invoice.notes}</p>
            </div>
          )}

          {invoice.status === 'paid' && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="border-8 border-green-500 text-green-500 text-6xl font-black rounded-lg px-6 py-2 rotate-[-20deg] opacity-20 tracking-widest">
                PAID
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit Invoice Modal */}
      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Invoice" size="xl">
        <InvoiceForm defaultValues={invoice} onSuccess={() => { setShowEdit(false); load() }} onCancel={() => setShowEdit(false)} />
      </Modal>

      {/* Mark Paid Modal */}
      <Modal open={showMarkPaid} onClose={() => setShowMarkPaid(false)} title="Record Payment & Mark Paid">
        <div className="space-y-4">
          <p className="text-sm text-gray-500">
            {invoice.sale_id
              ? 'This will record the payment, update the outstanding balance, and auto-generate a receipt.'
              : 'This invoice has no linked sale. Status will be updated to Paid.'}
          </p>
          <Input label="Amount Received (₦)" type="number" step="0.01" value={paymentForm.amount}
            onChange={e => setPaymentForm(f => ({ ...f, amount: e.target.value }))} required />
          <Input label="Payment Date" type="date" value={paymentForm.payment_date}
            onChange={e => setPaymentForm(f => ({ ...f, payment_date: e.target.value }))} required />
          <Select label="Payment Method" value={paymentForm.payment_method}
            onChange={e => setPaymentForm(f => ({ ...f, payment_method: e.target.value }))}
            options={[
              { value: 'bank_transfer', label: 'Bank Transfer' },
              { value: 'cash',          label: 'Cash' },
              { value: 'cheque',        label: 'Cheque' },
              { value: 'online',        label: 'Online Payment' },
              { value: 'other',         label: 'Other' },
            ]} />
          <Input label="Reference Number (optional)" value={paymentForm.reference_number}
            onChange={e => setPaymentForm(f => ({ ...f, reference_number: e.target.value }))}
            placeholder="e.g. TRX-001234" />
          <div className="flex gap-3 justify-end pt-2">
            <Button variant="outline" onClick={() => setShowMarkPaid(false)}>Cancel</Button>
            <Button loading={markPaidLoading} onClick={handleMarkPaid}>
              <CheckCircle size={14} /> Confirm Payment
            </Button>
          </div>
        </div>
      </Modal>

      <style jsx global>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white; }
        }
      `}</style>
    </div>
  )
}
