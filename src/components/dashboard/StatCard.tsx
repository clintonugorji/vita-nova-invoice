import { cn, formatCurrency } from '@/lib/utils'
import { LucideIcon, ChevronRight } from 'lucide-react'

interface StatCardProps {
  label: string
  value: string | number
  icon: LucideIcon
  iconColor?: string
  iconBg?: string
  currency?: boolean
  trend?: string
  onClick?: () => void
}

export function StatCard({ label, value, icon: Icon, iconColor = 'text-gray-600', iconBg = 'bg-gray-100', currency, trend, onClick }: StatCardProps) {
  const displayValue = currency ? formatCurrency(Number(value)) : value

  return (
    <div
      onClick={onClick}
      className={cn(
        'bg-white rounded-2xl border border-gray-200/60 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_2px_8px_rgba(16,24,40,0.04)] p-5 transition-all',
        onClick && 'cursor-pointer hover:shadow-md hover:border-gray-300 hover:-translate-y-0.5 active:translate-y-0'
      )}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-500 font-medium uppercase tracking-wide truncate">{label}</p>
          <p className="text-2xl font-bold tracking-tight text-ink mt-1.5 truncate">{displayValue}</p>
          {trend && <p className="text-xs text-gray-400 mt-1">{trend}</p>}
        </div>
        <div className="flex flex-col items-end gap-2 ml-3 shrink-0">
          <div className={cn('flex items-center justify-center w-10 h-10 rounded-xl', iconBg)}>
            <Icon size={18} className={iconColor} />
          </div>
          {onClick && <ChevronRight size={13} className="text-gray-300" />}
        </div>
      </div>
    </div>
  )
}
