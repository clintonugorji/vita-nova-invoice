'use client'
import { useEffect, useState, useCallback } from 'react'
import { Plus, Search, Pencil, Trash2, Building2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Property } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Badge } from '@/components/ui/Badge'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency } from '@/lib/utils'
import { PropertyForm } from '@/components/properties/PropertyForm'

const STATUS_FILTER = ['all', 'available', 'reserved', 'sold'] as const

export default function PropertiesPage() {
  const [properties, setProperties] = useState<Property[]>([])
  const [filtered, setFiltered] = useState<Property[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Property | null>(null)
  const supabase = createClient()

  const fetchProperties = useCallback(async () => {
    const { data } = await supabase.from('properties').select('*').order('created_at', { ascending: false })
    setProperties(data ?? [])
    setLoading(false)
  }, []) // eslint-disable-line

  useEffect(() => { fetchProperties() }, [fetchProperties])

  useEffect(() => {
    const q = search.toLowerCase()
    setFiltered(properties.filter(p => {
      const matchSearch = p.estate_name.toLowerCase().includes(q) || p.plot_number.toLowerCase().includes(q)
      const matchStatus = statusFilter === 'all' || p.status === statusFilter
      return matchSearch && matchStatus
    }))
  }, [search, statusFilter, properties])

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this property?')) return
    await supabase.from('properties').delete().eq('id', id)
    fetchProperties()
  }

  if (loading) return <PageLoader />

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Properties</h1>
          <p className="text-sm text-gray-500">{properties.length} total properties</p>
        </div>
        <Button onClick={() => { setEditing(null); setShowModal(true) }}>
          <Plus size={16} /> Add Property
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search properties..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500" />
        </div>
        <div className="flex gap-1 flex-wrap">
          {STATUS_FILTER.map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${statusFilter === s ? 'bg-amber-600 text-white' : 'bg-white border border-gray-300 text-gray-600 hover:bg-gray-50'}`}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="text-center py-16">
            <Building2 size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500">No properties found</p>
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
                  <th className="px-4 py-3"></th>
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
                        <button onClick={() => { setEditing(p); setShowModal(true) }} className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded"><Pencil size={15} /></button>
                        <button onClick={() => handleDelete(p.id)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={showModal} onClose={() => { setShowModal(false); setEditing(null) }} title={editing ? 'Edit Property' : 'Add Property'}>
        <PropertyForm defaultValues={editing ?? undefined} onSuccess={() => { setShowModal(false); setEditing(null); fetchProperties() }} onCancel={() => { setShowModal(false); setEditing(null) }} />
      </Modal>
    </div>
  )
}
