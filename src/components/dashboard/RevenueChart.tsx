'use client'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts'
import { MonthlyData } from '@/types/database'

interface RevenueChartProps {
  data: MonthlyData[]
}

const formatYAxis = (value: number) => {
  if (value >= 1_000_000) return `₦${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `₦${(value / 1_000).toFixed(0)}K`
  return `₦${value}`
}

export function RevenueChart({ data }: RevenueChartProps) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
      <h3 className="text-base font-semibold text-gray-900 mb-4">Revenue Overview</h3>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="month" tick={{ fontSize: 12 }} />
          <YAxis tickFormatter={formatYAxis} tick={{ fontSize: 12 }} width={60} />
          <Tooltip
            formatter={(value, name) => [
              new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(Number(value)),
              name,
            ]}
          />
          <Legend />
          <Bar dataKey="revenue" name="Revenue" fill="#111827" radius={[4, 4, 0, 0]} />
          <Bar dataKey="payments" name="Payments Received" fill="#93c5fd" radius={[4, 4, 0, 0]} />
          <Bar dataKey="outstanding" name="Outstanding" fill="#9ca3af" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
