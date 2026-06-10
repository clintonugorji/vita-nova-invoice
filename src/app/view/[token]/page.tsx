import { createAdminClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { calculateInvoiceTotals, formatCurrency, formatDate } from '@/lib/utils'

export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const admin = await createAdminClient()

  const { data: invoice } = await admin
    .from('invoices')
    .select('*, client:clients(*), sale:sales(*, property:properties(*)), items:invoice_items(*)')
    .eq('public_token', token)
    .is('deleted_at', null)
    .single()

  if (!invoice) notFound()

  const items       = (invoice.items as any[]) ?? []
  const parsedItems = items.map((i: any) => ({ quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
  const totals      = calculateInvoiceTotals(parsedItems, Number(invoice.vat_rate ?? 0), Number(invoice.discount ?? 0))
  const client      = invoice.client as any
  const sale        = invoice.sale as any

  const companyName    = process.env.NEXT_PUBLIC_COMPANY_NAME    ?? 'VITA NOVA GROUP'
  const companyAddress = process.env.NEXT_PUBLIC_COMPANY_ADDRESS ?? 'No.8, Lake Chad Crescent, Maitama, Abuja.'
  const companyPhone   = process.env.NEXT_PUBLIC_COMPANY_PHONE   ?? '+2348088880619'
  const companyEmail   = process.env.NEXT_PUBLIC_COMPANY_EMAIL   ?? 'info@vitanovagroup.ng'
  const bankName       = process.env.NEXT_PUBLIC_BANK_NAME       ?? 'Lotus Bank'
  const accountName    = process.env.NEXT_PUBLIC_ACCOUNT_NAME    ?? 'VITA NOVA GENERAL ENTERPRISES'
  const accountNo      = process.env.NEXT_PUBLIC_ACCOUNT_NO      ?? '1009179526'

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-3xl mx-auto">

        {/* Invoice Card */}
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden relative">

          {/* Header */}
          <div className="bg-gray-900 text-white px-8 py-7 flex justify-between items-start">
            <div>
              <h1 className="text-xl font-bold">{companyName}</h1>
              <p className="text-gray-300 text-sm mt-1">{companyAddress}</p>
              <p className="text-gray-300 text-sm">{companyPhone}</p>
              <p className="text-gray-300 text-sm">{companyEmail}</p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-black tracking-widest text-white">INVOICE</p>
              <p className="text-gray-300 font-mono text-sm mt-1">{invoice.invoice_number}</p>
              <span className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wide ${
                invoice.status === 'paid'    ? 'bg-green-500 text-white'  :
                invoice.status === 'overdue' ? 'bg-red-500 text-white'    :
                invoice.status === 'sent'    ? 'bg-blue-500 text-white'   :
                'bg-gray-500 text-white'
              }`}>
                {invoice.status}
              </span>
            </div>
          </div>

          <div className="p-8 space-y-8">
            {/* Bill To + Details */}
            <div className="grid grid-cols-2 gap-8">
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Bill To</p>
                <p className="font-bold text-gray-900 text-lg">{client?.client_name}</p>
                {client?.company_name && <p className="text-gray-600 text-sm">{client.company_name}</p>}
                {client?.email   && <p className="text-gray-500 text-sm mt-1">{client.email}</p>}
                {client?.phone   && <p className="text-gray-500 text-sm">{client.phone}</p>}
                {client?.address && <p className="text-gray-500 text-sm">{client.address}</p>}
              </div>
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Invoice Details</p>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between"><span className="text-gray-500">Invoice Date</span><span className="font-medium">{formatDate(invoice.invoice_date)}</span></div>
                  <div className="flex justify-between"><span className="text-gray-500">Due Date</span><span className="font-medium">{formatDate(invoice.due_date)}</span></div>
                  {sale?.property && (
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500">Property</span>
                      <span className="font-medium text-right">
                        {sale.property.estate_name}{sale.property.plot_number ? ` — Plot ${sale.property.plot_number}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="rounded-xl overflow-hidden border border-gray-100">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-900 text-white">
                    <th className="text-left px-4 py-3 font-semibold">Description</th>
                    <th className="text-center px-4 py-3 font-semibold w-16">Qty</th>
                    <th className="text-right px-4 py-3 font-semibold w-32">Unit Price</th>
                    <th className="text-right px-4 py-3 font-semibold w-32">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item: any, i: number) => (
                    <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-4 py-3 text-gray-800">{item.description}</td>
                      <td className="px-4 py-3 text-center text-gray-600">{Number(item.quantity).toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-gray-600">{formatCurrency(item.unit_price)}</td>
                      <td className="px-4 py-3 text-right font-medium">{formatCurrency(Number(item.quantity) * Number(item.unit_price))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="flex justify-end">
              <div className="w-64 space-y-2 text-sm">
                <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{formatCurrency(totals.subtotal)}</span></div>
                {totals.discountAmount > 0 && <div className="flex justify-between text-red-600"><span>Discount</span><span>-{formatCurrency(totals.discountAmount)}</span></div>}
                {Number(invoice.vat_rate) > 0 && <div className="flex justify-between text-gray-600"><span>VAT ({invoice.vat_rate}%)</span><span>{formatCurrency(totals.vatAmount)}</span></div>}
                <div className="flex justify-between font-bold text-gray-900 border-t-2 border-gray-900 pt-2 text-base">
                  <span>Total Due</span><span>{formatCurrency(totals.total)}</span>
                </div>
              </div>
            </div>

            {/* Notes */}
            {invoice.notes && (
              <div className="bg-gray-50 rounded-xl p-4">
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Notes</p>
                <p className="text-sm text-gray-600">{invoice.notes}</p>
              </div>
            )}

            {/* Bank Details */}
            <div className="bg-gray-50 rounded-xl p-5 border border-gray-200">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Payment Details</p>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div><p className="text-gray-400 text-xs uppercase">Bank</p><p className="font-semibold text-gray-900">{bankName}</p></div>
                <div><p className="text-gray-400 text-xs uppercase">Account Name</p><p className="font-semibold text-gray-900">{accountName}</p></div>
                <div><p className="text-gray-400 text-xs uppercase">Account Number</p><p className="font-semibold text-gray-900">{accountNo}</p></div>
              </div>
            </div>
          </div>

          {/* PAID watermark */}
          {invoice.status === 'paid' && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="border-8 border-green-500 text-green-500 text-6xl font-black rounded-lg px-6 py-2 rotate-[-20deg] opacity-15 tracking-widest">
                PAID
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-gray-400 text-xs mt-4">
          This is a secure invoice link from {companyName}. Do not share this link publicly.
        </p>
      </div>
    </div>
  )
}
