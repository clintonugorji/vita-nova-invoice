'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Menu, LogOut, ChevronDown, Settings } from 'lucide-react'
import { NotificationsBell } from '@/components/layout/NotificationsBell'
import { identifyUser, resetAnalytics } from '@/components/analytics/PostHogProvider'
import { createClient } from '@/lib/supabase/browser'
import { Profile } from '@/types/database'
import { BRAND } from '@/config/branding'

interface TopbarProps {
  profile: Profile
  onMenuClick: () => void
}

export function Topbar({ profile, onMenuClick }: TopbarProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    identifyUser(profile.id, { role: profile.role, name: profile.full_name ?? undefined })
  }, [profile.id, profile.role, profile.full_name])

  // Close on outside click/Escape. Document listener rather than a fixed
  // overlay — the header's backdrop-blur traps fixed elements inside it.
  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const handleSignOut = async () => {
    resetAnalytics()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  return (
    <header className="h-16 bg-white/80 backdrop-blur-md border-b border-gray-200/60 flex items-center justify-between px-4 lg:px-6 shrink-0 sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
        >
          <Menu size={20} />
        </button>
        <div className="hidden lg:block">
          <p className="text-sm font-semibold tracking-tight text-ink">
            {BRAND.name}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <NotificationsBell />

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="flex items-center gap-2 px-3 py-2 rounded-full hover:bg-gray-100 transition-colors"
          >
            <div className="w-7 h-7 rounded-full accent-gradient flex items-center justify-center text-white text-xs font-semibold">
              {profile.full_name?.charAt(0).toUpperCase()}
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-sm font-medium text-gray-900 leading-none">{profile.full_name}</p>
              <p className="text-xs text-gray-500 capitalize leading-none mt-0.5">{profile.role}</p>
            </div>
            <ChevronDown size={14} className="text-gray-400" />
          </button>

          {menuOpen && (
            <>
              <div className="absolute right-0 mt-1 w-48 bg-white rounded-2xl border border-gray-200/60 shadow-lg shadow-gray-900/5 z-20 py-1 animate-modal-in">
                <div className="px-4 py-2 border-b border-gray-100">
                  <p className="text-xs text-gray-500">Signed in as</p>
                  <p className="text-sm font-medium text-gray-900 truncate">{profile.full_name}</p>
                </div>
                <Link href="/settings"
                  className="flex items-center gap-2 w-full px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                  onClick={() => setMenuOpen(false)}>
                  <Settings size={15} />
                  Account Settings
                </Link>
                <div className="border-t border-gray-100 my-1" />
                <button
                  onClick={handleSignOut}
                  className="flex items-center gap-2 w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                >
                  <LogOut size={15} />
                  Sign Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
