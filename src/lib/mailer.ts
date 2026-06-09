import nodemailer from 'nodemailer'

export const FROM_NAME    = process.env.EMAIL_FROM_NAME    ?? 'Vita Nova Group'
export const FROM_ADDRESS = process.env.EMAIL_FROM_ADDRESS ?? process.env.SMTP_USER ?? ''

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
  const host = process.env.SMTP_HOST ?? 'smtp-mail.outlook.com'
  const port = Number(process.env.SMTP_PORT ?? 587)
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS

  if (!user || !pass) throw new Error('Email not configured. Set SMTP_USER and SMTP_PASS.')

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    tls: { ciphers: 'SSLv3' },
  })

  await transporter.sendMail({
    from:        `"${FROM_NAME}" <${user}>`,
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
