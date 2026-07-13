'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { BRAND } from '@/config/branding'
import { AuroraBackground } from '@/components/ui/Aurora'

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
    <AuroraBackground>
      <div className="w-[80%] max-w-[360px] max-h-full">
        <div className="bg-white rounded-3xl shadow-xl shadow-gray-950/10 overflow-y-auto max-h-[88dvh] animate-fade-up">
          <div className="px-8 pt-4 pb-0 text-center">
            <img src={BRAND.logoPath} alt={BRAND.name} className="w-28 h-28 -my-3 sm:w-40 sm:h-40 sm:-my-4 mx-auto object-contain" />
            <h1 className="text-lg font-bold tracking-tight text-ink">Set a new password</h1>
            <p className="text-sm text-gray-400 mt-1">Choose a password you haven't used before</p>
          </div>

          <div className="px-8 py-6 animate-fade-up-form">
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
    </AuroraBackground>
  )
}
