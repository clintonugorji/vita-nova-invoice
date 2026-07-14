'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Users, Building2, TrendingUp, DollarSign,
  FileText, AlertTriangle, CreditCard, Bell, Calendar,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { StatCard } from '@/components/dashboard/StatCard'
import { RevenueChart } from '@/components/dashboard/RevenueChart'
import { BreakdownDrawer, BreakdownType } from '@/components/dashboard/BreakdownDrawer'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency, formatDate } from '@/lib/utils'
import { DashboardStats, MonthlyData, Payment, Invoice, PaymentSchedule } from '@/types/database'

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [monthlyData, setMonthlyData] = useState<MonthlyData[]>([])
  const [recentPayments, setRecentPayments] = useState<Payment[]>([])
  const [overdueInvoices, setOverdueInvoices] = useState<Invoice[]>([])
  const [totalPaymentsCount, setTotalPaymentsCount] = useState(0)
  const [dueSoon, setDueSoon] = useState<(PaymentSchedule & { sale?: any })[]>([])
  const [overdueInstallments, setOverdueInstallments] = useState<(PaymentSchedule & { sale?: any })[]>([])
  const [loading, setLoading] = useState(true)
  const [breakdown, setBreakdown] = useState<BreakdownType | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      // Overdue is derived from due_date at read time (not the cron-updated
      // status flag) so a freshly-due invoice counts immediately.
      // Aggregates are computed server-side in one pass (dashboard_stats / dashboard_monthly)
      // instead of pulling every payment/invoice into the browser — correct AND scalable.
      const todayStr = new Date().toISOString().split('T')[0]
      const [
        { data: statsData },
        { data: monthly },
        { data: overdueData },
        { data: recentPay },
      ] = await Promise.all([
        supabase.rpc('dashboard_stats'),
        supabase.rpc('dashboard_monthly', { p_months: 6 }),
        supabase.from('invoices').select('*, client:clients(client_name, email)')
          .in('status', ['sent', 'overdue'])
          .lt('due_date', todayStr)
          .is('deleted_at', null)
          .limit(5),
        supabase.from('payments').select('*, sale:sales(sale_price, client:clients(client_name), property:properties(estate_name, plot_number))').order('created_at', { ascending: false }).limit(5),
      ])

      const s: any = statsData ?? {}
      setStats({
        total_clients: s.total_clients ?? 0,
        total_properties: s.total_properties ?? 0,
        properties_sold: s.properties_sold ?? 0,
        total_revenue: Number(s.total_contract_value ?? 0),
        outstanding_balance: Number(s.outstanding_balance ?? 0),
        invoices_sent: s.invoices_sent ?? 0,
        overdue_invoices: s.overdue_invoices ?? 0,
        total_collected: Number(s.total_collected ?? 0),
        invoiced_value: Number(s.invoiced_value ?? 0),
        total_payments: s.total_payments ?? 0,
      })

      setTotalPaymentsCount(s.total_payments ?? 0)

      setMonthlyData((monthly ?? []).map((row: any) => {
        const revenue = Number(row.revenue)
        const collected = Number(row.collected)
        return {
          month: new Date(row.month).toLocaleString('en', { month: 'short', year: '2-digit' }),
          revenue,
          payments: collected,
          outstanding: Math.max(0, revenue - collected),
        }
      }))

      setOverdueInvoices((overdueData ?? []) as Invoice[])
      setRecentPayments((recentPay ?? []) as Payment[])

      // Installment widgets — due in next 7 days + overdue
      const today = new Date().toISOString().split('T')[0]
      const in7 = new Date(); in7.setDate(in7.getDate() + 7)
      const in7Str = in7.toISOString().split('T')[0]

      const [{ data: dueSoonData }, { data: overdueInstData }] = await Promise.all([
        supabase.from('payment_schedules')
          .select('*, sale:sales(client:clients(client_name), property:properties(estate_name, plot_number))')
          .in('status', ['pending', 'partial'])
          .gte('due_date', today)
          .lte('due_date', in7Str)
          .order('due_date')
          .limit(10),
        supabase.from('payment_schedules')
          .select('*, sale:sales(client:clients(client_name), property:properties(estate_name, plot_number))')
          .in('status', ['pending', 'partial', 'overdue'])
          .lt('due_date', today)
          .order('due_date')
          .limit(10),
      ])
      setDueSoon((dueSoonData ?? []) as any)
      setOverdueInstallments((overdueInstData ?? []) as any)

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

      {/* Installment Widgets */}
      {(dueSoon.length > 0 || overdueInstallments.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Due This Week */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100">
              <Calendar size={16} className="text-amber-600" />
              <h3 className="font-semibold text-gray-900">Installments Due (Next 7 Days)</h3>
              <span className="ml-auto text-xs bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full font-medium">{dueSoon.length}</span>
            </div>
            {dueSoon.length === 0 ? (
              <p className="text-sm text-gray-400 px-5 py-6 text-center">Nothing due this week</p>
            ) : (
              <div className="divide-y divide-gray-50">
                {dueSoon.map(s => (
                  <Link key={s.id} href={`/sales/${s.sale_id}`} className="flex items-center justify-between px-5 py-3 hover:bg-gray-50">
                    <div>
                      <p className="text-sm font-medium text-gray-900">{s.sale?.client?.client_name ?? '—'}</p>
                      <p className="text-xs text-gray-400">
                        Inst. {s.installment_number} · {s.sale?.property?.estate_name} · Due {formatDate(s.due_date)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-gray-900">{formatCurrency(Number(s.amount) - Number(s.paid_amount))}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Overdue */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100">
              <AlertTriangle size={16} className="text-red-600" />
              <h3 className="font-semibold text-gray-900">Overdue Installments</h3>
              <span className="ml-auto text-xs bg-red-50 text-red-700 px-2 py-0.5 rounded-full font-medium">{overdueInstallments.length}</span>
            </div>
            {overdueInstallments.length === 0 ? (
              <p className="text-sm text-gray-400 px-5 py-6 text-center">No overdue installments</p>
            ) : (
              <div className="divide-y divide-gray-50">
                {overdueInstallments.map(s => (
                  <Link key={s.id} href={`/sales/${s.sale_id}`} className="flex items-center justify-between px-5 py-3 hover:bg-red-50">
                    <div>
                      <p className="text-sm font-medium text-gray-900">{s.sale?.client?.client_name ?? '—'}</p>
                      <p className="text-xs text-red-500">
                        Inst. {s.installment_number} · Was due {formatDate(s.due_date)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-red-600">{formatCurrency(Number(s.amount) - Number(s.paid_amount))}</p>
                  </Link>
                ))}
              </div>
            )}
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
