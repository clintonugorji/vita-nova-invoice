export const FROM_ADDRESS =
  process.env.EMAIL_FROM_ADDRESS ?? 'vitanovagroupng@outlook.com'

export const FROM_NAME =
  process.env.EMAIL_FROM_NAME ?? 'Vita Nova Group'

export const fromHeader = `"${FROM_NAME}" <${FROM_ADDRESS}>`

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
  const apiKey = process.env.BREVO_API_KEY ?? process.env.SMTP_PASS

  const body: Record<string, unknown> = {
    sender:  { name: FROM_NAME, email: FROM_ADDRESS },
    to:      [{ email: to }],
    subject,
    htmlContent: html,
  }

  if (attachments?.length) {
    body.attachment = attachments.map(a => ({
      name:    a.filename,
      content: a.content, // base64
    }))
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method:  'POST',
    headers: {
      'api-key':      apiKey ?? '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Brevo API error: ${err}`)
  }
}
