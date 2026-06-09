'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { User, Lock, CheckCircle, Mail } from 'lucide-react'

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

  const supabase = createClient()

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
      const { data } = await supabase.from('profiles').select('full_name').eq('id', user.id).single()
      setFullName(data?.full_name ?? '')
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
    </div>
  )
}
