import { NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'

// Verify Meta's X-Hub-Signature-256 header
async function verifySignature(req: NextRequest, rawBody: string): Promise<boolean> {
  const appSecret = process.env.WHATSAPP_APP_SECRET
  if (!appSecret) return true // Skip if not configured (dev only)

  const signature = req.headers.get('x-hub-signature-256')
  if (!signature) return false

  const expected = 'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex')
  // Constant-time comparison to prevent timing attacks
  if (signature.length !== expected.length) return false
  let mismatch = 0
  for (let i = 0; i < signature.length; i++) {
    mismatch |= signature.charCodeAt(i) ^ expected.charCodeAt(i)
  }
  return mismatch === 0
}

// ── GET — Meta webhook verification ─────────────────────────────────────────
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const mode      = searchParams.get('hub.mode')
  const token     = searchParams.get('hub.verify_token')
  const challenge = searchParams.get('hub.challenge')

  if (mode === 'subscribe' && token === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge, { status: 200 })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

// ── POST — Incoming delivery status events ──────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text()

    // Verify request is genuinely from Meta
    if (!await verifySignature(req, rawBody)) {
      return new NextResponse('Unauthorized', { status: 401 })
    }

    const body = JSON.parse(rawBody) as Record<string, any>

    // Extract statuses from Meta's webhook payload
    const entries: any[] = body.entry ?? []
    const statusUpdates: Array<{
      waMessageId: string
      status: 'sent' | 'delivered' | 'read' | 'failed'
      timestamp: string
      errorMessage?: string
    }> = []

    for (const entry of entries) {
      for (const change of entry.changes ?? []) {
        const value = change.value ?? {}
        for (const status of value.statuses ?? []) {
          const s = status.status as string
          if (['sent', 'delivered', 'read', 'failed'].includes(s)) {
            statusUpdates.push({
              waMessageId:  status.id,
              status:       s as 'sent' | 'delivered' | 'read' | 'failed',
              timestamp:    new Date(Number(status.timestamp) * 1000).toISOString(),
              errorMessage: status.errors?.[0]?.title,
            })
          }
        }
      }
    }

    if (statusUpdates.length > 0) {
      const admin = await createAdminClient()
      for (const update of statusUpdates) {
        const fields: Record<string, string | null> = { status: update.status }
        if (update.status === 'delivered') fields.delivered_at = update.timestamp
        if (update.status === 'read')      fields.read_at      = update.timestamp
        if (update.status === 'failed') {
          fields.failed_at      = update.timestamp
          fields.error_message  = update.errorMessage ?? null
        }

        await (admin as any)
          .from('whatsapp_messages')
          .update(fields)
          .eq('wa_message_id', update.waMessageId)
      }
    }

    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('WhatsApp webhook error:', err)
    return NextResponse.json({ received: true }) // Always 200 to avoid Meta retries
  }
}
