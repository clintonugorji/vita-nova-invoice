import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { verifyEmail, sendEmail, isEmailConfigured } from '@/lib/mailer'
import { BRAND } from '@/config/branding'

// GET  /api/email/test  → verifies SMTP connection (no email sent)
// POST /api/email/test  { to } → sends a real test email to `to`
// Both require an authenticated admin user.

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Unauthorized', status: 401 as const }
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { error: 'Admin only', status: 403 as const }
  return { user }
}

export async function GET() {
  const auth = await requireAdmin()
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status })

  if (!isEmailConfigured()) {
    return NextResponse.json({ ok: false, error: 'Email not configured. Set SMTP_USER and SMTP_PASS.' }, { status: 200 })
  }
  const result = await verifyEmail()
  return NextResponse.json(result)
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin()
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const { to } = await req.json().catch(() => ({})) as { to?: string }
  const recipient = to || (auth.user.email ?? '')
  if (!recipient) return NextResponse.json({ ok: false, error: 'No recipient email' }, { status: 400 })

  try {
    await sendEmail({
      to: recipient,
      subject: `${BRAND.name} — Email Test`,
      html: `<div style="font-family:sans-serif;padding:20px">
        <h2 style="color:#111827">Email is working ✅</h2>
        <p>This is a test message from your ${BRAND.name} system. If you received this, outgoing email is configured correctly.</p>
      </div>`,
    })
    return NextResponse.json({ ok: true, sentTo: recipient })
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}
