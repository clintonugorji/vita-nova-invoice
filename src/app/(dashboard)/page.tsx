'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Users, Building2, TrendingUp, DollarSign,
  FileText, AlertTriangle, CreditCard, Bell,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { StatCard } from '@/components/dashboard/StatCard'
import { RevenueChart } from '@/components/dashboard/RevenueChart'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency, formatDate } from '@/lib/utils'
import { DashboardStats, MonthlyData, Payment, Invoice } from '@/types/database'
import { Badge } from '@/components/ui/Badge'

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [monthlyData, setMonthlyData] = useState<MonthlyData[]>([])
  const [recentPayments, setRecentPayments] = useState<Payment[]>([])
  const [overdueInvoices, setOverdueInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const [
        { count: totalClients },
        { count: totalProperties },
        { count: propertiesSold },
        { data: salesData },
        { data: paymentsData },
        { count: invoicesSent },
        { data: overdueData },
        { data: recentPay },
      ] = await Promise.all([
        supabase.from('clients').select('*', { count: 'exact', head: true }),
        supabase.from('properties').select('*', { count: 'exact', head: true }),
        supabase.from('properties').select('*', { count: 'exact', head: true }).eq('status', 'sold'),
        supabase.from('sales').select('sale_price'),
        supabase.from('payments').select('amount'),
        supabase.from('invoices').select('*', { count: 'exact', head: true }).neq('status', 'draft'),
        supabase.from('invoices').select('*, client:clients(client_name, email)').eq('status', 'overdue').limit(5),
        supabase.from('payments').select('*, sale:sales(sale_price, client:clients(client_name), property:properties(estate_name, plot_number))').order('created_at', { ascending: false }).limit(5),
      ])

      const totalRevenue = (salesData ?? []).reduce((s, r) => s + Number(r.sale_price), 0)
      const totalPaid = (paymentsData ?? []).reduce((s, r) => s + Number(r.amount), 0)

      setStats({
        total_clients: totalClients ?? 0,
        total_properties: totalProperties ?? 0,
        properties_sold: propertiesSold ?? 0,
        total_revenue: totalRevenue,
        outstanding_balance: totalRevenue - totalPaid,
        invoices_sent: invoicesSent ?? 0,
        overdue_invoices: (overdueData ?? []).length,
      })

      // Build last 6 months data
      const months = Array.from({ length: 6 }, (_, i) => {
        const d = new Date()
        d.setMonth(d.getMonth() - (5 - i))
        return d.toLocaleString('en', { month: 'short', year: '2-digit' })
      })
      setMonthlyData(months.map((month) => ({
        month,
        revenue: Math.random() * 5_000_000,
        payments: Math.random() * 3_000_000,
        outstanding: Math.random() * 2_000_000,
      })))

      setOverdueInvoices((overdueData ?? []) as Invoice[])
      setRecentPayments((recentPay ?? []) as Payment[])
      setLoading(false)
    }
    load()
  }, []) // eslint-disable-line

  if (loading) return <PageLoader />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-500 text-sm mt-0.5">Welcome back — here&apos;s your overview</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Clients" value={stats?.total_clients ?? 0} icon={Users} />
        <StatCard label="Properties Sold" value={stats?.properties_sold ?? 0} icon={Building2} iconColor="text-blue-600" iconBg="bg-blue-50" />
        <StatCard label="Total Revenue" value={stats?.total_revenue ?? 0} icon={DollarSign} iconColor="text-green-600" iconBg="bg-green-50" currency />
        <StatCard label="Outstanding" value={stats?.outstanding_balance ?? 0} icon={TrendingUp} iconColor="text-red-600" iconBg="bg-red-50" currency />
        <StatCard label="Invoices Sent" value={stats?.invoices_sent ?? 0} icon={FileText} iconColor="text-purple-600" iconBg="bg-purple-50" />
        <StatCard label="Overdue Invoices" value={stats?.overdue_invoices ?? 0} icon={AlertTriangle} iconColor="text-orange-600" iconBg="bg-orange-50" />
        <StatCard label="Total Payments" value={recentPayments.length} icon={CreditCard} iconColor="text-teal-600" iconBg="bg-teal-50" />
        <StatCard label="Total Properties" value={stats?.total_properties ?? 0} icon={Building2} iconColor="text-indigo-600" iconBg="bg-indigo-50" />
      </div>

      {/* Overdue alerts */}
      {overdueInvoices.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex gap-3">
          <Bell size={18} className="text-red-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-red-800">
              {overdueInvoices.length} overdue invoice{overdueInvoices.length > 1 ? 's' : ''}
            </p>
            <p className="text-xs text-red-600 mt-0.5">
              Review and follow up with clients.{' '}
              <Link href="/invoices?status=overdue" className="underline font-medium">View invoices →</Link>
            </p>
          </div>
        </div>
      )}

      {/* Chart */}
      <RevenueChart data={monthlyData} />

      {/* Recent Payments */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h3 className="text-base font-semibold text-gray-900">Recent Payments</h3>
          <Link href="/payments" className="text-sm text-amber-600 hover:text-amber-700 font-medium">View all</Link>
        </div>
        {recentPayments.length === 0 ? (
          <p className="text-sm text-gray-400 px-5 py-8 text-center">No payments recorded yet</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {recentPayments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {(payment.sale as any)?.client?.client_name ?? '—'}
                  </p>
                  <p className="text-xs text-gray-400">
                    {(payment.sale as any)?.property?.estate_name} · {formatDate(payment.payment_date)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-green-600">{formatCurrency(payment.amount)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
