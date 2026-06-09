import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/mailer'
import { rateLimit } from '@/lib/rate-limit'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
    return NextResponse.json({ error: 'Email not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD.' }, { status: 501 })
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
    .select('*, client:clients(client_name, email), payment:payments(*, sale:sales(*, property:properties(*)))')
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
  const payment = receipt.payment as any

  const esc = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  const clientName = esc((receipt.client as any)?.client_name ?? '')

  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background:#111827; color:white; padding:24px; border-radius:8px 8px 0 0;">
        <h1 style="margin:0; font-size:20px;">${companyName}</h1>
      </div>
      <div style="padding:24px; border:1px solid #e5e7eb; border-top:none; border-radius:0 0 8px 8px;">
        <p>Dear ${clientName},</p>
        <p>We acknowledge receipt of your payment. Please find your receipt <strong>${esc(receipt.receipt_number ?? '')}</strong> attached to this email.</p>
        ${payment ? `<p><strong>Amount:</strong> NGN ${Number(payment.amount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</p>` : ''}
        ${payment ? `<p><strong>Payment Date:</strong> ${esc(payment.payment_date ?? '')}</p>` : ''}
        <p style="color:#6b7280;font-size:12px;">This is an automated message from ${companyName}.</p>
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
