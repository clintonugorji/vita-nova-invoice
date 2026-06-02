'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, Users, Building2, TrendingUp, FileText,
  CreditCard, Receipt, Mail, UserCog, X, Building,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { UserRole } from '@/types/database'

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
  { href: '/email-history', label: 'Email History', icon: Mail },
  { href: '/users', label: 'Users', icon: UserCog, adminOnly: true },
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
      <div className="flex items-center gap-3 px-6 py-5 border-b border-amber-700/30">
        <div className="flex items-center justify-center w-8 h-8 bg-amber-400 rounded-lg">
          <Building size={16} className="text-amber-900" />
        </div>
        <div>
          <p className="text-xs font-bold text-amber-200 uppercase tracking-widest leading-none">Vita Nova</p>
          <p className="text-xs text-amber-400 leading-none mt-0.5">Invoice System</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {items.map((item) => {
          const isActive = item.href === '/'
            ? pathname === '/'
            : pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                isActive
                  ? 'bg-amber-600 text-white'
                  : 'text-amber-100 hover:bg-amber-700/40 hover:text-white'
              )}
            >
              <item.icon size={17} />
              {item.label}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="px-6 py-4 border-t border-amber-700/30">
        <p className="text-xs text-amber-500">© 2025 Vita Nova Group</p>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-amber-900 shrink-0 h-screen sticky top-0">
        <SidebarContent />
      </aside>

      {/* Mobile sidebar overlay */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-black/50" onClick={onClose} />
          <aside className="relative z-50 flex flex-col w-64 bg-amber-900 h-full shadow-xl">
            <button
              onClick={onClose}
              className="absolute top-4 right-4 text-amber-300 hover:text-white"
            >
              <X size={20} />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}
    </>
  )
}
