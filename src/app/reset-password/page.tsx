'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { BRAND } from '@/config/branding'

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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
          <div className="px-8 pt-8 pb-6 text-center border-b border-gray-100">
            <div className="flex items-center justify-center mb-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden bg-gray-900">
                <img src={BRAND.logoPath} alt={BRAND.name} className="w-full h-full object-contain" />
              </div>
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
