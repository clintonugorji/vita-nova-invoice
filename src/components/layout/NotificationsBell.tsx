'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bell, FileWarning, CalendarClock } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { formatCurrency, formatDate } from '@/lib/utils'

interface Notice {
  id: string
  icon: 'invoice' | 'installment'
  title: string
  detail: string
  href: string
}

const REFRESH_MS = 60_000

export function NotificationsBell() {
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState(0)
  const [items, setItems] = useState<Notice[]>([])
  const [loading, setLoading] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()

  const load = async () => {
    setLoading(true)
    try {
      const today = new Date().toISOString().split('T')[0]
      const [{ data: invoices }, { data: schedules }] = await Promise.all([
        // lte: an invoice due TODAY already needs attention, not just past-due ones
        supabase
          .from('invoices')
          .select('id, invoice_number, due_date, client:clients(client_name)')
          .is('deleted_at', null)
          .in('status', ['sent', 'overdue'])
          .lte('due_date', today)
          .order('due_date')
          .limit(6),
        supabase
          .from('payment_schedules')
          .select('id, sale_id, installment_number, due_date, amount, paid_amount')
          .in('status', ['pending', 'partial', 'overdue'])
          .lte('due_date', today)
          .order('due_date')
          .limit(6),
      ])

      const notices: Notice[] = [
        ...(invoices ?? []).map((inv: any): Notice => ({
          id: `inv-${inv.id}`,
          icon: 'invoice',
          title: `Invoice ${inv.invoice_number} is ${inv.due_date === today ? 'due today' : 'past due'}`,
          detail: `${inv.client?.client_name ?? 'Client'} — due ${formatDate(inv.due_date)}`,
          href: `/invoices/${inv.id}`,
        })),
        ...(schedules ?? []).map((s: any): Notice => ({
          id: `sch-${s.id}`,
          icon: 'installment',
          title: `${s.installment_number > 0 ? `Installment ${s.installment_number}` : 'Down payment'} ${s.due_date === today ? 'due today' : 'overdue'}`,
          detail: `${formatCurrency(Number(s.amount) - Number(s.paid_amount))} outstanding — due ${formatDate(s.due_date)}`,
          href: `/sales/${s.sale_id}`,
        })),
      ]
      setItems(notices)
      setCount(notices.length)
    } finally {
      setLoading(false)
    }
  }

  // Load on sign-in and keep fresh while the app is open
  useEffect(() => {
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Close on any click outside the bell/panel. A document listener is used
  // instead of a fixed overlay: the topbar's backdrop-blur creates a CSS
  // containing block that traps fixed overlays inside the header strip.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="relative" ref={rootRef}>
      <button
        onClick={() => { setOpen(!open); if (!open) load() }}
        aria-label={count > 0 ? `Notifications: ${count} items need attention` : 'Notifications'}
        className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-full relative transition-colors"
      >
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full accent-gradient text-white text-[10px] font-bold flex items-center justify-center leading-none">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-1 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-gray-200/60 shadow-lg shadow-gray-900/5 z-20 py-1 animate-modal-in">
          <div className="px-4 py-2.5 border-b border-gray-100 flex items-center justify-between">
            <p className="text-sm font-semibold text-ink">Notifications</p>
            {count > 0 && <span className="text-xs text-gray-400">{count} need attention</span>}
          </div>

          {loading && items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-gray-400 text-center">Checking…</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-gray-400 text-center">All clear — nothing due or overdue.</p>
          ) : (
            <div className="max-h-80 overflow-y-auto">
              {items.map(n => (
                <Link
                  key={n.id}
                  href={n.href}
                  onClick={() => setOpen(false)}
                  className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50 transition-colors"
                >
                  <span className="mt-0.5 shrink-0 text-gray-400">
                    {n.icon === 'invoice' ? <FileWarning size={15} /> : <CalendarClock size={15} />}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-gray-900 leading-snug">{n.title}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">{n.detail}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}

          <div className="border-t border-gray-100 px-4 py-2">
            <Link href="/receivables" onClick={() => setOpen(false)}
              className="text-xs font-medium text-gray-500 hover:text-ink transition-colors">
              View aged receivables →
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
