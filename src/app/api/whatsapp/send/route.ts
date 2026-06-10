import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sendWhatsAppTemplate, normalizePhone, WA_TEMPLATES, WaTemplateKey } from '@/lib/whatsapp'
import { rateLimit } from '@/lib/rate-limit'
import { calculateInvoiceTotals } from '@/lib/utils'

export async function POST(req: NextRequest) {
  if (!process.env.WHATSAPP_ACCESS_TOKEN) {
    return NextResponse.json({ error: 'WhatsApp not configured' }, { status: 501 })
  }

  const supabase = await createClient()

  // Auth check
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Rate limit: 10 messages per minute per user
  if (!rateLimit(`whatsapp-send:${user.id}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many WhatsApp messages. Please slow down.' }, { status: 429 })
  }

  const body = await req.json()
  const { templateKey, invoiceId, paymentId, clientId } = body as {
    templateKey: WaTemplateKey
    invoiceId?: string
    paymentId?: string
    clientId?: string
  }

  if (!templateKey || !WA_TEMPLATES[templateKey]) {
    return NextResponse.json({ error: 'Invalid template key' }, { status: 400 })
  }

  // ── Resolve client + build params ──────────────────────────────────────────

  let phone: string | null = null
  let clientName = 'Customer'
  let resolvedClientId = clientId ?? null
  let params: string[] = []

  if (templateKey === 'invoice' || templateKey === 'payment_due' || templateKey === 'overdue') {
    if (!invoiceId) return NextResponse.json({ error: 'invoiceId required' }, { status: 400 })

    const { data: invoice } = await supabase
      .from('invoices')
      .select('*, client:clients(client_name, phone), items:invoice_items(*)')
      .eq('id', invoiceId)
      .single()

    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })

    const client = invoice.client as any
    phone          = client?.phone ?? null
    clientName     = client?.client_name ?? 'Customer'
    resolvedClientId = invoice.client_id

    const items = (invoice.items as any[]) ?? []
    const parsedItems = items.map((i: any) => ({ quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
    const { total } = calculateInvoiceTotals(parsedItems, Number(invoice.vat_rate ?? 0), Number(invoice.discount ?? 0))

    if (templateKey === 'invoice') {
      params = WA_TEMPLATES.invoice.params(clientName, invoice.invoice_number, total, invoice.due_date)
    } else if (templateKey === 'payment_due') {
      params = WA_TEMPLATES.payment_due.params(clientName, invoice.invoice_number, total, invoice.due_date)
    } else {
      params = WA_TEMPLATES.overdue.params(clientName, invoice.invoice_number, total)
    }
  }

  if (templateKey === 'payment_confirmation') {
    if (!paymentId) return NextResponse.json({ error: 'paymentId required' }, { status: 400 })

    const { data: payment } = await supabase
      .from('payments')
      .select('*, sale:sales(client:clients(client_name, phone))')
      .eq('id', paymentId)
      .single()

    if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 })

    const client = (payment.sale as any)?.client
    phone          = client?.phone ?? null
    clientName     = client?.client_name ?? 'Customer'

    // Get client_id via sale
    const { data: sale } = await supabase
      .from('sales').select('client_id').eq('id', payment.sale_id).single()
    resolvedClientId = sale?.client_id ?? null

    params = WA_TEMPLATES.payment_confirmation.params(
      clientName,
      Number(payment.amount),
      payment.reference_number ?? payment.id.slice(0, 8).toUpperCase(),
    )
  }

  if (!phone) {
    return NextResponse.json({ error: 'Client has no phone number on record' }, { status: 400 })
  }

  const normalizedPhone = normalizePhone(phone)
  const template = WA_TEMPLATES[templateKey]

  // ── Send via WhatsApp API ───────────────────────────────────────────────────
  const result = await sendWhatsAppTemplate({
    to: normalizedPhone,
    templateName: template.name,
    params,
  })

  const status  = 'error' in result ? 'failed' : 'sent'
  const waMsgId = 'messageId' in result ? result.messageId : null
  const errMsg  = 'error' in result ? result.error : null

  // ── Log to whatsapp_messages ────────────────────────────────────────────────
  await supabase.from('whatsapp_messages').insert({
    client_id:     resolvedClientId,
    phone_number:  normalizedPhone,
    message_type:  templateKey,
    template_name: template.name,
    wa_message_id: waMsgId,
    reference_id:  invoiceId ?? paymentId ?? null,
    status,
    error_message: errMsg,
    sent_at:       new Date().toISOString(),
  })

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: 500 })
  }

  return NextResponse.json({ success: true, messageId: result.messageId })
}
