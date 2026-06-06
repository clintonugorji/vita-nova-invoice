import { formatCurrencyPDF } from '@/lib/utils'

const GRAPH_URL = 'https://graph.facebook.com/v18.0'

// ── Template definitions ─────────────────────────────────────────────────────
// Register these in Meta Business Manager → WhatsApp → Message Templates

export const WA_TEMPLATES = {
  invoice: {
    name: 'invoice_notification',
    // Body: "Hello {{1}}, your invoice {{2}} for {{3}} is ready. Due: {{4}}. — Vita Nova Group"
    params: (clientName: string, invoiceNumber: string, amount: number, dueDate: string) =>
      [clientName, invoiceNumber, formatCurrencyPDF(amount), dueDate],
  },
  payment_due: {
    name: 'payment_due_reminder',
    // Body: "Hello {{1}}, invoice {{2}} for {{3}} is due on {{4}}. Please arrange payment. — Vita Nova Group"
    params: (clientName: string, invoiceNumber: string, amount: number, dueDate: string) =>
      [clientName, invoiceNumber, formatCurrencyPDF(amount), dueDate],
  },
  overdue: {
    name: 'payment_overdue',
    // Body: "Hello {{1}}, invoice {{2}} for {{3}} is now overdue. Please contact us immediately. — Vita Nova Group"
    params: (clientName: string, invoiceNumber: string, amount: number) =>
      [clientName, invoiceNumber, formatCurrencyPDF(amount)],
  },
  payment_confirmation: {
    name: 'payment_confirmation',
    // Body: "Hello {{1}}, we have received your payment of {{2}} (Ref: {{3}}). Thank you! — Vita Nova Group"
    params: (clientName: string, amount: number, reference: string) =>
      [clientName, formatCurrencyPDF(amount), reference],
  },
} as const

export type WaTemplateKey = keyof typeof WA_TEMPLATES

// ── Send a template message ──────────────────────────────────────────────────

export async function sendWhatsAppTemplate({
  to,
  templateName,
  params,
  language = 'en_US',
}: {
  to: string
  templateName: string
  params: string[]
  language?: string
}): Promise<{ messageId: string } | { error: string }> {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID
  const accessToken   = process.env.WHATSAPP_ACCESS_TOKEN

  if (!phoneNumberId || !accessToken) {
    return { error: 'WhatsApp not configured. Set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN.' }
  }

  // Normalize: strip non-digits, ensure starts with country code
  const phone = to.replace(/\D/g, '')
  if (phone.length < 10) return { error: `Invalid phone number: ${to}` }

  const body = {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: templateName,
      language: { code: language },
      components: params.length > 0 ? [{
        type: 'body',
        parameters: params.map(text => ({ type: 'text', text })),
      }] : [],
    },
  }

  const res = await fetch(`${GRAPH_URL}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization:  `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  const data = await res.json() as Record<string, any>

  if (!res.ok || data.error) {
    return { error: data.error?.message ?? `WhatsApp API error ${res.status}` }
  }

  return { messageId: data.messages?.[0]?.id ?? '' }
}

// ── Normalize phone for WhatsApp (add +234 for Nigerian numbers) ─────────────

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  // Nigerian numbers: 080xxxxxxxx → 23480xxxxxxxx
  if (digits.startsWith('0') && digits.length === 11) {
    return '234' + digits.slice(1)
  }
  // Already has country code
  if (digits.length >= 12) return digits
  return digits
}
