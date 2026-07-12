'use client'
import { useEffect, useState } from 'react'
import { useForm, useFieldArray, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { TextArea } from '@/components/ui/TextArea'
import { Client, Sale, Invoice } from '@/types/database'
import { formatCurrency, calculateInvoiceTotals } from '@/lib/utils'

const itemSchema = z.object({
  description: z.string().min(1, 'Description required'),
  quantity: z.string(),
  unit_price: z.string(),
})

const schema = z.object({
  client_id: z.string().min(1, 'Client is required'),
  sale_id: z.string().optional(),
  invoice_date: z.string().min(1, 'Date required'),
  due_date: z.string().min(1, 'Due date required'),
  vat_rate: z.string(),
  discount_mode: z.string().optional(),
  discount: z.string(),
  status: z.enum(['draft', 'sent', 'paid', 'overdue']),
  notes: z.string().optional(),
  items: z.array(itemSchema).min(1, 'At least one item required'),
})

type FormData = z.infer<typeof schema>

interface InvoiceFormProps {
  defaultValues?: Partial<Invoice>
  preselectedClientId?: string
  preselectedSaleId?: string
  onSuccess: (invoice: Invoice) => void
  onCancel: () => void
}

export function InvoiceForm({ defaultValues, preselectedClientId, preselectedSaleId, onSuccess, onCancel }: InvoiceFormProps) {
  const [clients, setClients] = useState<Client[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  const { register, handleSubmit, watch, control, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      client_id: defaultValues?.client_id ?? preselectedClientId ?? '',
      sale_id: defaultValues?.sale_id ?? preselectedSaleId ?? '',
      invoice_date: defaultValues?.invoice_date ?? new Date().toISOString().split('T')[0],
      due_date: defaultValues?.due_date ?? new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      vat_rate: (defaultValues?.vat_rate ?? 0).toString(),
      discount_mode: 'amount',
      discount: (defaultValues?.discount ?? 0).toString(),
      status: defaultValues?.status ?? 'draft',
      notes: defaultValues?.notes ?? '',
      items: (defaultValues?.items ?? []).length > 0
        ? (defaultValues!.items!.map(i => ({ description: i.description, quantity: i.quantity.toString(), unit_price: i.unit_price.toString() })))
        : [{ description: 'Land Purchase', quantity: '1', unit_price: '0' }],
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  const watchedItems    = watch('items')
  const watchedVat      = watch('vat_rate')
  const watchedDiscount = watch('discount')
  const watchedDiscountMode = watch('discount_mode')
  const watchedClientId = watch('client_id')

  // Filter sales to only the selected client
  const clientSales = sales.filter(s => !watchedClientId || s.client_id === watchedClientId)

  const parsedItems = watchedItems.map(i => ({ quantity: parseFloat(i.quantity) || 0, unit_price: parseFloat(i.unit_price) || 0 }))
  const subtotalForDiscount = parsedItems.reduce((s, i) => s + i.quantity * i.unit_price, 0)
  const discountValue = parseFloat(watchedDiscount) || 0
  const discountAsAmount = watchedDiscountMode === 'percent'
    ? Math.round((subtotalForDiscount * discountValue / 100) * 100) / 100
    : discountValue
  const totals = calculateInvoiceTotals(parsedItems, parseFloat(watchedVat) || 0, discountAsAmount)

  useEffect(() => {
    const load = async () => {
      const [{ data: c }, { data: s }] = await Promise.all([
        supabase.from('clients').select('id, client_name').order('client_name'),
        supabase.from('sales').select('id, sale_price, client_id, property:properties(estate_name, plot_number)').is('deleted_at', null).order('created_at', { ascending: false }),
      ])
      setClients((c ?? []) as any)
      setSales((s ?? []) as any)
    }
    load()
  }, []) // eslint-disable-line

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      const invoicePayload = {
        client_id: data.client_id,
        sale_id: data.sale_id || null,
        invoice_date: data.invoice_date,
        due_date: data.due_date,
        vat_rate: parseFloat(data.vat_rate) || 0,
        discount: discountAsAmount,
        status: data.status,
        notes: data.notes,
      }

      let invoice
      const itemsForDb = data.items.map(i => ({
        description: i.description,
        quantity:    parseFloat(i.quantity) || 0,
        unit_price:  parseFloat(i.unit_price) || 0,
      }))

      if (defaultValues?.id) {
        // Atomic update via RPC — invoice + items in one transaction
        const { error: rpcErr } = await supabase.rpc('update_invoice_atomic', {
          p_invoice_id:   defaultValues.id,
          p_invoice_data: invoicePayload,
          p_items:        itemsForDb,
        })
        if (rpcErr) throw rpcErr

        const { data: refreshed } = await supabase.from('invoices').select('*').eq('id', defaultValues.id).single()
        invoice = refreshed
      } else {
        const { data: created, error } = await supabase.from('invoices').insert(invoicePayload).select().single()
        if (error) throw error
        const items = itemsForDb.map(i => ({ ...i, invoice_id: created.id }))
        const { error: itemsErr } = await supabase.from('invoice_items').insert(items)
        if (itemsErr) {
          // Rollback: delete the invoice we just created so we don't leave it without items
          await supabase.from('invoices').delete().eq('id', created.id)
          throw itemsErr
        }
        invoice = created
      }
      onSuccess(invoice)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Select label="Client" {...register('client_id')} error={errors.client_id?.message} required placeholder="Select client..."
          options={clients.map(c => ({ value: c.id, label: c.client_name }))} />
        <Select label="Linked Sale (optional)" {...register('sale_id')}
          placeholder="No sale linked"
          options={clientSales.map(s => {
            const prop = s.property as any
            const label = prop?.estate_name
              ? `${prop.estate_name}${prop.plot_number ? ` — Plot ${prop.plot_number}` : ''}`
              : `Sale ${s.id.slice(0, 8)}`
            return { value: s.id, label }
          })} />
        <Input label="Invoice Date" type="date" {...register('invoice_date')} error={errors.invoice_date?.message} required />
        <Input label="Due Date" type="date" {...register('due_date')} error={errors.due_date?.message} required />
        <Input label="VAT Rate (%)" type="number" step="0.1" {...register('vat_rate')} />
        <div className="grid grid-cols-3 gap-2">
          <Select label="Discount" {...register('discount_mode')} options={[
            { value: 'amount', label: '₦' },
            { value: 'percent', label: '%' },
          ]} />
          <div className="col-span-2">
            <Input
              label={watchedDiscountMode === 'percent' ? 'Value (%)' : 'Value (₦)'}
              type="number" step="0.01" min="0"
              {...register('discount')}
            />
          </div>
        </div>
        <Select label="Status" {...register('status')} options={[
          { value: 'draft', label: 'Draft' },
          { value: 'sent', label: 'Sent' },
          { value: 'paid', label: 'Paid' },
          { value: 'overdue', label: 'Overdue' },
        ]} />
      </div>

      {/* Line Items */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-sm font-medium text-gray-700">Invoice Items</label>
          <button type="button" onClick={() => append({ description: '', quantity: '1', unit_price: '0' })}
            className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-700 font-medium">
            <Plus size={13} /> Add Item
          </button>
        </div>
        <div className="space-y-2">
          {fields.map((field, i) => (
            <div key={field.id} className="flex gap-2 items-start">
              <div className="flex-1">
                <input {...register(`items.${i}.description`)} placeholder="Description"
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-ink focus:ring-[3px] focus:ring-ink/10" />
              </div>
              <div className="w-20">
                <input {...register(`items.${i}.quantity`)} placeholder="Qty" type="number" step="0.01"
                  className="w-full px-2 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-ink focus:ring-[3px] focus:ring-ink/10 text-center" />
              </div>
              <div className="w-32">
                <input {...register(`items.${i}.unit_price`)} placeholder="Unit Price" type="number" step="0.01"
                  className="w-full px-2 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-ink focus:ring-[3px] focus:ring-ink/10" />
              </div>
              <div className="w-28 pt-2 text-sm font-medium text-gray-700 text-right">
                {formatCurrency((parseFloat(watchedItems[i]?.quantity) || 0) * (parseFloat(watchedItems[i]?.unit_price) || 0))}
              </div>
              {fields.length > 1 && (
                <button type="button" onClick={() => remove(i)} className="pt-2 text-gray-400 hover:text-red-500">
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
        {errors.items && <p className="text-xs text-red-600 mt-1">{errors.items.message}</p>}
      </div>

      {/* Totals */}
      <div className="bg-gray-50 rounded-lg p-4 space-y-2 text-sm">
        <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{formatCurrency(totals.subtotal)}</span></div>
        {totals.discountAmount > 0 && <div className="flex justify-between text-gray-600"><span>Discount{watchedDiscountMode === 'percent' ? ` (${discountValue}%)` : ''}</span><span>-{formatCurrency(totals.discountAmount)}</span></div>}
        <div className="flex justify-between text-gray-600"><span>VAT ({watchedVat}%)</span><span>{formatCurrency(totals.vatAmount)}</span></div>
        <div className="flex justify-between font-bold text-gray-900 border-t border-gray-200 pt-2"><span>Total Due</span><span className="text-lg">{formatCurrency(totals.total)}</span></div>
      </div>

      <TextArea label="Notes" {...register('notes')} placeholder="Additional notes..." />

      <div className="flex gap-3 justify-end pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={loading}>{defaultValues?.id ? 'Update Invoice' : 'Create Invoice'}</Button>
      </div>
    </form>
  )
}
