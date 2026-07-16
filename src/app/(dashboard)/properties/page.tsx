'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { Plus, Search, Pencil, Trash2, Building2, Upload, Download, FileSpreadsheet, AlertCircle, CheckCircle2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Property } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency } from '@/lib/utils'
import { PropertyForm } from '@/components/properties/PropertyForm'
import { exportToCSV, exportToXLSX, parseFileToRows } from '@/lib/csv'

interface ImportResult { success: number; failed: number; errors: string[] }

const STATUS_FILTER = ['all', 'available', 'reserved', 'sold'] as const

export default function PropertiesPage() {
  const [properties, setProperties] = useState<Property[]>([])
  const [filtered, setFiltered]     = useState<Property[]>([])
  const [search, setSearch]         = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [loading, setLoading]       = useState(true)
  const [showModal, setShowModal]   = useState(false)
  const [editing, setEditing]       = useState<Property | null>(null)
  const [importing, setImporting]   = useState(false)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const supabase = createClient()

  const fetchProperties = useCallback(async () => {
    const { data } = await supabase.from('properties').select('*').order('created_at', { ascending: false })
    setProperties((data ?? []) as Property[])
    setLoading(false)
  }, []) // eslint-disable-line

  useEffect(() => { fetchProperties() }, [fetchProperties])

  useEffect(() => {
    const q = search.toLowerCase()
    setFiltered(properties.filter(p => {
      const matchSearch = p.estate_name.toLowerCase().includes(q) || p.plot_number.toLowerCase().includes(q) || (p.plot_size ?? '').toLowerCase().includes(q)
      const matchStatus = statusFilter === 'all' || p.status === statusFilter
      return matchSearch && matchStatus
    }))
  }, [search, statusFilter, properties])

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this property?')) return
    await supabase.from('properties').delete().eq('id', id)
    fetchProperties()
  }

  // ── Export ──────────────────────────────────────────────────────────────────
  const exportRows = () => properties.map(p => ({
    'Estate Name':    p.estate_name,
    'Plot Number':    p.plot_number,
    'Plot Size':      p.plot_size ?? '',
    'Selling Price':  p.selling_price,
    'Status':         p.status,
  }))

  const downloadTemplate = () => {
    exportToCSV([{
      'Estate Name':   'Sunrise Estate',
      'Plot Number':   'A12',
      'Plot Size':     '600sqm',
      'Selling Price': '15000000',
      'Status':        'available',
    }], 'properties_template')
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
      const errors: string[] = []

      for (const [i, row] of rows.entries()) {
        const estate = row['Estate Name'] || row['estate_name'] || ''
        const plot   = row['Plot Number'] || row['plot_number'] || ''
        const price  = parseFloat(row['Selling Price'] || row['selling_price'] || '0')

        if (!estate || !plot) {
          errors.push(`Row ${i + 2}: missing Estate Name or Plot Number`)
          continue
        }
        if (isNaN(price) || price <= 0) {
          errors.push(`Row ${i + 2} (${estate} ${plot}): invalid Selling Price`)
          continue
        }

        const rawStatus = (row['Status'] || row['status'] || 'available').toLowerCase().trim()
        const status = ['available', 'reserved', 'sold'].includes(rawStatus) ? rawStatus : 'available'

        const { error } = await supabase.from('properties').insert({
          estate_name:   estate.trim(),
          plot_number:   plot.trim(),
          plot_size:     (row['Plot Size'] || row['plot_size'] || '').trim() || null,
          selling_price: price,
          status,
        })
        if (error) errors.push(`Row ${i + 2} (${estate}): ${error.message}`)
        else success++
      }

      setImportResult({ success, failed: errors.length, errors })
      if (success > 0) fetchProperties()
    } catch {
      setImportResult({ success: 0, failed: 1, errors: ['Failed to parse file. Use the template format.'] })
    } finally {
      setImporting(false)
    }
  }

  if (loading) return <PageLoader />

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Properties</h1>
          <p className="text-sm text-gray-500">{properties.length} total properties</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input ref={fileInputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={handleImport} />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} loading={importing}>
            <Upload size={14} /> Import
          </Button>
          <div className="relative group">
            <Button variant="outline" size="sm">
              <Download size={14} /> Export
            </Button>
            <div className="absolute right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-10 hidden group-hover:block min-w-[160px]">
              <button onClick={() => exportToCSV(exportRows(), 'properties')}
                className="flex items-center gap-2 w-full px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                <FileSpreadsheet size={14} /> Export CSV
              </button>
              <button onClick={() => exportToXLSX(exportRows(), 'properties')}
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
            <Plus size={16} /> Add Property
          </Button>
        </div>
      </div>

      {/* Import result */}
      {importResult && (
        <div className={`rounded-xl border p-4 flex items-start gap-3 ${
          importResult.failed === 0 ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'
        }`}>
          {importResult.failed === 0
            ? <CheckCircle2 size={18} className="text-green-600 shrink-0 mt-0.5" />
            : <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />}
          <div className="flex-1 text-sm">
            <p className="font-semibold text-gray-900">
              {importResult.success} imported{importResult.failed > 0 ? `, ${importResult.failed} failed` : ' successfully'}
            </p>
            {importResult.errors.slice(0, 5).map((e, i) => (
              <p key={i} className="text-xs text-gray-600 mt-0.5">{e}</p>
            ))}
          </div>
          <button onClick={() => setImportResult(null)} className="text-gray-400 hover:text-gray-600" aria-label="Dismiss import result"><X size={16} /></button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search properties..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-900" />
        </div>
        <div className="flex gap-1 flex-wrap">
          {STATUS_FILTER.map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                statusFilter === s ? 'bg-ink text-white' : 'bg-white border border-gray-300 text-gray-600 hover:bg-gray-50'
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
            <Building2 size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No properties found</p>
            <p className="text-sm text-gray-400 mt-1">
              {search ? 'Try a different search term' : 'Add a property or import a spreadsheet'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Estate</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Plot</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600 hidden sm:table-cell">Size</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Price</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(p => (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{p.estate_name}</td>
                    <td className="px-4 py-3 text-gray-600">{p.plot_number}</td>
                    <td className="px-4 py-3 text-gray-500 hidden sm:table-cell">{p.plot_size ?? '—'}</td>
                    <td className="px-4 py-3 font-semibold text-gray-900">{formatCurrency(p.selling_price)}</td>
                    <td className="px-4 py-3"><Badge status={p.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button onClick={() => { setEditing(p); setShowModal(true) }}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded" aria-label="Edit property"><Pencil size={15} /></button>
                        <button onClick={() => handleDelete(p.id)}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded" aria-label="Delete property"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={showModal} onClose={() => { setShowModal(false); setEditing(null) }}
        title={editing ? 'Edit Property' : 'Add Property'}>
        <PropertyForm defaultValues={editing ?? undefined}
          onSuccess={() => { setShowModal(false); setEditing(null); fetchProperties() }}
          onCancel={() => { setShowModal(false); setEditing(null) }} />
      </Modal>
    </div>
  )
}
