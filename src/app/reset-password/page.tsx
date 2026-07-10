'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

export default function ResetPasswordPage() {
  const [password, setPassword]       = useState('')
  const [confirm, setConfirm]         = useState('')
  const [error, setError]             = useState('')
  const [info, setInfo]               = useState('')
  const [loading, setLoading]         = useState(false)
  const router   = useRouter()
  const supabase = createClient()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setInfo('')
    if (password.length < 8) { setError('Password must be at least 8 characters'); return }
    if (password !== confirm) { setError('Passwords do not match'); return }
    setLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setInfo('Password updated. Redirecting to sign in...')
      setTimeout(() => { router.push('/login') }, 1500)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-surface p-4 overflow-hidden">
      <div className="animate-blob absolute -top-40 -right-40 w-[32rem] h-[32rem] rounded-full bg-gradient-to-br from-amber-300/40 to-rose-400/30 blur-3xl" aria-hidden />
      <div className="animate-blob-slow absolute -bottom-40 -left-40 w-[32rem] h-[32rem] rounded-full bg-gradient-to-tr from-violet-400/30 to-rose-300/20 blur-3xl" aria-hidden />
      <div className="relative z-10 w-full max-w-md">
        <div className="animate-fade-up bg-white rounded-3xl shadow-xl shadow-ink/5 border border-gray-100 overflow-hidden">
          <div className="px-8 pt-8 pb-6 text-center border-b border-gray-100">
            <div className="flex items-center justify-center mb-4">
              <img src="/logo.png" alt="Reycord" className="animate-logo-float w-20 h-20 object-contain" />
            </div>
            <h1 className="text-xl font-bold text-gray-900">Set a new password</h1>
            <p className="text-sm text-gray-400 mt-1">Choose a password you haven't used before</p>
          </div>

          <div className="px-8 py-7">
            {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
            {info  && <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">{info}</div>}

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="New Password" type="password" value={password}
                onChange={e => setPassword(e.target.value)} required minLength={8}
                placeholder="Min. 8 characters" autoComplete="new-password"
              />
              <Input
                label="Confirm New Password" type="password" value={confirm}
                onChange={e => setConfirm(e.target.value)} required minLength={8}
                placeholder="Repeat new password" autoComplete="new-password"
              />
              <Button type="submit" loading={loading} className="w-full" size="lg">
                Update Password
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
