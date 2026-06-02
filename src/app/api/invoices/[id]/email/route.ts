import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json({ error: 'Email service not configured. Set RESEND_API_KEY to enable.' }, { status: 501 })
  }

  const supabase = await createClient()
  const { data: invoice, error } = await supabase
    .from('invoices')
    .select('*, client:clients(client_name, email), items:invoice_items(*)')
    .eq('id', params.id)
    .single()

  if (error || !invoice) {
    return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
  }

  const clientEmail = (invoice.client as any)?.email
  if (!clientEmail) {
    return NextResponse.json({ error: 'Client has no email address' }, { status: 400 })
  }

  const { Resend } = await import('resend')
  const resend = new Resend(process.env.RESEND_API_KEY)

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ''
  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'VITA NOVA GROUP'

  const { error: sendError } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL ?? `noreply@${new URL(appUrl || 'http://localhost').hostname}`,
    to: clientEmail,
    subject: `Invoice ${invoice.invoice_number} from ${companyName}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background:#78350f; color:white; padding:24px; border-radius:8px 8px 0 0;">
          <h1 style="margin:0; font-size:20px;">${companyName}</h1>
        </div>
        <div style="padding:24px; border:1px solid #e5e7eb; border-top:none; border-radius:0 0 8px 8px;">
          <p>Dear ${(invoice.client as any)?.client_name},</p>
          <p>Please find your invoice <strong>${invoice.invoice_number}</strong> attached.</p>
          <p><strong>Due Date:</strong> ${invoice.due_date}</p>
          ${appUrl ? `<p><a href="${appUrl}/invoices/${invoice.id}" style="background:#d97706;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block;">View Invoice</a></p>` : ''}
          <p style="color:#6b7280;font-size:12px;">This is an automated message from ${companyName}.</p>
        </div>
      </div>
    `,
  })

  if (sendError) {
    return NextResponse.json({ error: 'Failed to send email' }, { status: 500 })
  }

  await supabase.from('email_history').insert({
    recipient_email: clientEmail,
    subject: `Invoice ${invoice.invoice_number}`,
    type: 'invoice',
    reference_id: params.id,
    status: 'sent',
    sent_at: new Date().toISOString(),
  })

  return NextResponse.json({ success: true })
}
