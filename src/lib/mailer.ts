import nodemailer from 'nodemailer'

// Credentials: prefer GMAIL_* (what's configured), fall back to generic SMTP_*
export const EMAIL_USER = process.env.GMAIL_USER ?? process.env.SMTP_USER ?? ''
export const EMAIL_PASS = process.env.GMAIL_APP_PASSWORD ?? process.env.SMTP_PASS ?? ''

export const FROM_NAME    = process.env.EMAIL_FROM_NAME    ?? 'Vita Nova Group'
export const FROM_ADDRESS = process.env.EMAIL_FROM_ADDRESS ?? EMAIL_USER

// True when email is fully configured — used by route guards
export const isEmailConfigured = () => Boolean(EMAIL_USER && EMAIL_PASS)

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
  // Default to Gmail; override via SMTP_HOST/SMTP_PORT if using another provider
  const host = process.env.SMTP_HOST ?? 'smtp.gmail.com'
  const port = Number(process.env.SMTP_PORT ?? 587)
  const user = EMAIL_USER
  const pass = EMAIL_PASS

  if (!user || !pass) throw new Error('Email not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD.')

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // 465 = SSL, 587 = STARTTLS (Gmail uses 587)
    auth: { user, pass },
  })

  await transporter.sendMail({
    from:        `"${FROM_NAME}" <${FROM_ADDRESS || user}>`,
    to,
    subject,
    html,
    attachments: attachments?.map(a => ({
      filename:    a.filename,
      content:     Buffer.from(a.content, 'base64'),
      contentType: 'application/pdf',
    })),
  })
}
