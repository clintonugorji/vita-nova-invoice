'use client'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Payment } from '@/types/database'

const schema = z.object({
  amount: z.string().min(1, 'Amount is required'),
  payment_date: z.string().min(1, 'Date is required'),
  payment_method: z.string().optional(),
  reference_number: z.string().optional(),
})

type FormData = z.infer<typeof schema>

interface PaymentFormProps {
  saleId: string
  onSuccess: (payment: Payment) => void
  onCancel: () => void
}

export function PaymentForm({ saleId, onSuccess, onCancel }: PaymentFormProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      payment_date: new Date().toISOString().split('T')[0],
    },
  })

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      const { data: sale } = await supabase.from('sales').select('client_id').eq('id', saleId).single()
      const { data: payment, error: payErr } = await supabase
        .from('payments')
        .insert({ ...data, amount: parseFloat(data.amount), sale_id: saleId })
        .select()
        .single()
      if (payErr) throw payErr

      // Auto-create receipt
      if (sale?.client_id) {
        await supabase.from('receipts').insert({
          payment_id: payment.id,
          client_id: sale.client_id,
        })
      }

      onSuccess(payment)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
      <Input label="Amount (₦)" type="number" step="0.01" {...register('amount')} error={errors.amount?.message} required />
      <Input label="Payment Date" type="date" {...register('payment_date')} error={errors.payment_date?.message} required />
      <Select label="Payment Method" {...register('payment_method')} options={[
        { value: 'bank_transfer', label: 'Bank Transfer' },
        { value: 'cash', label: 'Cash' },
        { value: 'cheque', label: 'Cheque' },
        { value: 'online', label: 'Online Payment' },
        { value: 'other', label: 'Other' },
      ]} placeholder="Select method..." />
      <Input label="Reference Number" {...register('reference_number')} placeholder="e.g. TRX-001234" />
      <div className="flex gap-3 justify-end pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={loading}>Record Payment</Button>
      </div>
    </form>
  )
}
