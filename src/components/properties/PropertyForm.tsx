'use client'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Property } from '@/types/database'

const schema = z.object({
  estate_name: z.string().min(2, 'Estate name is required'),
  plot_number: z.string().min(1, 'Plot number is required'),
  plot_size: z.string().optional(),
  selling_price: z.string().min(1, 'Price is required'),
  status: z.enum(['available', 'reserved', 'sold']),
  total_units: z.string().optional(),
})

type FormData = z.infer<typeof schema>

interface PropertyFormProps {
  defaultValues?: Partial<Property>
  onSuccess: (property: Property) => void
  onCancel: () => void
}

export function PropertyForm({ defaultValues, onSuccess, onCancel }: PropertyFormProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      estate_name: defaultValues?.estate_name ?? '',
      plot_number: defaultValues?.plot_number ?? '',
      plot_size: defaultValues?.plot_size ?? '',
      selling_price: defaultValues?.selling_price?.toString() ?? '',
      status: defaultValues?.status ?? 'available',
      total_units: defaultValues?.total_units?.toString() ?? '',
    },
  })

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      const totalUnits = data.total_units?.trim() ? parseInt(data.total_units, 10) : null
      if (totalUnits !== null && (!Number.isInteger(totalUnits) || totalUnits < 1)) {
        throw new Error('Total units must be a whole number of 1 or more, or left blank if unknown')
      }
      const payload = { ...data, selling_price: parseFloat(data.selling_price), total_units: totalUnits }
      let result
      if (defaultValues?.id) {
        const { data: updated, error } = await supabase.from('properties').update(payload).eq('id', defaultValues.id).select().single()
        if (error) throw error
        result = updated
      } else {
        const { data: created, error } = await supabase.from('properties').insert(payload).select().single()
        if (error) throw error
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
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="Estate Name" {...register('estate_name')} error={errors.estate_name?.message} required />
        <Input label="Property Code (e.g. P009)" {...register('plot_number')} error={errors.plot_number?.message} required />
        <Input label="Plot Size" {...register('plot_size')} placeholder="e.g. 648 sqm" />
        <Input label="Selling Price per Unit (₦)" type="number" step="0.01" {...register('selling_price')} error={errors.selling_price?.message} required />
        <div className="sm:col-span-2">
          <Input label="Total Units (leave blank if unknown)" type="number" min="1" step="1"
            {...register('total_units')} placeholder="e.g. 20 — sales are unlimited until this is set" />
          <p className="text-xs text-gray-400 mt-1">
            With a number set, the property auto-marks “Sold” when all units have buyers and blocks further sales.
            Blank means unknown — units can keep selling and you can fill this in later.
          </p>
        </div>
      </div>
      <Select label="Status" {...register('status')} options={[
        { value: 'available', label: 'Available' },
        { value: 'reserved', label: 'Reserved' },
        { value: 'sold', label: 'Sold' },
      ]} />
      <div className="flex gap-3 justify-end pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={loading}>{defaultValues?.id ? 'Update Property' : 'Create Property'}</Button>
      </div>
    </form>
  )
}
