'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { BRAND } from '@/config/branding'

export default function LoginPage() {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [info, setInfo]         = useState('')
  const [loading, setLoading]   = useState(false)
  const [mode, setMode]         = useState<'signin' | 'reset'>('signin')
  const router   = useRouter()
  const supabase = createClient()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setInfo('')
    setLoading(true)
    try {
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        })
        if (error) throw error
        setInfo('Password reset link sent. Check your email.')
        return
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      router.push('/')
      router.refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-[80%] max-w-[360px]">
      {/* overflow-hidden guarantees the card can never grow a scrollbar */}
      <div className="bg-white rounded-3xl shadow-xl shadow-gray-950/10 overflow-hidden animate-fade-up">

        {/* Header — the logo carries the wordmark, so no separate heading.
            Logo height flexes with the viewport so the card always fits on screen. */}
        <div className="px-8 pt-3 pb-0 text-center">
          <img src={BRAND.logoPath} alt={BRAND.name}
            className="h-[clamp(4.5rem,18dvh,9rem)] w-auto -my-3 mx-auto object-contain" />
          <p className="text-sm text-gray-400">{BRAND.tagline}</p>
        </div>

        {/* Form */}
        <div className="px-8 pt-4 pb-5 animate-fade-up-form">
          <h2 className="text-base font-semibold text-gray-800 mb-4">
            {mode === 'reset' ? 'Reset your password' : 'Sign in to your account'}
          </h2>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>
          )}
          {info && (
            <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-xl text-sm text-green-700">{info}</div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <Input
              label="Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
            {mode === 'signin' && (
              <Input
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="current-password"
              />
            )}
            <Button type="submit" loading={loading} className="w-full" size="lg">
              {mode === 'reset' ? 'Send Reset Link' : 'Sign In'}
            </Button>
          </form>

          <div className="text-center mt-3">
            <button
              type="button"
              onClick={() => { setMode(mode === 'signin' ? 'reset' : 'signin'); setError(''); setInfo('') }}
              className="text-sm text-gray-600 hover:text-ink hover:underline transition-colors"
            >
              {mode === 'signin' ? 'Forgot your password?' : 'Back to sign in'}
            </button>
          </div>

          <p className="text-center text-xs text-gray-400 mt-3">
            New staff accounts are created by an administrator.
          </p>
        </div>
      </div>

      <div className="text-center mt-3 animate-fade-up-footer">
        <p className="inline-block text-xs text-gray-600 bg-white/60 backdrop-blur-md rounded-full px-4 py-1.5">
          {BRAND.copyright}
        </p>
      </div>
    </div>
  )
}
