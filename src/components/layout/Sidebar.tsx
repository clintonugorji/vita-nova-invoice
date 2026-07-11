'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Users, Building2, TrendingUp, FileText,
  CreditCard, Receipt, Mail, UserCog, X, MessageCircle, Settings, Landmark, BarChart3,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { UserRole } from '@/types/database'
import { BRAND } from '@/config/branding'

interface NavItem {
  href: string
  label: string
  icon: React.ElementType
  adminOnly?: boolean
}

const navItems: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/clients', label: 'Clients', icon: Users },
  { href: '/properties', label: 'Properties', icon: Building2 },
  { href: '/sales', label: 'Sales', icon: TrendingUp },
  { href: '/invoices', label: 'Invoices', icon: FileText },
  { href: '/payments', label: 'Payments', icon: CreditCard },
  { href: '/receipts', label: 'Receipts', icon: Receipt },
  { href: '/receivables', label: 'Receivables', icon: BarChart3 },
  { href: '/reconciliation', label: 'Reconciliation', icon: Landmark, adminOnly: true },
  { href: '/email-history', label: 'Email History', icon: Mail },
  { href: '/whatsapp',  label: 'WhatsApp', icon: MessageCircle },
  { href: '/settings',  label: 'Settings',  icon: Settings },
  { href: '/users',     label: 'Users',     icon: UserCog, adminOnly: true },
]

interface SidebarProps {
  role: UserRole
  open: boolean
  onClose: () => void
}

export function Sidebar({ role, open, onClose }: SidebarProps) {
  const pathname = usePathname()
  const items = navItems.filter((item) => !item.adminOnly || role === 'admin')

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-gray-700/50">
        <div className="w-9 h-9 rounded-xl overflow-hidden bg-white shrink-0">
          <img src={BRAND.logoPath} alt={BRAND.name} className="w-full h-full object-contain" />
        </div>
        <div>
          <p className="text-sm font-bold text-white leading-tight">{BRAND.name}</p>
          <p className="text-xs text-gray-400 leading-tight mt-0.5">{BRAND.tagline}</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {items.map((item) => {
          const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all',
                isActive
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-300 hover:bg-gray-700/60 hover:text-white'
              )}
            >
              <item.icon size={16} />
              {item.label}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-gray-700/50">
        <p className="text-xs text-gray-500">{BRAND.copyright}</p>
      </div>
    </div>
  )

  return (
    <>
      <aside className="hidden lg:flex flex-col w-60 bg-gray-900 shrink-0 h-screen sticky top-0">
        <SidebarContent />
      </aside>

      {open && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-black/50" onClick={onClose} />
          <aside className="relative z-50 flex flex-col w-60 bg-gray-900 h-full shadow-xl">
            <button onClick={onClose} className="absolute top-4 right-4 text-gray-400 hover:text-white">
              <X size={20} />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}
    </>
  )
}
