'use client'
import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { PageLoader } from '@/components/ui/Spinner'
import { formatDate } from '@/lib/utils'

export default function EmailHistoryPage() {
  const [emails, setEmails] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('email_history')
        .select('*')
        .order('created_at', { ascending: false })
      setEmails(data ?? [])
      setLoading(false)
    }
    load()
  }, []) // eslint-disable-line

  if (loading) return <PageLoader />

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Email History</h1>
        <p className="text-sm text-gray-500">{emails.length} emails sent</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {emails.length === 0 ? (
          <div className="text-center py-16">
            <Mail size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No emails sent yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Recipient</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Subject</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden sm:table-cell">Type</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Status</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {emails.map(e => (
                  <tr key={e.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-900">{e.recipient_email}</td>
                    <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{e.subject ?? '—'}</td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <span className={`px-2 py-0.5 text-xs rounded-full font-medium capitalize ${
                        e.type === 'invoice' ? 'bg-blue-50 text-blue-700' : 'bg-green-50 text-green-700'
                      }`}>
                        {e.type ?? 'N/A'}
                      </span>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${
                        e.status === 'sent' ? 'bg-green-50 text-green-700' : 'bg-yellow-50 text-yellow-700'
                      }`}>
                        {e.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-400">{formatDate(e.sent_at ?? e.created_at)}</td>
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
