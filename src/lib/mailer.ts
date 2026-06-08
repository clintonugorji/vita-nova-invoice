import nodemailer from 'nodemailer'

export const FROM_NAME    = process.env.EMAIL_FROM_NAME    ?? 'Vita Nova Group'
export const FROM_ADDRESS = process.env.EMAIL_FROM_ADDRESS ?? process.env.GMAIL_USER ?? ''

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
  const user = process.env.GMAIL_USER
  const pass = process.env.GMAIL_APP_PASSWORD

  if (!user || !pass) throw new Error('Email not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD.')

  const transporter = nodemailer.createTransport({
    host:   'smtp.gmail.com',
    port:   465,
    secure: true,
    auth:   { user, pass },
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
