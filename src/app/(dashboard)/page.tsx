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
import { BreakdownDrawer, BreakdownType } from '@/components/dashboard/BreakdownDrawer'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency, formatDate } from '@/lib/utils'
import { DashboardStats, MonthlyData, Payment, Invoice } from '@/types/database'

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [monthlyData, setMonthlyData] = useState<MonthlyData[]>([])
  const [recentPayments, setRecentPayments] = useState<Payment[]>([])
  const [overdueInvoices, setOverdueInvoices] = useState<Invoice[]>([])
  const [totalPaymentsCount, setTotalPaymentsCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [breakdown, setBreakdown] = useState<BreakdownType | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      // Auto-overdue is handled by a Supabase pg_cron job hourly — no per-page-load update needed
      const [
        { count: totalClients },
        { count: totalProperties },
        { count: propertiesSold },
        { data: salesData },
        { data: allPaymentsData },
        { count: invoicesSent },
        { data: overdueData },
        { data: recentPay },
        { count: paymentsCount },
      ] = await Promise.all([
        supabase.from('clients').select('*', { count: 'exact', head: true }),
        supabase.from('properties').select('*', { count: 'exact', head: true }),
        supabase.from('properties').select('*', { count: 'exact', head: true }).eq('status', 'sold'),
        // Use invoice_with_totals view — VAT-inclusive revenue calculation
        supabase.from('invoice_with_totals').select('total_due, invoice_date').neq('status', 'draft'),
        supabase.from('payments').select('amount, payment_date'),
        supabase.from('invoices').select('*', { count: 'exact', head: true }).neq('status', 'draft'),
        supabase.from('invoices').select('*, client:clients(client_name, email)').eq('status', 'overdue').limit(5),
        supabase.from('payments').select('*, sale:sales(sale_price, client:clients(client_name), property:properties(estate_name, plot_number))').order('created_at', { ascending: false }).limit(5),
        supabase.from('payments').select('*', { count: 'exact', head: true }),
      ])

      // Revenue & outstanding now correctly include VAT
      const totalRevenue = (salesData ?? []).reduce((s: number, r: any) => s + Number(r.total_due), 0)
      const totalPaid    = (allPaymentsData ?? []).reduce((s, r) => s + Number(r.amount), 0)

      setStats({
        total_clients: totalClients ?? 0,
        total_properties: totalProperties ?? 0,
        properties_sold: propertiesSold ?? 0,
        total_revenue: totalRevenue,
        outstanding_balance: totalRevenue - totalPaid,
        invoices_sent: invoicesSent ?? 0,
        overdue_invoices: (overdueData ?? []).length,
      })

      setTotalPaymentsCount(paymentsCount ?? 0)

      // Build real monthly chart data from actual sales + payments
      const chartMonths = Array.from({ length: 6 }, (_, i) => {
        const d = new Date()
        d.setDate(1)
        d.setMonth(d.getMonth() - (5 - i))
        return d
      })

      setMonthlyData(chartMonths.map(d => {
        const y = d.getFullYear()
        const m = d.getMonth()
        const label = d.toLocaleString('en', { month: 'short', year: '2-digit' })

        const monthRevenue = (salesData ?? [])
          .filter((s: any) => { const sd = new Date(s.invoice_date); return sd.getFullYear() === y && sd.getMonth() === m })
          .reduce((sum: number, s: any) => sum + Number(s.total_due), 0)

        const monthPayments = (allPaymentsData ?? [])
          .filter(p => { const pd = new Date(p.payment_date); return pd.getFullYear() === y && pd.getMonth() === m })
          .reduce((sum, p) => sum + Number(p.amount), 0)

        return { month: label, revenue: monthRevenue, payments: monthPayments, outstanding: monthRevenue - monthPayments }
      }))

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
        <p className="text-gray-400 text-sm mt-0.5">Welcome back — here&apos;s your overview</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Clients" value={stats?.total_clients ?? 0} icon={Users}
          iconColor="text-blue-600" iconBg="bg-blue-50"
          onClick={() => setBreakdown('clients')}
        />
        <StatCard
          label="Properties Sold" value={stats?.properties_sold ?? 0} icon={Building2}
          iconColor="text-violet-600" iconBg="bg-violet-50"
          onClick={() => setBreakdown('properties_sold')}
        />
        <StatCard
          label="Total Revenue" value={stats?.total_revenue ?? 0} icon={DollarSign}
          iconColor="text-green-600" iconBg="bg-green-50" currency
          onClick={() => setBreakdown('total_revenue')}
        />
        <StatCard
          label="Outstanding" value={stats?.outstanding_balance ?? 0} icon={TrendingUp}
          iconColor="text-red-600" iconBg="bg-red-50" currency
          onClick={() => setBreakdown('outstanding')}
        />
        <StatCard
          label="Invoices Sent" value={stats?.invoices_sent ?? 0} icon={FileText}
          iconColor="text-indigo-600" iconBg="bg-indigo-50"
          onClick={() => setBreakdown('invoices_sent')}
        />
        <StatCard
          label="Overdue Invoices" value={stats?.overdue_invoices ?? 0} icon={AlertTriangle}
          iconColor="text-orange-600" iconBg="bg-orange-50"
          onClick={() => setBreakdown('overdue')}
        />
        <StatCard
          label="Total Payments" value={totalPaymentsCount} icon={CreditCard}
          iconColor="text-teal-600" iconBg="bg-teal-50"
          onClick={() => setBreakdown('payments')}
        />
        <StatCard
          label="Total Properties" value={stats?.total_properties ?? 0} icon={Building2}
          iconColor="text-gray-600" iconBg="bg-gray-100"
          onClick={() => setBreakdown('all_properties')}
        />
      </div>

      {/* Overdue alert */}
      {overdueInvoices.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex gap-3">
          <Bell size={18} className="text-red-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-red-800">
              {overdueInvoices.length} overdue invoice{overdueInvoices.length > 1 ? 's' : ''}
            </p>
            <p className="text-xs text-red-600 mt-0.5">
              Review and follow up with clients.{' '}
              <button onClick={() => setBreakdown('overdue')} className="underline font-medium">View invoices →</button>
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
          <button onClick={() => setBreakdown('payments')} className="text-sm text-gray-500 hover:text-gray-800 font-medium">View all →</button>
        </div>
        {recentPayments.length === 0 ? (
          <p className="text-sm text-gray-400 px-5 py-8 text-center">No payments recorded yet</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {recentPayments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between px-5 py-3.5">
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

      {/* Breakdown Drawer */}
      {breakdown && (
        <BreakdownDrawer type={breakdown} onClose={() => setBreakdown(null)} />
      )}
    </div>
  )
}
