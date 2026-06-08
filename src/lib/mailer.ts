export const FROM_ADDRESS =
  process.env.EMAIL_FROM_ADDRESS ?? 'onboarding@resend.dev'

export const FROM_NAME =
  process.env.EMAIL_FROM_NAME ?? 'Vita Nova Group'

export async function sendEmail({
  to,
  subject,
  html,
  attachments,
}: {
  to: string
  subject: string
  html: string
  attachments?: { filename: string; content: string }[]
}) {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) throw new Error('RESEND_API_KEY is not set')

  const body: Record<string, unknown> = {
    from:    `${FROM_NAME} <${FROM_ADDRESS}>`,
    to:      [to],
    subject,
    html,
  }

  if (attachments?.length) {
    body.attachments = attachments.map(a => ({
      filename: a.filename,
      content:  a.content, // base64
    }))
  }

  const res = await fetch('https://api.resend.com/emails', {
    method:  'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Resend API error: ${err}`)
  }
}
