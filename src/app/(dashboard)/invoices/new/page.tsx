'use client'
import { useSearchParams, useRouter } from 'next/navigation'
import { Suspense } from 'react'
import { ArrowLeft } from 'lucide-react'
import { InvoiceForm } from '@/components/invoices/InvoiceForm'
import { Invoice } from '@/types/database'

function NewInvoiceContent() {
  const router = useRouter()
  const params = useSearchParams()
  const clientId = params.get('client') ?? undefined
  const saleId = params.get('sale') ?? undefined

  const handleSuccess = (invoice: Invoice) => {
    router.push(`/invoices/${invoice.id}`)
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex items-center gap-4">
        <button onClick={() => router.back()} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">New Invoice</h1>
          <p className="text-sm text-gray-500">Fill in the details to create an invoice</p>
        </div>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
        <InvoiceForm
          preselectedClientId={clientId}
          preselectedSaleId={saleId}
          onSuccess={handleSuccess}
          onCancel={() => router.back()}
        />
      </div>
    </div>
  )
}

export default function NewInvoicePage() {
  return (
    <Suspense>
      <NewInvoiceContent />
    </Suspense>
  )
}
