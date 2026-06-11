'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Mail, Phone, MapPin, Building, FileText, Pencil, FileDown } from 'lucide-react'
import { createClient as createSupabaseClient } from '@/lib/supabase/browser'
import { Client, Sale, Invoice } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { ClientForm } from '@/components/clients/ClientForm'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency, formatDate } from '@/lib/utils'
import { getPassportUrl } from '@/lib/storage'
import { generateStatementPDF } from '@/components/pdf/generateStatementPDF'

export default function ClientProfilePage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [client, setClient] = useState<Client | null>(null)
  const [sales, setSales] = useState<Sale[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [showEdit, setShowEdit] = useState(false)
  const [loading, setLoading] = useState(true)
  const [statementBusy, setStatementBusy] = useState(false)
  const [passportSignedUrl, setPassportSignedUrl] = useState<string | null>(null)
  const supabase = createSupabaseClient()

  useEffect(() => {
    if (client?.passport_url) {
      getPassportUrl(client.passport_url).then(setPassportSignedUrl)
    } else {
      setPassportSignedUrl(null)
    }
  }, [client?.passport_url])

  const load = async () => {
    const [{ data: c }, { data: s }, { data: inv }] = await Promise.all([
      supabase.from('clients').select('*').eq('id', id).single(),
      supabase.from('sales').select('*, property:properties(*), payments(*)').eq('client_id', id).is('deleted_at', null),
      supabase.from('invoices').select('*, items:invoice_items(*)').eq('client_id', id).order('created_at', { ascending: false }),
    ])
    setClient(c)
    setSales(s ?? [])
    setInvoices(inv ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  const downloadStatement = async () => {
    if (!client) return
    setStatementBusy(true)
    try {
      // Next pending installment per sale, for the "next due" line
      const saleIds = sales.map(s => s.id)
      let nextDue: Record<string, { amount: number; due_date: string }> = {}
      if (saleIds.length) {
        const { data: sched } = await supabase
          .from('payment_schedules')
          .select('sale_id, amount, paid_amount, due_date')
          .in('sale_id', saleIds)
          .neq('status', 'paid')
          .order('due_date', { ascending: true })
        for (const s of sched ?? []) {
          if (!nextDue[s.sale_id]) {
            nextDue[s.sale_id] = { amount: Number(s.amount) - Number(s.paid_amount), due_date: s.due_date }
          }
        }
      }
      await generateStatementPDF({
        client_name: client.client_name,
        company_name: client.company_name,
        email: client.email,
        phone: client.phone,
        address: client.address,
        sales: sales.map(s => ({
          property_label: `${(s.property as any)?.estate_name ?? 'Property'} — ${(s.property as any)?.plot_number ?? '?'}${s.unit_number ? ` — Unit ${s.unit_number}` : ''}`,
          purchase_date: s.purchase_date,
          sale_price: Number(s.sale_price),
          payments: (s.payments ?? []).map(p => ({
            payment_date: p.payment_date,
            amount: Number(p.amount),
            entry_type: p.entry_type,
            payment_method: p.payment_method,
            reference_number: p.reference_number,
          })),
          next_due: nextDue[s.id] ?? null,
        })),
      })
    } finally {
      setStatementBusy(false)
    }
  }

  if (loading) return <PageLoader />
  if (!client) return <div className="p-6 text-gray-500">Client not found</div>

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center gap-4">
        <button onClick={() => router.back()} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{client.client_name}</h1>
          {client.company_name && <p className="text-gray-500 text-sm">{client.company_name}</p>}
        </div>
        <Button onClick={downloadStatement} loading={statementBusy} variant="outline" size="sm" disabled={sales.length === 0}
          title={sales.length === 0 ? 'No sales on record for this client' : 'Download statement of account (PDF)'}>
          <FileDown size={14} /> Statement
        </Button>
        <Button onClick={() => setShowEdit(true)} variant="outline" size="sm"><Pencil size={14} /> Edit</Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Profile Card */}
        <Card className="flex flex-col items-center text-center">
          {passportSignedUrl
            ? <img src={passportSignedUrl} alt="Passport" className="w-24 h-24 rounded-full object-cover mb-4" />
            : <div className="w-24 h-24 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 text-3xl font-bold mb-4">{client.client_name.charAt(0)}</div>
          }
          <h2 className="font-semibold text-gray-900 text-lg">{client.client_name}</h2>
          {client.company_name && <p className="text-gray-500 text-sm">{client.company_name}</p>}
          <div className="mt-4 space-y-2 w-full text-left">
            {client.email && <div className="flex items-center gap-2 text-sm text-gray-600"><Mail size={14} className="text-gray-400" />{client.email}</div>}
            {client.phone && <div className="flex items-center gap-2 text-sm text-gray-600"><Phone size={14} className="text-gray-400" />{client.phone}</div>}
            {client.address && <div className="flex items-start gap-2 text-sm text-gray-600"><MapPin size={14} className="text-gray-400 mt-0.5 shrink-0" />{client.address}</div>}
          </div>
          {client.notes && (
            <div className="mt-4 p-3 bg-gray-50 rounded-lg text-xs text-gray-500 w-full text-left">{client.notes}</div>
          )}
        </Card>

        {/* Sales */}
        <Card className="lg:col-span-2">
          <div className="flex items-center gap-2 mb-4">
            <Building size={16} className="text-amber-600" />
            <h3 className="font-semibold text-gray-900">Properties ({sales.length})</h3>
          </div>
          {sales.length === 0
            ? <p className="text-sm text-gray-400">No properties assigned</p>
            : <div className="space-y-3">
              {sales.map(sale => {
                const paid = (sale.payments ?? []).reduce((s: number, p: {amount: number}) => s + Number(p.amount), 0)
                const outstanding = Number(sale.sale_price) - paid
                const pct = Math.min(100, (paid / Number(sale.sale_price)) * 100)
                return (
                  <div key={sale.id} className="border border-gray-100 rounded-lg p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-sm text-gray-900">{(sale.property as any)?.estate_name} — {(sale.property as any)?.plot_number}{sale.unit_number ? ` — Unit ${sale.unit_number}` : ''}</p>
                        <p className="text-xs text-gray-400 mt-0.5">Purchased {formatDate(sale.purchase_date)}</p>
                      </div>
                      <Link href={`/sales/${sale.id}`}>
                        <Button variant="ghost" size="sm">View</Button>
                      </Link>
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-xs text-gray-500">
                      <span>Sale: {formatCurrency(sale.sale_price)}</span>
                      <span className="text-green-600">Paid: {formatCurrency(paid)}</span>
                      <span className="text-red-500">Outstanding: {formatCurrency(outstanding)}</span>
                    </div>
                    <div className="mt-2 bg-gray-100 rounded-full h-1.5">
                      <div className="bg-amber-500 rounded-full h-1.5" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          }
        </Card>
      </div>

      {/* Invoices */}
      <Card noPadding>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <FileText size={16} className="text-amber-600" />
            <h3 className="font-semibold text-gray-900">Invoices ({invoices.length})</h3>
          </div>
          <Link href={`/invoices/new?client=${id}`}>
            <Button size="sm">New Invoice</Button>
          </Link>
        </div>
        {invoices.length === 0
          ? <p className="text-sm text-gray-400 px-5 py-6">No invoices created</p>
          : <div className="divide-y divide-gray-100">
            {invoices.map(inv => (
              <div key={inv.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-900">{inv.invoice_number}</p>
                  <p className="text-xs text-gray-400">{formatDate(inv.invoice_date)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge status={inv.status} />
                  <Link href={`/invoices/${inv.id}`}>
                    <Button variant="ghost" size="sm">View</Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        }
      </Card>

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Client" size="lg">
        <ClientForm defaultValues={client} onSuccess={(updated) => { setClient(updated); setShowEdit(false) }} onCancel={() => setShowEdit(false)} />
      </Modal>
    </div>
  )
}
