import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { createClient } from '@/lib/supabase/server'
import { sendEmail, isEmailConfigured } from '@/lib/mailer'
import { rateLimit } from '@/lib/rate-limit'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isEmailConfigured()) {
    return NextResponse.json({ error: 'Email not configured. Set SMTP_USER and SMTP_PASS.' }, { status: 501 })
  }

  const { id } = await params
  const supabase = await createClient()

  // Auth + rate limit (max 3 emails per invoice per 5 minutes per user)
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!rateLimit(`email-invoice:${user.id}:${id}`, 3, 5 * 60_000)) {
    return NextResponse.json({ error: 'Too many email attempts. Please wait a few minutes.' }, { status: 429 })
  }
  const { data: invoice, error } = await supabase
    .from('invoices')
    .select('*, client:clients(client_name, email), items:invoice_items(*)')
    .eq('id', id)
    .single()

  if (error || !invoice) {
    return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
  }

  const clientEmail = (invoice.client as any)?.email
  if (!clientEmail) {
    return NextResponse.json({ error: 'Client has no email address' }, { status: 400 })
  }

  const body = await req.json().catch(() => ({}))
  const { pdfBase64, pdfFilename } = body as { pdfBase64?: string; pdfFilename?: string }

  // Generate or reuse public token for client view link
  let publicToken = invoice.public_token as string | null
  if (!publicToken) {
    publicToken = randomUUID()
    await supabase.from('invoices').update({ public_token: publicToken }).eq('id', id)
  }

  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'VITA NOVA GROUP'
  const appUrl      = process.env.NEXT_PUBLIC_APP_URL ?? ''
  const viewUrl     = appUrl ? `${appUrl}/view/${publicToken}` : null

  const esc = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
  const clientName = esc((invoice.client as any)?.client_name ?? '')

  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background:#111827; color:white; padding:24px; border-radius:8px 8px 0 0;">
        <h1 style="margin:0; font-size:20px;">${companyName}</h1>
      </div>
      <div style="padding:24px; border:1px solid #e5e7eb; border-top:none; border-radius:0 0 8px 8px;">
        <p>Dear ${clientName},</p>
        <p>Please find your invoice <strong>${esc(invoice.invoice_number ?? '')}</strong> attached to this email.</p>
        <p><strong>Due Date:</strong> ${esc(invoice.due_date ?? '')}</p>
        ${viewUrl ? `
        <p style="margin-top:20px;">
          <a href="${viewUrl}"
            style="background:#111827;color:white;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;font-weight:600;">
            View Invoice Online
          </a>
        </p>
        <p style="color:#9ca3af;font-size:11px;margin-top:8px;">
          Or copy this link: ${viewUrl}
        </p>` : ''}
        <p style="color:#6b7280;font-size:12px;margin-top:20px;">This is an automated message from ${companyName}.</p>
      </div>
    </div>
  `

  try {
    await sendEmail({
      to: clientEmail,
      subject: `Invoice ${invoice.invoice_number} from ${companyName}`,
      html,
      attachments: pdfBase64 ? [{ filename: pdfFilename ?? `${invoice.invoice_number}.pdf`, content: pdfBase64 }] : undefined,
    })
  } catch (err: unknown) {
    const { logError } = await import('@/lib/logger')
    logError('Invoice email send failed', err, { invoiceId: id, userId: user.id })
    const msg = err instanceof Error ? err.message : String(err)
    // Record the failed attempt so delivery can be audited
    await supabase.from('email_history').insert({
      recipient_email: clientEmail,
      subject: `Invoice ${invoice.invoice_number}`,
      type: 'invoice',
      reference_id: id,
      status: 'failed',
    })
    return NextResponse.json({ error: msg }, { status: 500 })
  }

  await supabase.from('email_history').insert({
    recipient_email: clientEmail,
    subject: `Invoice ${invoice.invoice_number}`,
    type: 'invoice',
    reference_id: id,
    status: 'sent',
    sent_at: new Date().toISOString(),
  })

  return NextResponse.json({ success: true })
}
