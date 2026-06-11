'use client'
import { useEffect, useState, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Client, Property, Sale } from '@/types/database'
import { formatCurrency } from '@/lib/utils'

const schema = z.object({
  client_id: z.string().min(1, 'Client is required'),
  property_id: z.string().min(1, 'Property is required'),
  unit_number: z.string().optional(),
  list_price: z.string().min(1, 'Price is required'),
  discount_mode: z.string().optional(),
  discount_value: z.string().optional(),
  purchase_date: z.string().min(1, 'Date is required'),
  enable_schedule: z.boolean().optional(),
  num_installments: z.string().optional(),
  frequency: z.string().optional(),
  start_date: z.string().optional(),
  down_payment_mode: z.string().optional(),
  down_payment_value: z.string().optional(),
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
  const [unitsSold, setUnitsSold] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  useEffect(() => {
    const load = async () => {
      const [{ data: c }, { data: p }] = await Promise.all([
        supabase.from('clients').select('id, client_name').order('client_name'),
        supabase.from('properties').select('id, estate_name, plot_number, selling_price, status, total_units').in('status', ['available', 'reserved']).order('estate_name'),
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
      unit_number: defaultValues?.unit_number ?? '',
      list_price: defaultValues?.sale_price?.toString() ?? '',
      discount_mode: 'amount',
      discount_value: '',
      purchase_date: defaultValues?.purchase_date ?? new Date().toISOString().split('T')[0],
      enable_schedule: false,
      num_installments: '6',
      frequency: 'monthly',
      start_date: new Date().toISOString().split('T')[0],
      down_payment_mode: 'percent',
      down_payment_value: '',
    },
  })

  const enableSchedule = watch('enable_schedule')
  const selectedPropertyId = watch('property_id')
  const listPrice = parseFloat(watch('list_price') || '0') || 0
  const discountMode = watch('discount_mode')
  const discountValue = parseFloat(watch('discount_value') || '0') || 0
  const numInstallments = parseInt(watch('num_installments') || '0') || 0
  const downMode = watch('down_payment_mode')
  const downValue = parseFloat(watch('down_payment_value') || '0') || 0

  useEffect(() => {
    const prop = properties.find(p => p.id === selectedPropertyId)
    if (prop) setValue('list_price', prop.selling_price.toString())
    // How many units of this property already have active sales
    if (selectedPropertyId) {
      supabase.from('sales')
        .select('id', { count: 'exact', head: true })
        .eq('property_id', selectedPropertyId)
        .is('deleted_at', null)
        .then(({ count }) => setUnitsSold(count ?? 0))
    } else {
      setUnitsSold(null)
    }
  }, [selectedPropertyId, properties, setValue]) // eslint-disable-line

  // Live computed breakdown
  const calc = useMemo(() => {
    const discountAmount = discountMode === 'percent'
      ? Math.round((listPrice * discountValue / 100) * 100) / 100
      : discountValue
    const finalPrice = Math.max(0, listPrice - discountAmount)
    const downPaymentAmount = downMode === 'percent'
      ? Math.round((finalPrice * downValue / 100) * 100) / 100
      : downValue
    const balance = Math.max(0, finalPrice - downPaymentAmount)
    const perInstallment = numInstallments > 0 ? balance / numInstallments : 0
    return { discountAmount, finalPrice, downPaymentAmount, balance, perInstallment }
  }, [listPrice, discountMode, discountValue, downMode, downValue, numInstallments])

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      if (calc.finalPrice <= 0) throw new Error('Final price must be greater than 0')
      if (calc.downPaymentAmount > calc.finalPrice) throw new Error('Down payment cannot exceed final price')

      const payload = {
        client_id: data.client_id,
        property_id: data.property_id,
        unit_number: data.unit_number?.trim() || null,
        sale_price: calc.finalPrice,
        purchase_date: data.purchase_date,
      }

      let result
      if (defaultValues?.id) {
        // If the price changed and an installment schedule already exists, it will no
        // longer total the new price. Warn before saving — regenerate from the sale page.
        const priceChanged = Number(defaultValues.sale_price ?? 0) !== calc.finalPrice
        if (priceChanged) {
          const { count } = await supabase
            .from('payment_schedules')
            .select('*', { count: 'exact', head: true })
            .eq('sale_id', defaultValues.id)
          if ((count ?? 0) > 0 && !confirm(
            'This sale has an installment schedule that still totals the OLD price. ' +
            'Saving will not update it automatically — you must regenerate the schedule afterward. Continue?'
          )) {
            setLoading(false)
            return
          }
        }
        const { data: updated, error } = await supabase.from('sales').update(payload).eq('id', defaultValues.id).select().single()
        if (error) throw error
        result = updated
      } else {
        const { data: created, error } = await supabase.from('sales').insert(payload).select().single()
        if (error) throw error
        // Property status is maintained by the database: it flips to 'sold'
        // only when active sales reach the property's total_units.

        if (data.enable_schedule && numInstallments > 0 && data.frequency && data.start_date) {
          const { error: schedErr } = await supabase.rpc('generate_payment_schedule', {
            p_sale_id: created.id,
            p_num_installments: numInstallments,
            p_frequency: data.frequency,
            p_start_date: data.start_date,
            p_down_payment: calc.downPaymentAmount,
          })
          if (schedErr) console.error('Schedule generation failed:', schedErr.message)
        }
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
        options={properties.map(p => ({ value: p.id, label: p.plot_number ? `${p.estate_name} — ${p.plot_number}` : p.estate_name }))} />

      {selectedPropertyId && unitsSold !== null && (() => {
        const prop = properties.find(p => p.id === selectedPropertyId)
        const total = prop?.total_units
        const left = total != null ? total - unitsSold : null
        return (
          <p className={`text-xs -mt-2 ${left !== null && left <= 0 ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
            {total != null
              ? `${unitsSold} of ${total} unit(s) sold — ${Math.max(left ?? 0, 0)} remaining`
              : `${unitsSold} unit(s) already sold here — total units unknown, sales not capped`}
          </p>
        )
      })()}

      <Input label="Unit Number / Description (optional)" {...register('unit_number')}
        placeholder="e.g. Unit 7, Block B Plot 4" />

      <Input label="List Price (₦)" type="number" step="0.01" {...register('list_price')} error={errors.list_price?.message} required />

      {/* Discount */}
      <div className="grid grid-cols-3 gap-3">
        <Select label="Discount Type" {...register('discount_mode')} options={[
          { value: 'amount', label: '₦ Amount' },
          { value: 'percent', label: '% Percent' },
        ]} />
        <div className="col-span-2">
          <Input
            label={discountMode === 'percent' ? 'Discount (%)' : 'Discount (₦)'}
            type="number" step="0.01" min="0"
            {...register('discount_value')} placeholder="0"
          />
        </div>
      </div>

      {/* Final Price Display */}
      {listPrice > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-center justify-between">
          <span className="text-sm font-medium text-amber-900">Final Sale Price</span>
          <span className="text-lg font-bold text-amber-900">{formatCurrency(calc.finalPrice)}</span>
        </div>
      )}

      <Input label="Purchase Date" type="date" {...register('purchase_date')} error={errors.purchase_date?.message} required />

      {!defaultValues?.id && (
        <div className="border-t border-gray-100 pt-4 space-y-3">
          <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
            <input type="checkbox" {...register('enable_schedule')} className="rounded border-gray-300" />
            Set up installment plan
          </label>

          {enableSchedule && (
            <div className="space-y-3 pl-6">
              {/* Down Payment */}
              <div className="grid grid-cols-3 gap-3">
                <Select label="Down Payment Type" {...register('down_payment_mode')} options={[
                  { value: 'percent', label: '% Percent' },
                  { value: 'amount', label: '₦ Amount' },
                ]} />
                <div className="col-span-2">
                  <Input
                    label={downMode === 'percent' ? 'Down Payment (%)' : 'Down Payment (₦)'}
                    type="number" step="0.01" min="0"
                    {...register('down_payment_value')} placeholder="e.g. 30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Input label="Number of Installments" type="number" min="1" {...register('num_installments')} required />
                <Select label="Frequency" {...register('frequency')} options={[
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'quarterly', label: 'Quarterly' },
                  { value: 'biannual', label: 'Every 6 months' },
                  { value: 'annual', label: 'Annual' },
                ]} />
                <Input label="First Due Date" type="date" {...register('start_date')} required />
              </div>

              {/* Breakdown */}
              {listPrice > 0 && (
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 space-y-2 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <span>List Price</span>
                    <span>{formatCurrency(listPrice)}</span>
                  </div>
                  {calc.discountAmount > 0 && (
                    <div className="flex justify-between text-red-600">
                      <span>Discount{discountMode === 'percent' ? ` (${discountValue}%)` : ''}</span>
                      <span>− {formatCurrency(calc.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-gray-900 border-t border-gray-200 pt-2">
                    <span>Final Price</span>
                    <span>{formatCurrency(calc.finalPrice)}</span>
                  </div>
                  {calc.downPaymentAmount > 0 && (
                    <div className="flex justify-between text-gray-600">
                      <span>Down Payment{downMode === 'percent' ? ` (${downValue}%)` : ''}</span>
                      <span>− {formatCurrency(calc.downPaymentAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-gray-900 border-t border-gray-200 pt-2">
                    <span>Balance ({numInstallments} installments)</span>
                    <span>{formatCurrency(calc.balance)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-amber-700 bg-amber-50 -mx-4 -mb-4 px-4 py-2 mt-2 rounded-b-lg">
                    <span>Per Installment</span>
                    <span>{formatCurrency(calc.perInstallment)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex gap-3 justify-end pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={loading}>{defaultValues?.id ? 'Update Sale' : 'Create Sale'}</Button>
      </div>
    </form>
  )
}
