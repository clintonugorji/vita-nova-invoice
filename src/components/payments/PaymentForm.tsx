'use client'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Payment } from '@/types/database'
import { formatCurrency, formatDate } from '@/lib/utils'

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
  const [outstanding, setOutstanding] = useState<number | null>(null)
  const [nextInstallment, setNextInstallment] = useState<{ amount: number; due_date: string; installment_number: number } | null>(null)
  const supabase = createClient()

  const { register, handleSubmit, setValue, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      payment_date: new Date().toISOString().split('T')[0],
    },
  })

  useEffect(() => {
    const loadContext = async () => {
      const [{ data: sale }, { data: payments }, { data: schedules }] = await Promise.all([
        supabase.from('sales').select('sale_price').eq('id', saleId).single(),
        supabase.from('payments').select('amount').eq('sale_id', saleId),
        supabase.from('payment_schedules').select('amount, paid_amount, due_date, installment_number, status').eq('sale_id', saleId).neq('status', 'paid').order('installment_number').limit(1),
      ])
      if (sale) {
        const paid = (payments ?? []).reduce((s, p) => s + Number(p.amount), 0)
        setOutstanding(Number(sale.sale_price) - paid)
      }
      if (schedules && schedules.length > 0) {
        const s = schedules[0]
        setNextInstallment({
          amount: Number(s.amount) - Number(s.paid_amount),
          due_date: s.due_date,
          installment_number: s.installment_number,
        })
      }
    }
    loadContext()
  }, [saleId]) // eslint-disable-line

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      const amt = parseFloat(data.amount)
      if (outstanding !== null && amt > outstanding) {
        if (!confirm(`This payment (${formatCurrency(amt)}) exceeds the outstanding balance (${formatCurrency(outstanding)}). Continue anyway?`)) {
          setLoading(false)
          return
        }
      }
      const { data: sale } = await supabase.from('sales').select('client_id').eq('id', saleId).single()
      const { data: payment, error: payErr } = await supabase
        .from('payments')
        .insert({ ...data, amount: amt, sale_id: saleId })
        .select()
        .single()
      if (payErr) throw payErr

      if (sale?.client_id) {
        const { error: receiptErr } = await supabase.from('receipts').insert({
          payment_id: payment.id,
          client_id: sale.client_id,
        })
        if (receiptErr) {
          // Payment saved but receipt failed — surface it instead of failing silently
          setError(`Payment saved, but receipt could not be generated: ${receiptErr.message}`)
          setLoading(false)
          onSuccess(payment)
          return
        }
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

      {/* Outstanding + Next Installment Context */}
      {outstanding !== null && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-900">Outstanding Balance</span>
            <span className="text-lg font-bold text-amber-900">{formatCurrency(outstanding)}</span>
          </div>
          {nextInstallment && (
            <div className="flex items-center justify-between text-xs text-amber-800 pt-2 border-t border-amber-200">
              <span>Next: Installment {nextInstallment.installment_number} · Due {formatDate(nextInstallment.due_date)}</span>
              <button
                type="button"
                onClick={() => setValue('amount', nextInstallment.amount.toString())}
                className="font-semibold underline hover:no-underline"
              >
                Pay {formatCurrency(nextInstallment.amount)}
              </button>
            </div>
          )}
        </div>
      )}

      <div>
        <Input
          label="Amount (₦)"
          type="number"
          step="0.01"
          {...register('amount')}
          error={errors.amount?.message}
          required
          placeholder="Enter any amount"
        />
        <p className="text-xs text-gray-500 mt-1">
          Pay any amount — overpayments roll to the next installment. Underpayments leave the current installment partial.
        </p>
      </div>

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
