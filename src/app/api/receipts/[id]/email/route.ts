import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sendEmail, isEmailConfigured } from '@/lib/mailer'
import { rateLimit } from '@/lib/rate-limit'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isEmailConfigured()) {
    return NextResponse.json({ error: 'Email not configured. Set SMTP_USER and SMTP_PASS.' }, { status: 501 })
  }

  const { id } = await params
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!rateLimit(`email-receipt:${user.id}:${id}`, 3, 5 * 60_000)) {
    return NextResponse.json({ error: 'Too many email attempts. Please wait a few minutes.' }, { status: 429 })
  }
  const { data: receipt, error } = await supabase
    .from('receipts')
    .select('*, client:clients(client_name, email), payment:payments(*, sale_id, sale:sales(*, property:properties(*)))')
    .eq('id', id)
    .single()

  if (error || !receipt) {
    return NextResponse.json({ error: 'Receipt not found' }, { status: 404 })
  }

  const clientEmail = (receipt.client as any)?.email
  if (!clientEmail) {
    return NextResponse.json({ error: 'Client has no email address' }, { status: 400 })
  }

  const body = await req.json().catch(() => ({}))
  const { pdfBase64, pdfFilename } = body as { pdfBase64?: string; pdfFilename?: string }

  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'VITA NOVA GROUP'
  const appUrl      = process.env.NEXT_PUBLIC_APP_URL ?? ''
  const viewUrl     = appUrl && (receipt as any).public_token ? `${appUrl}/view/receipt/${(receipt as any).public_token}` : null
  const payment = receipt.payment as any
  const sale = payment?.sale
  const saleId = payment?.sale_id

  // Prefer the immutable snapshot (migration 013); fall back to live compute for legacy receipts
  const snapSalePrice = (receipt as any).sale_price != null ? Number((receipt as any).sale_price)
    : (sale?.sale_price != null ? Number(sale.sale_price) : null)
  let totalPaid = 0
  let outstanding: number | null = (receipt as any).outstanding_at_issue != null ? Number((receipt as any).outstanding_at_issue) : null
  let nextInstallment: any = null

  if (saleId) {
    const [{ data: pays }, { data: schedules }] = await Promise.all([
      supabase.from('payments').select('amount').eq('sale_id', saleId),
      supabase.from('payment_schedules').select('installment_number, amount, paid_amount, due_date').eq('sale_id', saleId).neq('status', 'paid').order('installment_number').limit(1),
    ])
    const livePaid = (pays ?? []).reduce((s, p) => s + Number(p.amount), 0)
    totalPaid = (snapSalePrice != null && outstanding != null) ? (snapSalePrice - outstanding) : livePaid
    if (outstanding === null && snapSalePrice != null) outstanding = Math.max(0, snapSalePrice - livePaid)
    if (schedules && schedules.length > 0) nextInstallment = schedules[0]
  }

  const fmt = (n: number) => `NGN ${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const esc = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  const clientName = esc((receipt.client as any)?.client_name ?? '')
  const property = sale?.property
  const propertyLabel = (receipt as any).property_label
    ? esc((receipt as any).property_label)
    : (property ? `${esc(property.estate_name ?? '')}${property.plot_number ? ` — Plot ${esc(property.plot_number)}` : ''}${property.plot_size ? ` (${esc(property.plot_size)})` : ''}` : '')

  const html = `
    <div style="font-family: sans-serif; max-width: 640px; margin: 0 auto; color:#111827;">
      <div style="background:#111827; color:white; padding:24px; border-radius:8px 8px 0 0;">
        <h1 style="margin:0; font-size:20px;">${companyName}</h1>
        <p style="margin:4px 0 0; font-size:12px; color:#d1d5db;">Payment Confirmation</p>
      </div>
      <div style="padding:24px; border:1px solid #e5e7eb; border-top:none; border-radius:0 0 8px 8px;">
        <p>Dear ${clientName},</p>
        <p>We acknowledge receipt of your payment. Receipt <strong>${esc(receipt.receipt_number ?? '')}</strong> is attached.</p>

        <div style="background:#fffbeb; border:1px solid #fcd34d; border-radius:8px; padding:16px; margin:20px 0;">
          <p style="margin:0; font-size:12px; color:#92400e; font-weight:600;">AMOUNT RECEIVED</p>
          <p style="margin:4px 0 0; font-size:24px; font-weight:bold; color:#111827;">${fmt((receipt as any).amount != null ? Number((receipt as any).amount) : Number(payment?.amount ?? 0))}</p>
          <p style="margin:6px 0 0; font-size:12px; color:#6b7280;">on ${esc(payment?.payment_date ?? '')}</p>
        </div>

        ${propertyLabel ? `
        <div style="background:#f9fafb; border-radius:6px; padding:12px; margin:16px 0;">
          <p style="margin:0; font-size:11px; color:#6b7280; font-weight:600;">PROPERTY</p>
          <p style="margin:4px 0 0; font-size:14px; font-weight:600; color:#111827;">${propertyLabel}</p>
        </div>` : ''}

        ${outstanding !== null ? `
        <table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:13px;">
          <tr><td style="padding:6px 0; color:#6b7280;">Sale Price</td><td style="text-align:right; font-weight:600;">${fmt(snapSalePrice ?? 0)}</td></tr>
          <tr><td style="padding:6px 0; color:#6b7280;">Total Paid To Date</td><td style="text-align:right; font-weight:600; color:#16a34a;">${fmt(totalPaid)}</td></tr>
          <tr style="border-top:1px solid #e5e7eb;"><td style="padding:10px 0; color:#111827; font-weight:700;">Outstanding Balance</td><td style="text-align:right; font-weight:700; color:#dc2626; font-size:15px;">${fmt(outstanding)}</td></tr>
        </table>` : ''}

        ${nextInstallment ? `
        <div style="background:#eff6ff; border:1px solid #93c5fd; border-radius:8px; padding:14px; margin:16px 0;">
          <p style="margin:0; font-size:11px; color:#1e40af; font-weight:600;">NEXT INSTALLMENT DUE</p>
          <p style="margin:4px 0 0; font-size:15px; font-weight:bold; color:#111827;">
            ${nextInstallment.installment_number > 0 ? `Installment ${nextInstallment.installment_number}` : 'Down Payment'}
            — ${fmt(Number(nextInstallment.amount) - Number(nextInstallment.paid_amount))}
          </p>
          <p style="margin:4px 0 0; font-size:12px; color:#1e40af;">Due ${esc(nextInstallment.due_date)}</p>
        </div>` : ''}

        ${viewUrl ? `
        <p style="margin-top:24px;">
          <a href="${viewUrl}" style="background:#111827;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;font-weight:600;">
            View Receipt Online
          </a>
        </p>
        <p style="color:#9ca3af;font-size:11px;margin-top:8px;">Or copy this link: ${viewUrl}</p>` : ''}

        <p style="color:#6b7280;font-size:12px; margin-top:24px;">This is an automated message from ${companyName}. Please reply if you have any questions.</p>
      </div>
    </div>
  `

  try {
    await sendEmail({
      to: clientEmail,
      subject: `Receipt ${receipt.receipt_number} from ${companyName}`,
      html,
      attachments: pdfBase64 ? [{ filename: pdfFilename ?? `${receipt.receipt_number}.pdf`, content: pdfBase64 }] : undefined,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('Email send error:', msg)
    // Record the failed attempt so delivery can be audited
    await supabase.from('email_history').insert({
      recipient_email: clientEmail,
      subject: `Receipt ${receipt.receipt_number}`,
      type: 'receipt',
      reference_id: id,
      status: 'failed',
    })
    return NextResponse.json({ error: msg }, { status: 500 })
  }

  await supabase.from('email_history').insert({
    recipient_email: clientEmail,
    subject: `Receipt ${receipt.receipt_number}`,
    type: 'receipt',
    reference_id: id,
    status: 'sent',
    sent_at: new Date().toISOString(),
  })

  return NextResponse.json({ success: true })
}
