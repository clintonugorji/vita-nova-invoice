'use client'
import { useEffect, useState } from 'react'
import { MessageCircle, CheckCheck, Check, Eye, AlertCircle, Clock } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { WhatsAppMessage, WhatsAppStatus } from '@/types/database'
import { PageLoader } from '@/components/ui/Spinner'
import { formatDate } from '@/lib/utils'

const STATUS_CONFIG: Record<WhatsAppStatus, { label: string; icon: React.ElementType; class: string }> = {
  sent:      { label: 'Sent',      icon: Check,       class: 'bg-blue-50 text-blue-700' },
  delivered: { label: 'Delivered', icon: CheckCheck,  class: 'bg-green-50 text-green-700' },
  read:      { label: 'Read',      icon: Eye,         class: 'bg-purple-50 text-purple-700' },
  failed:    { label: 'Failed',    icon: AlertCircle, class: 'bg-red-50 text-red-700' },
}

const TYPE_LABELS: Record<string, string> = {
  invoice:              'Invoice Sent',
  payment_due:          'Payment Due Reminder',
  overdue:              'Overdue Reminder',
  payment_confirmation: 'Payment Confirmation',
}

const STATUS_FILTERS = ['all', 'sent', 'delivered', 'read', 'failed'] as const

function StatusBadge({ status }: { status: WhatsAppStatus }) {
  const cfg = STATUS_CONFIG[status]
  const Icon = cfg.icon
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.class}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  )
}

export default function WhatsAppPage() {
  const [messages, setMessages] = useState<WhatsAppMessage[]>([])
  const [loading, setLoading]   = useState(true)
  const [search, setSearch]     = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('whatsapp_messages')
        .select('*, client:clients(client_name, phone)')
        .order('created_at', { ascending: false })
      setMessages((data ?? []) as WhatsAppMessage[])
      setLoading(false)
    }
    load()
  }, []) // eslint-disable-line

  if (loading) return <PageLoader />

  const filtered = messages.filter(m => {
    const q = search.toLowerCase()
    const matchSearch = !q
      || (m.client as any)?.client_name?.toLowerCase().includes(q)
      || m.phone_number.includes(q)
      || TYPE_LABELS[m.message_type]?.toLowerCase().includes(q)
    const matchStatus = statusFilter === 'all' || m.status === statusFilter
    return matchSearch && matchStatus
  })

  const counts = {
    sent:      messages.filter(m => m.status === 'sent').length,
    delivered: messages.filter(m => m.status === 'delivered').length,
    read:      messages.filter(m => m.status === 'read').length,
    failed:    messages.filter(m => m.status === 'failed').length,
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">WhatsApp Activity</h1>
        <p className="text-sm text-gray-500">{messages.length} messages sent</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(Object.entries(counts) as [WhatsAppStatus, number][]).map(([status, count]) => {
          const cfg = STATUS_CONFIG[status]
          const Icon = cfg.icon
          return (
            <div key={status} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${cfg.class}`}>
                <Icon size={16} />
              </div>
              <div>
                <p className="text-xl font-bold text-gray-900">{count}</p>
                <p className="text-xs text-gray-500 capitalize">{cfg.label}</p>
              </div>
            </div>
          )
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <MessageCircle size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search client or message type..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900" />
        </div>
        <div className="flex gap-1 flex-wrap">
          {STATUS_FILTERS.map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                statusFilter === s ? 'bg-gray-900 text-white' : 'bg-white border border-gray-300 text-gray-600 hover:bg-gray-50'
              }`}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="text-center py-16">
            <MessageCircle size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No WhatsApp messages yet</p>
            <p className="text-xs text-gray-400 mt-1">Send an invoice via WhatsApp to get started</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Client</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden sm:table-cell">Phone</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Message Type</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Delivered</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Read</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(m => (
                  <tr key={m.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">
                      {(m.client as any)?.client_name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-500 hidden sm:table-cell font-mono text-xs">
                      +{m.phone_number}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700">
                        <MessageCircle size={12} className="text-green-500" />
                        {TYPE_LABELS[m.message_type] ?? m.message_type}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={m.status} />
                      {m.status === 'failed' && m.error_message && (
                        <p className="text-xs text-red-500 mt-0.5 max-w-[180px] truncate">{m.error_message}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs hidden md:table-cell">
                      {m.delivered_at ? formatDate(m.delivered_at) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs hidden lg:table-cell">
                      {m.read_at ? formatDate(m.read_at) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs">
                      {formatDate(m.sent_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
