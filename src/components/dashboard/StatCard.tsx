import { cn, formatCurrency } from '@/lib/utils'
import { LucideIcon } from 'lucide-react'

interface StatCardProps {
  label: string
  value: string | number
  icon: LucideIcon
  iconColor?: string
  iconBg?: string
  currency?: boolean
  trend?: string
}

export function StatCard({ label, value, icon: Icon, iconColor = 'text-amber-600', iconBg = 'bg-amber-50', currency, trend }: StatCardProps) {
  const displayValue = currency ? formatCurrency(Number(value)) : value

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-sm text-gray-500 font-medium truncate">{label}</p>
          <p className="text-2xl font-bold text-gray-900 mt-1 truncate">{displayValue}</p>
          {trend && <p className="text-xs text-gray-400 mt-1">{trend}</p>}
        </div>
        <div className={cn('flex items-center justify-center w-11 h-11 rounded-xl shrink-0 ml-3', iconBg)}>
          <Icon size={20} className={iconColor} />
        </div>
      </div>
    </div>
  )
}
