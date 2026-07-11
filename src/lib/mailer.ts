import nodemailer from 'nodemailer'
import { BRAND } from '@/config/branding'

// Two transports, picked automatically:
//  1. Brevo HTTP API  — preferred; used when BREVO_API_KEY is set. No SMTP,
//     no IP authorization issues on serverless hosts like Vercel.
//  2. SMTP (nodemailer) — fallback when SMTP_USER/SMTP_PASS are set instead.
const BREVO_API_KEY = process.env.BREVO_API_KEY ?? ''
const BREVO_API_URL = 'https://api.brevo.com/v3'

export const EMAIL_USER = process.env.SMTP_USER ?? process.env.GMAIL_USER ?? ''
export const EMAIL_PASS = process.env.SMTP_PASS ?? process.env.GMAIL_APP_PASSWORD ?? ''

const SMTP_HOST = process.env.SMTP_HOST ?? 'smtp-mail.outlook.com'
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 587)

export const FROM_NAME    = BRAND.emailName
export const FROM_ADDRESS = process.env.EMAIL_FROM_ADDRESS ?? EMAIL_USER

// True when email is fully configured — used by route guards
export const isEmailConfigured = () =>
  Boolean(BREVO_API_KEY && FROM_ADDRESS) || Boolean(EMAIL_USER && EMAIL_PASS)

const usingBrevo = () => Boolean(BREVO_API_KEY && FROM_ADDRESS)

interface MailInput {
  to: string
  subject: string
  html: string
  attachments?: { filename: string; content: string }[]   // content is base64
}

// ── Brevo HTTP API transport ─────────────────────────────────
async function brevoRequest(path: string, init?: RequestInit) {
  const res = await fetch(`${BREVO_API_URL}${path}`, {
    ...init,
    headers: {
      'api-key': BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...init?.headers,
    },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { message?: string; code?: string }
    throw new Error(friendlyBrevoError(res.status, body))
  }
  return res
}

function friendlyBrevoError(status: number, body: { message?: string; code?: string }): string {
  if (status === 401) {
    return 'Brevo rejected the API key. Confirm BREVO_API_KEY is correct and active (Brevo → SMTP & API → API keys), ' +
      'and that "Blocking unauthorized IP addresses" is deactivated for API keys (Profile → Security → Authorized IPs).'
  }
  if (status === 400 && /sender/i.test(body.message ?? '')) {
    return `Brevo rejected the sender "${FROM_ADDRESS}". Add and verify it under Brevo → Senders & Domains → Senders.`
  }
  return `Brevo error (${status}): ${body.message ?? 'unknown'}`
}

async function sendViaBrevo({ to, subject, html, attachments }: MailInput) {
  await brevoRequest('/smtp/email', {
    method: 'POST',
    body: JSON.stringify({
      sender: { name: FROM_NAME, email: FROM_ADDRESS },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      ...(attachments?.length
        ? { attachment: attachments.map(a => ({ name: a.filename, content: a.content })) }
        : {}),
    }),
  })
}

/** Validates the Brevo API key + account without sending. */
async function verifyBrevo(): Promise<{ ok: boolean; error?: string }> {
  try {
    await brevoRequest('/account')
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

// ── SMTP transport (fallback) ────────────────────────────────
function buildTransporter() {
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,   // 465 = implicit SSL, 587 = STARTTLS
    requireTLS: SMTP_PORT === 587,
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
    tls: { minVersion: 'TLSv1.2' },
    pool: true,
    maxConnections: 3,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
}

function friendlySmtpError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err)
  if (/535|5\.7\.\d|auth/i.test(raw)) {
    return new Error(
      'Email login rejected. Confirm SMTP_USER is the full email address and SMTP_PASS is a valid app password/SMTP key. ' +
      'If using Brevo SMTP, also deactivate IP blocking under Profile → Security → Authorized IPs.'
    )
  }
  if (/ETIMEDOUT|ECONNECTION|ECONNRESET|ENOTFOUND|timeout/i.test(raw)) {
    return new Error(`Could not reach the mail server (${SMTP_HOST}:${SMTP_PORT}). Check SMTP_HOST/SMTP_PORT. (${raw})`)
  }
  return new Error(raw)
}

async function sendViaSmtp({ to, subject, html, attachments }: MailInput) {
  const transporter = buildTransporter()
  try {
    await transporter.sendMail({
      from: `"${FROM_NAME}" <${FROM_ADDRESS || EMAIL_USER}>`,
      to,
      subject,
      html,
      attachments: attachments?.map(a => ({
        filename: a.filename,
        content: Buffer.from(a.content, 'base64'),
        contentType: 'application/pdf',
      })),
    })
  } catch (err) {
    throw friendlySmtpError(err)
  } finally {
    transporter.close()
  }
}

// ── Public API ───────────────────────────────────────────────
/** Verify the configured transport without sending. Returns ok or a clear reason. */
export async function verifyEmail(): Promise<{ ok: boolean; error?: string }> {
  if (!isEmailConfigured()) {
    return { ok: false, error: 'Email not configured. Set BREVO_API_KEY + EMAIL_FROM_ADDRESS, or SMTP_USER + SMTP_PASS.' }
  }
  if (usingBrevo()) return verifyBrevo()
  try {
    const t = buildTransporter()
    await t.verify()
    t.close()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: friendlySmtpError(err).message }
  }
}

export async function sendEmail(input: MailInput) {
  if (!isEmailConfigured()) {
    throw new Error('Email not configured. Set BREVO_API_KEY + EMAIL_FROM_ADDRESS, or SMTP_USER + SMTP_PASS.')
  }
  if (usingBrevo()) return sendViaBrevo(input)
  return sendViaSmtp(input)
}
