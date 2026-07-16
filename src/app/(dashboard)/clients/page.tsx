'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import Link from 'next/link'
import { Plus, Search, Pencil, Trash2, Eye, User, Upload, Download, FileSpreadsheet, AlertCircle, CheckCircle2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Client } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { ClientForm } from '@/components/clients/ClientForm'
import { PageLoader } from '@/components/ui/Spinner'
import { Pagination } from '@/components/ui/Pagination'
import { formatDate } from '@/lib/utils'
import { exportToCSV, exportToXLSX, parseFileToRows } from '@/lib/csv'

interface ImportResult { success: number; incomplete: number; failed: number; errors: string[] }

// A record is usable with just a name; these are what we nudge staff to complete
const missingFields = (c: Client): string[] => {
  const missing: string[] = []
  if (!c.email) missing.push('email')
  if (!c.phone) missing.push('phone')
  return missing
}

export default function ClientsPage() {
  const PAGE_SIZE = 50
  const [clients, setClients]     = useState<Client[]>([])
  const [search, setSearch]       = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage]           = useState(0)
  const [total, setTotal]         = useState(0)
  const [loading, setLoading]     = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing]     = useState<Client | null>(null)
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const supabase = createClient()

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 350)
    return () => clearTimeout(t)
  }, [search])

  const fetchClients = useCallback(async () => {
    setLoading(true)
    let query = supabase.from('clients').select('*', { count: 'exact' })
    if (debounced) {
      query = query.or(
        `client_name.ilike.%${debounced}%,email.ilike.%${debounced}%,company_name.ilike.%${debounced}%,phone.ilike.%${debounced}%`
      )
    }
    const from = page * PAGE_SIZE
    const { data, count } = await query.order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1)
    setClients((data ?? []) as Client[])
    setTotal(count ?? 0)
    setLoading(false)
  }, [debounced, page]) // eslint-disable-line

  useEffect(() => { fetchClients() }, [fetchClients])

  // Export pulls ALL clients (not just the current page) so nothing is lost
  const fetchAllClients = async (): Promise<Client[]> => {
    const { data } = await supabase.from('clients').select('*').order('created_at', { ascending: false })
    return (data ?? []) as Client[]
  }

  const handleDelete = async (id: string) => {
    // Clients with financial history are protected by DB constraints —
    // check first so the user gets a clear explanation instead of silence.
    const [{ count: sales }, { count: invoices }, { count: receipts }] = await Promise.all([
      supabase.from('sales').select('id', { count: 'exact', head: true }).eq('client_id', id),
      supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('client_id', id),
      supabase.from('receipts').select('id', { count: 'exact', head: true }).eq('client_id', id),
    ])
    const links: string[] = []
    if (sales) links.push(`${sales} sale${sales > 1 ? 's' : ''}`)
    if (invoices) links.push(`${invoices} invoice${invoices > 1 ? 's' : ''}`)
    if (receipts) links.push(`${receipts} receipt${receipts > 1 ? 's' : ''}`)
    if (links.length > 0) {
      alert(`This client cannot be deleted — they have ${links.join(', ')} on record. Financial records must stay traceable to their client. You can edit the client's details instead.`)
      return
    }
    if (!confirm('Delete this client? This cannot be undone.')) return
    const { error } = await supabase.from('clients').delete().eq('id', id)
    if (error) {
      alert(`Could not delete client: ${error.message}`)
      return
    }
    fetchClients()
  }

  // ── Export ──────────────────────────────────────────────────────────────────
  const exportRows = (rows: Client[]) => rows.map(c => ({
    'Full Name':    c.client_name,
    'Company':      c.company_name ?? '',
    'Email':        c.email ?? '',
    'Phone':        c.phone ?? '',
    'Address':      c.address ?? '',
    'Notes':        c.notes ?? '',
    'Date Added':   c.created_at ? formatDate(c.created_at) : '',
  }))

  const downloadTemplate = () => {
    exportToCSV([{
      'Full Name': 'John Doe',
      'Company':   'Doe Enterprises',
      'Email':     'john@example.com',
      'Phone':     '08012345678',
      'Address':   'No. 1 Example St, Abuja',
      'Notes':     '',
    }], 'clients_template')
  }

  // ── Import ──────────────────────────────────────────────────────────────────
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setImporting(true)
    setImportResult(null)

    try {
      const rows = await parseFileToRows(file)
      let success = 0
      let incomplete = 0
      const errors: string[] = []

      for (const [i, row] of rows.entries()) {
        // Only a name is required — partial records import and get flagged
        // in the list for later completion instead of being rejected.
        const name  = (row['Full Name'] || row['full_name'] || row['name'] || row['client_name'] || '').trim()
        const email = (row['Email']     || row['email']     || '').trim().toLowerCase()
        const phone = (row['Phone']     || row['phone']     || '').trim()
        if (!name) {
          errors.push(`Row ${i + 2}: skipped — no name at all`)
          continue
        }
        const { error } = await supabase.from('clients').insert({
          client_name:  name,
          company_name: (row['Company']  || row['company_name'] || '').trim() || null,
          email:        email || null,
          phone:        phone || null,
          address:      (row['Address']  || row['address']      || '').trim() || null,
          notes:        (row['Notes']    || row['notes']        || '').trim() || null,
        })
        if (error) errors.push(`Row ${i + 2} (${name}): ${error.message}`)
        else {
          success++
          if (!email || !phone) incomplete++
        }
      }

      setImportResult({ success, incomplete, failed: errors.length, errors })
      if (success > 0) fetchClients()
    } catch {
      setImportResult({ success: 0, incomplete: 0, failed: 1, errors: ['Failed to parse file. Use the template format.'] })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Clients</h1>
          <p className="text-sm text-gray-500">{total.toLocaleString()} total clients</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Import */}
          <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleImport} />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} loading={importing}>
            <Upload size={14} /> Import
          </Button>
          {/* Export */}
          <div className="relative group">
            <Button variant="outline" size="sm">
              <Download size={14} /> Export
            </Button>
            <div className="absolute right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-10 hidden group-hover:block min-w-[160px]">
              <button onClick={async () => exportToCSV(exportRows(await fetchAllClients()), 'clients')}
                className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                <FileSpreadsheet size={14} /> Export CSV
              </button>
              <button onClick={async () => exportToXLSX(exportRows(await fetchAllClients()), 'clients')}
                className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                <FileSpreadsheet size={14} /> Export Excel
              </button>
              <div className="border-t border-gray-100" />
              <button onClick={downloadTemplate}
                className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-gray-500 hover:bg-gray-50">
                <Download size={14} /> Download Template
              </button>
            </div>
          </div>
          <Button onClick={() => { setEditing(null); setShowModal(true) }}>
            <Plus size={16} /> Add Client
          </Button>
        </div>
      </div>

      {/* Import result banner */}
      {importResult && (
        <div className={`rounded-xl border p-4 flex items-start gap-3 ${
          importResult.failed === 0 ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'
        }`}>
          {importResult.failed === 0
            ? <CheckCircle2 size={18} className="text-green-600 shrink-0 mt-0.5" />
            : <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />}
          <div className="flex-1 text-sm">
            <p className="font-semibold text-gray-900">
              {importResult.success} imported{importResult.incomplete > 0 ? ` (${importResult.incomplete} missing email/phone — flagged in the list)` : ''}{importResult.failed > 0 ? `, ${importResult.failed} skipped` : ''}
            </p>
            {importResult.errors.slice(0, 5).map((e, i) => (
              <p key={i} className="text-xs text-gray-600 mt-0.5">{e}</p>
            ))}
          </div>
          <button onClick={() => setImportResult(null)} className="text-gray-400 hover:text-gray-600 shrink-0" aria-label="Dismiss import result"><X size={16} /></button>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients..."
          className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900" />
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16"><PageLoader /></div>
        ) : clients.length === 0 ? (
          <div className="text-center py-16">
            <User size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">No clients found</p>
            <p className="text-sm text-gray-400 mt-1">
              {search ? 'Try a different search term' : 'Add your first client or import a spreadsheet'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Client</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden sm:table-cell">Email</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Phone</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden lg:table-cell">Added</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {clients.map(client => (
                  <tr key={client.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {client.passport_url
                          ? <img src={client.passport_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                          : <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 font-semibold text-xs">{client.client_name.charAt(0)}</div>
                        }
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-gray-900">{client.client_name}</p>
                            {missingFields(client).length > 0 && (
                              <span
                                className="text-[10px] uppercase font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 cursor-default"
                                title={`Missing: ${missingFields(client).join(', ')}. Click the pencil to complete this record.`}>
                                incomplete
                              </span>
                            )}
                          </div>
                          {client.company_name && <p className="text-xs text-gray-400">{client.company_name}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600 hidden sm:table-cell">{client.email ?? <span className="text-gray-300">—</span>}</td>
                    <td className="px-4 py-3 text-gray-600 hidden md:table-cell">{client.phone ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-400 hidden lg:table-cell">{formatDate(client.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <Link href={`/clients/${client.id}`}>
                          <button className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded" aria-label="View client"><Eye size={15} /></button>
                        </Link>
                        <button onClick={() => { setEditing(client); setShowModal(true) }}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded" aria-label="Edit client"><Pencil size={15} /></button>
                        <button onClick={() => handleDelete(client.id)}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded" aria-label="Delete client"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
          </div>
        )}
      </div>

      <Modal open={showModal} onClose={() => { setShowModal(false); setEditing(null) }}
        title={editing ? 'Edit Client' : 'Add New Client'} size="lg">
        <ClientForm defaultValues={editing ?? undefined}
          onSuccess={() => { setShowModal(false); setEditing(null); fetchClients() }}
          onCancel={() => { setShowModal(false); setEditing(null) }} />
      </Modal>
    </div>
  )
}
