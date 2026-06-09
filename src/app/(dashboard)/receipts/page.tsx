'use client'
import { useEffect, useState } from 'react'
import { Receipt, Download, Send, MessageCircle, Link2, Check } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { PageLoader } from '@/components/ui/Spinner'
import { Button } from '@/components/ui/Button'
import { formatCurrency, formatDate } from '@/lib/utils'

export default function ReceiptsPage() {
  const [receipts, setReceipts]   = useState<any[]>([])
  const [loading, setLoading]     = useState(true)
  const [search, setSearch]       = useState('')
  const [sending, setSending]     = useState<string | null>(null)
  const [sendingWA, setSendingWA] = useState<string | null>(null)
  const [copied, setCopied]       = useState<string | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('receipts')
        .select('*, public_token, client:clients(client_name, email, phone), payment:payments(amount, payment_date, payment_method, reference_number, sale_id, sale:sales(sale_price, property:properties(estate_name, plot_number, plot_size)))')
        .order('created_at', { ascending: false })
      setReceipts(data ?? [])
      setLoading(false)
    }
    load()
  }, []) // eslint-disable-line

  const buildReceiptPayload = async (receipt: any) => {
    const payment = receipt.payment
    const sale = payment?.sale
    const saleId = payment?.sale_id

    let total_paid: number | undefined
    let outstanding: number | undefined
    let next_installment_number: number | undefined
    let next_installment_amount: number | undefined
    let next_installment_due: string | undefined

    if (saleId) {
      const [{ data: pays }, { data: nextInst }] = await Promise.all([
        supabase.from('payments').select('amount').eq('sale_id', saleId),
        supabase.from('payment_schedules').select('installment_number, amount, paid_amount, due_date').eq('sale_id', saleId).neq('status', 'paid').order('installment_number').limit(1),
      ])
      total_paid = (pays ?? []).reduce((s, p) => s + Number(p.amount), 0)
      if (sale?.sale_price) outstanding = Math.max(0, Number(sale.sale_price) - total_paid)
      if (nextInst && nextInst.length > 0) {
        const n = nextInst[0]
        next_installment_number = n.installment_number
        next_installment_amount = Number(n.amount) - Number(n.paid_amount)
        next_installment_due = n.due_date
      }
    }

    return {
      receipt_number: receipt.receipt_number,
      payment_date: payment?.payment_date ?? '',
      amount: Number(payment?.amount ?? 0),
      payment_method: payment?.payment_method,
      reference_number: payment?.reference_number,
      client_name: receipt.client?.client_name ?? '',
      client_email: receipt.client?.email,
      client_phone: receipt.client?.phone,
      property_name: sale?.property?.estate_name,
      plot_number: sale?.property?.plot_number,
      plot_size: sale?.property?.plot_size,
      sale_price: sale?.sale_price ? Number(sale.sale_price) : undefined,
      total_paid,
      outstanding,
      next_installment_number,
      next_installment_amount,
      next_installment_due,
    }
  }

  const downloadPDF = async (receipt: any) => {
    const { generateReceiptPDF } = await import('@/components/pdf/generateReceiptPDF')
    const payload = await buildReceiptPayload(receipt)
    await generateReceiptPDF(payload)
  }

  const copyViewLink = async (r: any) => {
    if (!r.public_token) { alert('No public link available. Run migration 011 first.'); return }
    const url = `${window.location.origin}/view/receipt/${r.public_token}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(r.id)
      setTimeout(() => setCopied(null), 2000)
    } catch {
      window.open(url, '_blank')
    }
  }

  const sendWhatsApp = async (r: any) => {
    setSendingWA(r.id)
    try {
      await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateKey: 'payment_confirmation', paymentId: r.payment?.id }),
      })
    } finally {
      setSendingWA(null)
    }
  }

  const sendEmail = async (receiptId: string) => {
    setSending(receiptId)
    try {
      const receipt = receipts.find(r => r.id === receiptId)
      let pdfBase64: string | undefined
      let pdfFilename = 'receipt.pdf'

      if (receipt) {
        const { generateReceiptPDF } = await import('@/components/pdf/generateReceiptPDF')
        const payload = await buildReceiptPayload(receipt)
        const result = await generateReceiptPDF(payload, { returnBase64: true })
        pdfBase64 = result as string
        pdfFilename = `${receipt.receipt_number}.pdf`
      }

      await fetch(`/api/receipts/${receiptId}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdfBase64, pdfFilename }),
      })
    } finally {
      setSending(null)
    }
  }

  if (loading) return <PageLoader />

  const filtered = receipts.filter(r => {
    const q = search.toLowerCase()
    if (!q) return true
    return (
      r.receipt_number?.toLowerCase().includes(q) ||
      r.client?.client_name?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Receipts</h1>
          <p className="text-sm text-gray-500">{receipts.length} total receipts</p>
        </div>
      </div>

      <input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search by receipt number or client..."
        className="w-full sm:w-80 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
      />

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="text-center py-16">
            <Receipt size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No receipts found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Receipt #</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Client</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Amount</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Property</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Date</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(r => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs text-gray-700">{r.receipt_number}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{r.client?.client_name}</p>
                      <p className="text-xs text-gray-400">{r.client?.email}</p>
                    </td>
                    <td className="px-4 py-3 font-semibold text-green-700">{formatCurrency(r.payment?.amount ?? 0)}</td>
                    <td className="px-4 py-3 text-gray-500 hidden md:table-cell">
                      {r.payment?.sale?.property ? `${r.payment.sale.property.estate_name} — ${r.payment.sale.property.plot_number}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-400 hidden lg:table-cell">{formatDate(r.payment?.payment_date ?? r.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <button onClick={() => downloadPDF(r)} className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded" title="Download PDF">
                          <Download size={15} />
                        </button>
                        <button onClick={() => copyViewLink(r)} className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded" title="Copy view link">
                          {copied === r.id ? <Check size={15} className="text-green-600" /> : <Link2 size={15} />}
                        </button>
                        <button onClick={() => sendEmail(r.id)} disabled={sending === r.id} className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded disabled:opacity-50" title="Send by email">
                          <Send size={15} />
                        </button>
                        <button onClick={() => sendWhatsApp(r)} disabled={sendingWA === r.id} className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded disabled:opacity-50" title="Send via WhatsApp">
                          <MessageCircle size={15} />
                        </button>
                      </div>
                    </td>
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
