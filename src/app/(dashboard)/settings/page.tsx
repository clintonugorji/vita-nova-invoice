'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { User, Lock, CheckCircle, Mail, CalendarOff, Unlock, Database, Download, Bug } from 'lucide-react'
import { BRAND } from '@/config/branding'

const EXPORT_TABLES = [
  'clients', 'properties', 'sales', 'payments', 'invoices',
  'invoice_items', 'receipts', 'payment_schedules',
] as const

function rowsToCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const cols = Object.keys(rows[0])
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')
}

export default function SettingsPage() {
  const [loading, setLoading]   = useState(true)
  const [fullName, setFullName] = useState('')
  const [email, setEmail]       = useState('')
  const [nameMsg, setNameMsg]   = useState('')
  const [nameSaving, setNameSaving] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword]         = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwMsg, setPwMsg]     = useState('')
  const [pwSaving, setPwSaving] = useState(false)

  const [emailMsg, setEmailMsg] = useState('')
  const [emailChecking, setEmailChecking] = useState(false)
  const [emailSending, setEmailSending] = useState(false)
  const [testTo, setTestTo] = useState('')

  const [isAdmin, setIsAdmin] = useState(false)
  const [periods, setPeriods] = useState<{ period_month: string; closed_at: string }[]>([])
  const [closeMonth, setCloseMonth] = useState('')   // YYYY-MM from <input type="month">
  const [periodMsg, setPeriodMsg] = useState('')
  const [periodBusy, setPeriodBusy] = useState(false)

  const [exportBusy, setExportBusy] = useState(false)
  const [exportMsg, setExportMsg] = useState('')

  const [sentryBusy, setSentryBusy] = useState(false)
  const [sentryMsg, setSentryMsg] = useState('')
  // Baked at build time — true only when the DSN env var was set on deploy
  const sentryConfigured = Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN)

  const supabase = createClient()

  const loadPeriods = async () => {
    const { data } = await supabase.from('accounting_periods')
      .select('period_month, closed_at').order('period_month', { ascending: false })
    setPeriods(data ?? [])
  }

  const closePeriod = async () => {
    if (!closeMonth) { setPeriodMsg('error:Pick a month to close.'); return }
    if (!confirm(`Close ${closeMonth}? Payments, invoices and sale values dated in that month will be locked.`)) return
    setPeriodBusy(true); setPeriodMsg('')
    try {
      const { error } = await supabase.rpc('close_period', { p_month: `${closeMonth}-01` })
      if (error) throw error
      setPeriodMsg(`success:${closeMonth} closed. Historical figures for that month are now locked.`)
      setCloseMonth('')
      loadPeriods()
    } catch (err: unknown) {
      setPeriodMsg(`error:${err instanceof Error ? err.message : 'Failed to close period'}`)
    } finally { setPeriodBusy(false) }
  }

  const reopenPeriod = async (month: string) => {
    if (!confirm(`Reopen ${month.slice(0, 7)}? Entries dated in that month become editable again.`)) return
    setPeriodBusy(true); setPeriodMsg('')
    try {
      const { error } = await supabase.rpc('reopen_period', { p_month: month })
      if (error) throw error
      setPeriodMsg(`success:${month.slice(0, 7)} reopened.`)
      loadPeriods()
    } catch (err: unknown) {
      setPeriodMsg(`error:${err instanceof Error ? err.message : 'Failed to reopen period'}`)
    } finally { setPeriodBusy(false) }
  }

  const exportAllData = async () => {
    setExportBusy(true)
    setExportMsg('')
    try {
      const stamp = new Date().toISOString().slice(0, 10)
      let exported = 0
      for (const table of EXPORT_TABLES) {
        // page through the whole table; 1000 rows per request
        const rows: Record<string, unknown>[] = []
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from(table).select('*').range(from, from + 999)
          if (error) throw new Error(`${table}: ${error.message}`)
          rows.push(...(data ?? []))
          if (!data || data.length < 1000) break
        }
        if (!rows.length) continue
        const blob = new Blob([rowsToCsv(rows)], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${BRAND.name.toLowerCase()}-export-${stamp}-${table}.csv`
        a.click()
        URL.revokeObjectURL(url)
        exported++
        // small pause so the browser doesn't swallow rapid downloads
        await new Promise(r => setTimeout(r, 400))
      }
      setExportMsg(`success:Exported ${exported} table(s). Store the files somewhere safe outside this system (e.g. Google Drive).`)
    } catch (err: unknown) {
      setExportMsg(`error:${err instanceof Error ? err.message : 'Export failed'}`)
    } finally {
      setExportBusy(false)
    }
  }

  const testServerError = async () => {
    setSentryBusy(true)
    setSentryMsg('')
    try {
      const res = await fetch('/api/debug/sentry')
      if (res.status === 500) {
        setSentryMsg(`success:Server error thrown and captured by the error handler${sentryConfigured ? ' — it should appear in Sentry Issues within a minute.' : '. Add SENTRY_DSN in Vercel for it to reach Sentry.'}`)
      } else {
        const d = await res.json().catch(() => ({} as { error?: string }))
        setSentryMsg(`error:${d.error ?? `Unexpected response (${res.status})`}`)
      }
    } catch {
      setSentryMsg('success:Server error thrown — check Sentry Issues.')
    } finally {
      setSentryBusy(false)
    }
  }

  const testClientError = () => {
    setSentryMsg(`success:Client error thrown (visible in the browser console)${sentryConfigured ? ' — it should appear in Sentry Issues within a minute.' : '. Add NEXT_PUBLIC_SENTRY_DSN in Vercel for it to reach Sentry.'}`)
    // Throw outside React so it surfaces as a real uncaught error,
    // exactly what Sentry's global handler is meant to catch.
    setTimeout(() => {
      throw new Error(`Sentry client test error — triggered from Settings at ${new Date().toISOString()}`)
    }, 50)
  }

  const checkEmail = async () => {
    setEmailChecking(true)
    setEmailMsg('')
    try {
      const res = await fetch('/api/email/test')
      const data = await res.json()
      setEmailMsg(data.ok ? 'success:Connection verified — email is ready to send.' : `error:${data.error}`)
    } catch (err: unknown) {
      setEmailMsg(`error:${err instanceof Error ? err.message : 'Check failed'}`)
    } finally {
      setEmailChecking(false)
    }
  }

  const sendTest = async () => {
    setEmailSending(true)
    setEmailMsg('')
    try {
      const res = await fetch('/api/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testTo || undefined }),
      })
      const data = await res.json()
      setEmailMsg(data.ok ? `success:Test email sent to ${data.sentTo}. Check the inbox.` : `error:${data.error}`)
    } catch (err: unknown) {
      setEmailMsg(`error:${err instanceof Error ? err.message : 'Send failed'}`)
    } finally {
      setEmailSending(false)
    }
  }

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      setEmail(user.email ?? '')
      const { data } = await supabase.from('profiles').select('full_name, role').eq('id', user.id).single()
      setFullName(data?.full_name ?? '')
      if (data?.role === 'admin') {
        setIsAdmin(true)
        loadPeriods()
      }
      setLoading(false)
    }
    load()
  }, []) // eslint-disable-line

  const saveName = async () => {
    setNameSaving(true)
    setNameMsg('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')
      const { error } = await supabase.from('profiles').update({ full_name: fullName.trim() }).eq('id', user.id)
      if (error) throw error
      setNameMsg('Name updated successfully')
    } catch (err: unknown) {
      setNameMsg(err instanceof Error ? err.message : 'Failed to update name')
    } finally {
      setNameSaving(false)
    }
  }

  const savePassword = async () => {
    setPwSaving(true)
    setPwMsg('')
    try {
      if (newPassword.length < 8) throw new Error('Password must be at least 8 characters')
      if (newPassword !== confirmPassword) throw new Error('Passwords do not match')

      // Re-authenticate first
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
      if (signInErr) throw new Error('Current password is incorrect')

      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error

      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPwMsg('Password updated successfully')
    } catch (err: unknown) {
      setPwMsg(err instanceof Error ? err.message : 'Failed to update password')
    } finally {
      setPwSaving(false)
    }
  }

  if (loading) return <PageLoader />

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Account Settings</h1>
        <p className="text-sm text-gray-500 mt-0.5">Manage your profile and password</p>
      </div>

      {/* Profile */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <User size={16} className="text-gray-500" />
          <h2 className="font-semibold text-gray-900">Profile</h2>
        </div>
        <Input label="Full Name" value={fullName} onChange={e => setFullName(e.target.value)} />
        <Input label="Email Address" value={email} disabled className="opacity-60 cursor-not-allowed" />
        {nameMsg && (
          <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${nameMsg.includes('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {nameMsg.includes('success') && <CheckCircle size={14} />}
            {nameMsg}
          </div>
        )}
        <div className="flex justify-end">
          <Button loading={nameSaving} onClick={saveName}>Save Name</Button>
        </div>
      </div>

      {/* Password */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Lock size={16} className="text-gray-500" />
          <h2 className="font-semibold text-gray-900">Change Password</h2>
        </div>
        <Input label="Current Password" type="password" value={currentPassword}
          onChange={e => setCurrentPassword(e.target.value)} placeholder="••••••••" />
        <Input label="New Password" type="password" value={newPassword}
          onChange={e => setNewPassword(e.target.value)} placeholder="Min. 8 characters" />
        <Input label="Confirm New Password" type="password" value={confirmPassword}
          onChange={e => setConfirmPassword(e.target.value)} placeholder="Repeat new password" />
        {pwMsg && (
          <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${pwMsg.includes('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {pwMsg.includes('success') && <CheckCircle size={14} />}
            {pwMsg}
          </div>
        )}
        <div className="flex justify-end">
          <Button loading={pwSaving} onClick={savePassword}>Update Password</Button>
        </div>
      </div>

      {/* Email Diagnostics */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center gap-2 mb-2">
          <Mail size={16} className="text-gray-500" />
          <h2 className="font-semibold text-gray-900">Email</h2>
        </div>
        <p className="text-sm text-gray-500">
          Verify the mail server connection, or send yourself a test email to confirm everything works before sending to clients.
        </p>
        <Input
          label="Send test to (optional)"
          value={testTo}
          onChange={e => setTestTo(e.target.value)}
          placeholder={email || 'your@email.com'}
        />
        {emailMsg && (
          <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${emailMsg.startsWith('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {emailMsg.startsWith('success') && <CheckCircle size={14} className="shrink-0" />}
            <span>{emailMsg.replace(/^(success|error):/, '')}</span>
          </div>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="outline" loading={emailChecking} onClick={checkEmail}>Test Connection</Button>
          <Button loading={emailSending} onClick={sendTest}>Send Test Email</Button>
        </div>
      </div>

      {/* Accounting Periods — admin only */}
      {isAdmin && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <CalendarOff size={16} className="text-gray-500" />
            <h2 className="font-semibold text-gray-900">Accounting Periods</h2>
          </div>
          <p className="text-sm text-gray-500">
            Closing a month locks all payments, invoices and sale values dated in it, so past reports
            can never change. Corrections post to the current month via reversals/refunds.
          </p>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Month to close</label>
              <input
                type="month" value={closeMonth} onChange={e => setCloseMonth(e.target.value)}
                max={new Date().toISOString().slice(0, 7)}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-ink focus:ring-[3px] focus:ring-ink/10"
              />
            </div>
            <Button loading={periodBusy} onClick={closePeriod}><Lock size={14} /> Close Period</Button>
          </div>
          {periodMsg && (
            <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${periodMsg.startsWith('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
              {periodMsg.startsWith('success') && <CheckCircle size={14} className="shrink-0" />}
              <span>{periodMsg.replace(/^(success|error):/, '')}</span>
            </div>
          )}
          {periods.length > 0 && (
            <div className="border border-gray-100 rounded-lg divide-y divide-gray-100">
              {periods.map(p => (
                <div key={p.period_month} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="font-medium text-gray-900">
                    {new Date(p.period_month).toLocaleString('en', { month: 'long', year: 'numeric' })}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-400">closed {new Date(p.closed_at).toLocaleDateString()}</span>
                    <button onClick={() => reopenPeriod(p.period_month)}
                      className="flex items-center gap-1 text-xs text-gray-500 hover:text-amber-700 font-medium"
                      title="Reopen this period">
                      <Unlock size={12} /> Reopen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Data Export — admin only */}
      {isAdmin && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <Database size={16} className="text-gray-500" />
            <h2 className="font-semibold text-gray-900">Data Export</h2>
          </div>
          <p className="text-sm text-gray-500">
            Downloads every business table ({EXPORT_TABLES.join(', ')}) as CSV files.
            Run this monthly and store the files outside this system — it is your
            independent backup of all financial records.
          </p>
          {exportMsg && (
            <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${exportMsg.startsWith('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
              {exportMsg.startsWith('success') && <CheckCircle size={14} className="shrink-0" />}
              <span>{exportMsg.replace(/^(success|error):/, '')}</span>
            </div>
          )}
          <div className="flex justify-end">
            <Button loading={exportBusy} onClick={exportAllData}><Download size={14} /> Export All Data</Button>
          </div>
        </div>
      )}

      {/* Error Monitoring (Sentry) — admin only */}
      {isAdmin && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <Bug size={16} className="text-gray-500" />
            <h2 className="font-semibold text-gray-900">Error Monitoring</h2>
            <span className={`ml-auto text-xs font-medium px-2.5 py-0.5 rounded-full ${sentryConfigured ? 'bg-green-50 text-green-700 ring-1 ring-inset ring-green-600/10' : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10'}`}>
              {sentryConfigured ? 'Sentry connected' : 'Sentry not configured'}
            </span>
          </div>
          <p className="text-sm text-gray-500">
            Deliberately trigger a test error to prove crash reporting works end-to-end.
            Nothing breaks for other users — the error is contained to this test.
            {!sentryConfigured && ' To connect Sentry: create a free project at sentry.io, then add SENTRY_DSN and NEXT_PUBLIC_SENTRY_DSN in Vercel and redeploy.'}
          </p>
          {sentryMsg && (
            <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${sentryMsg.startsWith('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
              {sentryMsg.startsWith('success') && <CheckCircle size={14} className="shrink-0" />}
              <span>{sentryMsg.replace(/^(success|error):/, '')}</span>
            </div>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={testClientError}>Throw Client Error</Button>
            <Button variant="outline" loading={sentryBusy} onClick={testServerError}>Throw Server Error</Button>
          </div>
        </div>
      )}
    </div>
  )
}
