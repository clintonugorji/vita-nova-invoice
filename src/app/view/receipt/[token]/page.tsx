import { createAdminClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { formatCurrency, formatDate } from '@/lib/utils'

export default async function PublicReceiptPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const admin = await createAdminClient()

  const { data: receipt } = await admin
    .from('receipts')
    .select('*, client:clients(*), payment:payments(*, sale_id, sale:sales(*, property:properties(*)))')
    .eq('public_token', token)
    .single()

  if (!receipt) notFound()

  const client  = receipt.client as any
  const payment = receipt.payment as any
  const sale    = payment?.sale as any
  const property = sale?.property as any
  const saleId  = payment?.sale_id

  // Prefer the immutable snapshot (migration 013); fall back to live compute for legacy receipts
  const snapAmount    = receipt.amount != null ? Number(receipt.amount) : Number(payment?.amount ?? 0)
  const snapSalePrice = receipt.sale_price != null ? Number(receipt.sale_price)
    : (sale?.sale_price != null ? Number(sale.sale_price) : null)

  let totalPaid = 0
  let outstanding: number | null = receipt.outstanding_at_issue != null ? Number(receipt.outstanding_at_issue) : null
  let nextInstallment: any = null

  if (saleId) {
    const [{ data: pays }, { data: schedules }] = await Promise.all([
      admin.from('payments').select('amount').eq('sale_id', saleId),
      admin.from('payment_schedules').select('installment_number, amount, paid_amount, due_date').eq('sale_id', saleId).neq('status', 'paid').order('installment_number').limit(1),
    ])
    const livePaid = (pays ?? []).reduce((s: number, p: any) => s + Number(p.amount), 0)
    // Total paid at issue = snapshot sale price − snapshot outstanding, when the snapshot exists
    totalPaid = (snapSalePrice != null && outstanding != null) ? (snapSalePrice - outstanding) : livePaid
    if (outstanding === null && snapSalePrice != null) outstanding = Math.max(0, snapSalePrice - livePaid)
    if (schedules && schedules.length > 0) nextInstallment = schedules[0]
  }

  const companyName    = process.env.NEXT_PUBLIC_COMPANY_NAME    ?? 'VITA NOVA GROUP'
  const companyAddress = process.env.NEXT_PUBLIC_COMPANY_ADDRESS ?? 'No.8, Lake Chad Crescent, Maitama, Abuja.'
  const companyPhone   = process.env.NEXT_PUBLIC_COMPANY_PHONE   ?? '+2348088880619'
  const companyEmail   = process.env.NEXT_PUBLIC_COMPANY_EMAIL   ?? 'info@vitanovagroup.ng'
  const bankName       = process.env.NEXT_PUBLIC_BANK_NAME       ?? 'Lotus Bank'
  const accountName    = process.env.NEXT_PUBLIC_ACCOUNT_NAME    ?? 'VITA NOVA GENERAL ENTERPRISES'
  const accountNo      = process.env.NEXT_PUBLIC_ACCOUNT_NO      ?? '1009179526'

  const propertyLabel = receipt.property_label ?? (property
    ? `${property.estate_name}${property.plot_number ? ` — Plot ${property.plot_number}` : ''}${property.plot_size ? ` (${property.plot_size})` : ''}`
    : null)

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-3xl mx-auto">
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
              <p className="text-3xl font-black tracking-widest text-white">RECEIPT</p>
              <p className="text-gray-300 font-mono text-sm mt-1">{receipt.receipt_number}</p>
              <span className="inline-block mt-2 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wide bg-green-500 text-white">
                Paid
              </span>
            </div>
          </div>

          <div className="p-8 space-y-8">
            {/* Received From + Details */}
            <div className="grid grid-cols-2 gap-8">
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Received From</p>
                <p className="font-bold text-gray-900 text-lg">{client?.client_name}</p>
                {client?.company_name && <p className="text-gray-600 text-sm">{client.company_name}</p>}
                {client?.email && <p className="text-gray-500 text-sm mt-1">{client.email}</p>}
                {client?.phone && <p className="text-gray-500 text-sm">{client.phone}</p>}
              </div>
              <div>
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Payment Details</p>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between"><span className="text-gray-500">Date</span><span className="font-medium">{formatDate(payment?.payment_date ?? receipt.created_at)}</span></div>
                  <div className="flex justify-between"><span className="text-gray-500">Method</span><span className="font-medium">{(payment?.payment_method ?? 'N/A').replace('_', ' ').toUpperCase()}</span></div>
                  <div className="flex justify-between"><span className="text-gray-500">Reference</span><span className="font-medium">{payment?.reference_number ?? '—'}</span></div>
                </div>
              </div>
            </div>

            {/* Amount Paid */}
            <div className="bg-gray-900 rounded-xl px-6 py-5 text-center">
              <p className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Amount Paid</p>
              <p className="text-4xl font-black text-white mt-1">{formatCurrency(snapAmount)}</p>
            </div>

            {/* Property */}
            {propertyLabel && (
              <div className="bg-gray-50 rounded-xl p-5 border border-gray-200">
                <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Property</p>
                <p className="font-semibold text-gray-900">{propertyLabel}</p>
                {snapSalePrice != null && <p className="text-sm text-gray-500 mt-1">Sale Price: {formatCurrency(snapSalePrice)}</p>}
              </div>
            )}

            {/* Account Summary */}
            {outstanding !== null && (
              <div className="rounded-xl overflow-hidden border border-gray-100">
                <div className="bg-gray-900 text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider">Account Summary</div>
                <div className="divide-y divide-gray-100 text-sm">
                  <div className="flex justify-between px-4 py-3"><span className="text-gray-500">Sale Price</span><span className="font-medium">{formatCurrency(snapSalePrice ?? 0)}</span></div>
                  <div className="flex justify-between px-4 py-3"><span className="text-gray-500">Total Paid To Date</span><span className="font-semibold text-green-600">{formatCurrency(totalPaid)}</span></div>
                  <div className="flex justify-between px-4 py-3 bg-red-50"><span className="font-bold text-gray-900">Outstanding Balance</span><span className="font-bold text-red-600 text-base">{formatCurrency(outstanding)}</span></div>
                </div>
              </div>
            )}

            {/* Next Installment */}
            {nextInstallment && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-5">
                <p className="text-xs font-bold text-blue-700 uppercase tracking-wider mb-1">Next Installment Due</p>
                <div className="flex items-end justify-between">
                  <div>
                    <p className="font-bold text-gray-900">
                      {nextInstallment.installment_number > 0 ? `Installment ${nextInstallment.installment_number}` : 'Down Payment'}
                    </p>
                    <p className="text-sm text-blue-700 mt-0.5">Due {formatDate(nextInstallment.due_date)}</p>
                  </div>
                  <p className="text-xl font-black text-blue-700">
                    {formatCurrency(Number(nextInstallment.amount) - Number(nextInstallment.paid_amount))}
                  </p>
                </div>
              </div>
            )}

            {/* Bank Details */}
            <div className="bg-gray-50 rounded-xl p-5 border border-gray-200">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">For Further Payments</p>
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div><p className="text-gray-400 text-xs uppercase">Bank</p><p className="font-semibold text-gray-900">{bankName}</p></div>
                <div><p className="text-gray-400 text-xs uppercase">Account Name</p><p className="font-semibold text-gray-900">{accountName}</p></div>
                <div><p className="text-gray-400 text-xs uppercase">Account Number</p><p className="font-semibold text-gray-900">{accountNo}</p></div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-center text-gray-400 text-xs mt-4">
          This is a secure receipt link from {companyName}. Do not share this link publicly.
        </p>
      </div>
    </div>
  )
}
