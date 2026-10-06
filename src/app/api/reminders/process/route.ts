import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { BRAND } from '@/config/branding'

// Process pending installment reminders.
// Called by Vercel Cron (GET + "Authorization: Bearer <CRON_SECRET>" header),
// which Vercel injects automatically when CRON_SECRET env var is set.
export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization')
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Cron has no user session — use service-role client to bypass RLS
  const supabase = await createAdminClient()

  const { data: reminders, error } = await supabase
    .from('installment_reminders')
    .select('*, client:clients(client_name, phone, email), schedule:payment_schedules(installment_number, amount, paid_amount, due_date), sale:sales(property:properties(estate_name, plot_number))')
    .eq('status', 'pending')
    .lte('remind_at', new Date().toISOString().split('T')[0])
    .limit(50)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let sent = 0
  let skipped = 0
  let failed = 0

  for (const r of reminders ?? []) {
    const client = (r as any).client
    const schedule = (r as any).schedule
    const property = (r as any).sale?.property

    if (!client?.phone || !schedule) {
      await supabase.from('installment_reminders').update({
        status: 'skipped',
        error_message: !client?.phone ? 'No client phone' : 'No schedule data',
      }).eq('id', r.id)
      skipped++
      continue
    }

    const balance = Number(schedule.amount) - Number(schedule.paid_amount)
    const instLabel = schedule.installment_number > 0 ? `Installment ${schedule.installment_number}` : 'Down Payment'
    const propLabel = property ? `${property.estate_name}${property.plot_number ? ` Plot ${property.plot_number}` : ''}` : 'your property'

    // Only attempt to send if WhatsApp is configured
    if (r.channel === 'whatsapp' && process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
      try {
        const message = `Dear ${client.client_name},\n\nThis is a friendly reminder that ${instLabel} of NGN ${balance.toLocaleString('en-NG')} for ${propLabel} is due on ${schedule.due_date}.\n\nKindly arrange payment to avoid penalties.\n\n— ${BRAND.name}`

        const res = await fetch(`https://graph.facebook.com/v18.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: client.phone,
            type: 'text',
            text: { body: message },
          }),
        })

        if (!res.ok) {
          const errText = await res.text()
          await supabase.from('installment_reminders').update({
            status: 'failed',
            error_message: errText.slice(0, 200),
          }).eq('id', r.id)
          failed++
          continue
        }

        await supabase.from('installment_reminders').update({
          status: 'sent',
          sent_at: new Date().toISOString(),
        }).eq('id', r.id)
        sent++
      } catch (err: any) {
        await supabase.from('installment_reminders').update({
          status: 'failed',
          error_message: err.message?.slice(0, 200),
        }).eq('id', r.id)
        failed++
      }
    } else {
      // WhatsApp not configured — leave as pending, log
      skipped++
    }
  }

  return NextResponse.json({
    processed: reminders?.length ?? 0,
    sent,
    skipped,
    failed,
    note: process.env.WHATSAPP_ACCESS_TOKEN ? undefined : 'WhatsApp not configured — reminders queued only',
  })
}
