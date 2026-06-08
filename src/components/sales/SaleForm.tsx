'use client'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Client, Property, Sale } from '@/types/database'

const schema = z.object({
  client_id: z.string().min(1, 'Client is required'),
  property_id: z.string().min(1, 'Property is required'),
  sale_price: z.string().min(1, 'Sale price is required'),
  purchase_date: z.string().min(1, 'Date is required'),
})

type FormData = z.infer<typeof schema>

interface SaleFormProps {
  defaultValues?: Partial<Sale>
  onSuccess: (sale: Sale) => void
  onCancel: () => void
}

export function SaleForm({ defaultValues, onSuccess, onCancel }: SaleFormProps) {
  const [clients, setClients] = useState<Client[]>([])
  const [properties, setProperties] = useState<Property[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const [{ data: c }, { data: p }] = await Promise.all([
        supabase.from('clients').select('id, client_name').order('client_name'),
        supabase.from('properties').select('id, estate_name, plot_number, selling_price, status').in('status', ['available', 'reserved']).order('estate_name'),
      ])
      setClients((c ?? []) as any)
      setProperties((p ?? []) as any)
    }
    load()
  }, []) // eslint-disable-line

  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      client_id: defaultValues?.client_id ?? '',
      property_id: defaultValues?.property_id ?? '',
      sale_price: defaultValues?.sale_price?.toString() ?? '',
      purchase_date: defaultValues?.purchase_date ?? new Date().toISOString().split('T')[0],
    },
  })

  const selectedPropertyId = watch('property_id')
  useEffect(() => {
    const prop = properties.find(p => p.id === selectedPropertyId)
    if (prop) setValue('sale_price', prop.selling_price.toString())
  }, [selectedPropertyId, properties, setValue])

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      const payload = { ...data, sale_price: parseFloat(data.sale_price) }
      let result
      if (defaultValues?.id) {
        const { data: updated, error } = await supabase.from('sales').update(payload).eq('id', defaultValues.id).select().single()
        if (error) throw error
        result = updated
      } else {
        const { data: created, error } = await supabase.from('sales').insert(payload).select().single()
        if (error) throw error
        // Mark property as sold
        await supabase.from('properties').update({ status: 'sold' }).eq('id', data.property_id)
        result = created
      }
      onSuccess(result)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
      <Select label="Client" {...register('client_id')} error={errors.client_id?.message} required placeholder="Select client..."
        options={clients.map(c => ({ value: c.id, label: c.client_name }))} />
      <Select label="Property" {...register('property_id')} error={errors.property_id?.message} required placeholder="Select property..."
        options={properties.map(p => ({ value: p.id, label: p.plot_number ? `${p.estate_name} — Plot ${p.plot_number}` : p.estate_name }))} />
      <Input label="Sale Price (₦)" type="number" step="0.01" {...register('sale_price')} error={errors.sale_price?.message} required />
      <Input label="Purchase Date" type="date" {...register('purchase_date')} error={errors.purchase_date?.message} required />
      <div className="flex gap-3 justify-end pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={loading}>{defaultValues?.id ? 'Update Sale' : 'Create Sale'}</Button>
      </div>
    </form>
  )
}
