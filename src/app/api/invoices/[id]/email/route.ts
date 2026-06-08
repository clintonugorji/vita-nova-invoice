import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/mailer'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
    return NextResponse.json({ error: 'Email not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD.' }, { status: 501 })
  }

  const { id } = await params
  const supabase = await createClient()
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

  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'VITA NOVA GROUP'
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ''

  // Escape HTML to prevent injection in email body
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
        ${appUrl ? `<p><a href="${appUrl}/invoices/${esc(invoice.id)}" style="background:#111827;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block;">View Online</a></p>` : ''}
        <p style="color:#6b7280;font-size:12px;">This is an automated message from ${companyName}.</p>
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
    const msg = err instanceof Error ? err.message : String(err)
    console.error('Email send error:', msg)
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
