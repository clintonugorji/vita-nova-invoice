import nodemailer from 'nodemailer'

// Provider-agnostic SMTP config.
// Primary: SMTP_USER / SMTP_PASS (e.g. Outlook). Falls back to GMAIL_* for backward compat.
export const EMAIL_USER = process.env.SMTP_USER ?? process.env.GMAIL_USER ?? ''
export const EMAIL_PASS = process.env.SMTP_PASS ?? process.env.GMAIL_APP_PASSWORD ?? ''

// Default to Outlook; override SMTP_HOST/SMTP_PORT for any other provider.
const SMTP_HOST = process.env.SMTP_HOST ?? 'smtp-mail.outlook.com'
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 587)

export const FROM_NAME    = process.env.EMAIL_FROM_NAME    ?? 'Vita Nova Group'
export const FROM_ADDRESS = process.env.EMAIL_FROM_ADDRESS ?? EMAIL_USER

// True when email is fully configured — used by route guards
export const isEmailConfigured = () => Boolean(EMAIL_USER && EMAIL_PASS)

function buildTransporter() {
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,   // 465 = implicit SSL, 587 = STARTTLS (Outlook uses 587)
    requireTLS: SMTP_PORT === 587,
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
    tls: { minVersion: 'TLSv1.2' },
    // Pool keeps the connection warm and stable across multiple sends
    pool: true,
    maxConnections: 3,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
}

/** Turn cryptic SMTP errors into clear, actionable messages. */
function friendlyError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err)
  if (/535|5\.7\.\d|auth/i.test(raw)) {
    return new Error(
      'Email login rejected. Confirm SMTP_USER is the full email address and SMTP_PASS is a valid app password ' +
      '(Outlook requires 2-step verification + an app password, or "Authenticated SMTP" enabled on the mailbox).'
    )
  }
  if (/ETIMEDOUT|ECONNECTION|ECONNRESET|ENOTFOUND|timeout/i.test(raw)) {
    return new Error(`Could not reach the mail server (${SMTP_HOST}:${SMTP_PORT}). Check SMTP_HOST/SMTP_PORT. (${raw})`)
  }
  return new Error(raw)
}

/** Verify SMTP credentials/connection without sending. Returns ok or a clear reason. */
export async function verifyEmail(): Promise<{ ok: boolean; error?: string }> {
  if (!isEmailConfigured()) return { ok: false, error: 'Email not configured. Set SMTP_USER and SMTP_PASS.' }
  try {
    const t = buildTransporter()
    await t.verify()
    t.close()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: friendlyError(err).message }
  }
}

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
  if (!isEmailConfigured()) throw new Error('Email not configured. Set SMTP_USER and SMTP_PASS.')

  const transporter = buildTransporter()
  try {
    await transporter.sendMail({
      from:        `"${FROM_NAME}" <${FROM_ADDRESS || EMAIL_USER}>`,
      to,
      subject,
      html,
      attachments: attachments?.map(a => ({
        filename:    a.filename,
        content:     Buffer.from(a.content, 'base64'),
        contentType: 'application/pdf',
      })),
    })
  } catch (err) {
    throw friendlyError(err)
  } finally {
    transporter.close()
  }
}
