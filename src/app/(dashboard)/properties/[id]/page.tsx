'use client'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Edit2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Property } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { PageLoader } from '@/components/ui/Spinner'
import { PropertyForm } from '@/components/properties/PropertyForm'
import { formatCurrency, formatDate } from '@/lib/utils'

export default function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [property, setProperty] = useState<Property | null>(null)
  const [sale, setSale] = useState<any | null>(null)
  const [showEdit, setShowEdit] = useState(false)
  const [loading, setLoading] = useState(true)
  const supabase = createClient()

  const load = async () => {
    const [{ data: p }, { data: s }] = await Promise.all([
      supabase.from('properties').select('*').eq('id', id).single(),
      supabase.from('sales').select('*, client:clients(client_name, email), payments(amount)').eq('property_id', id).maybeSingle(),
    ])
    setProperty(p)
    setSale(s)
    setLoading(false)
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  if (loading) return <PageLoader />
  if (!property) return <div className="p-6 text-gray-500">Property not found</div>

  const paid = (sale?.payments ?? []).reduce((s: number, p: any) => s + Number(p.amount), 0)
  const outstanding = sale ? Number(sale.sale_price) - paid : 0

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        <button onClick={() => router.back()} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{property.estate_name}</h1>
            <Badge status={property.status} />
          </div>
          <p className="text-sm text-gray-500">Plot {property.plot_number}{property.plot_size ? ` · ${property.plot_size}` : ''}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowEdit(true)}><Edit2 size={14} /> Edit</Button>
      </div>

      {/* Property Info */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="font-semibold text-gray-900 mb-4">Property Details</h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-gray-500">Estate Name</p>
            <p className="font-medium text-gray-900">{property.estate_name}</p>
          </div>
          <div>
            <p className="text-gray-500">Plot Number</p>
            <p className="font-medium text-gray-900">{property.plot_number}</p>
          </div>
          {property.plot_size && (
            <div>
              <p className="text-gray-500">Plot Size</p>
              <p className="font-medium text-gray-900">{property.plot_size}</p>
            </div>
          )}
          <div>
            <p className="text-gray-500">Selling Price</p>
            <p className="font-bold text-gray-900">{formatCurrency(property.selling_price)}</p>
          </div>
          <div>
            <p className="text-gray-500">Status</p>
            <Badge status={property.status} />
          </div>
          <div>
            <p className="text-gray-500">Listed</p>
            <p className="font-medium text-gray-900">{formatDate(property.created_at)}</p>
          </div>
        </div>
      </div>

      {/* Sale Info */}
      {sale && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="font-semibold text-gray-900 mb-4">Sale Information</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="bg-gray-50 rounded-lg p-3">
              <p className="text-xs text-gray-500">Buyer</p>
              <p className="font-semibold text-gray-900">{sale.client?.client_name}</p>
              <p className="text-xs text-gray-400">{sale.client?.email}</p>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <p className="text-xs text-gray-500">Sale Price</p>
              <p className="font-bold text-gray-900">{formatCurrency(sale.sale_price)}</p>
            </div>
            <div className="bg-gray-50 rounded-lg p-3">
              <p className="text-xs text-gray-500">Purchase Date</p>
              <p className="font-semibold text-gray-900">{formatDate(sale.purchase_date)}</p>
            </div>
            <div className="bg-green-50 rounded-lg p-3">
              <p className="text-xs text-gray-500">Paid</p>
              <p className="font-bold text-green-700">{formatCurrency(paid)}</p>
            </div>
            <div className="bg-red-50 rounded-lg p-3">
              <p className="text-xs text-gray-500">Outstanding</p>
              <p className="font-bold text-red-600">{formatCurrency(outstanding)}</p>
            </div>
          </div>
        </div>
      )}

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Property">
        <PropertyForm
          defaultValues={property}
          onSuccess={() => { setShowEdit(false); load() }}
          onCancel={() => setShowEdit(false)}
        />
      </Modal>
    </div>
  )
}
