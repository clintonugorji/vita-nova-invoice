'use client'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { TextArea } from '@/components/ui/TextArea'
import { Client } from '@/types/database'
import { Upload, RefreshCw, Trash2 } from 'lucide-react'
import { getPassportUrl } from '@/lib/storage'

const schema = z.object({
  client_name: z.string().min(2, 'Name is required'),
  company_name: z.string().optional(),
  // Optional so incomplete/imported records stay editable — but if a value
  // is entered, it must be a real email (needed for sending invoices).
  email: z.string().email('Enter a valid email, or leave blank').optional().or(z.literal('')),
  phone: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
})

type FormData = z.infer<typeof schema>

interface ClientFormProps {
  defaultValues?: Partial<Client>
  onSuccess: (client: Client) => void
  onCancel: () => void
}

export function ClientForm({ defaultValues, onSuccess, onCancel }: ClientFormProps) {
  const [loading, setLoading] = useState(false)
  const [passportFile, setPassportFile] = useState<File | null>(null)
  const [passportPreview, setPassportPreview] = useState<string>('')
  const [passportRemoved, setPassportRemoved] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  // Resolve existing passport (might be a storage path or legacy public URL) to a viewable URL
  useEffect(() => {
    let cancelled = false
    if (defaultValues?.passport_url) {
      getPassportUrl(defaultValues.passport_url).then(url => {
        if (!cancelled && url) setPassportPreview(url)
      })
    }
    return () => { cancelled = true }
  }, [defaultValues?.passport_url])

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      client_name: defaultValues?.client_name ?? '',
      company_name: defaultValues?.company_name ?? '',
      email: defaultValues?.email ?? '',
      phone: defaultValues?.phone ?? '',
      address: defaultValues?.address ?? '',
      notes: defaultValues?.notes ?? '',
    },
  })

  const handlePassportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // File validation: 5MB max, images only
    if (!file.type.startsWith('image/')) {
      setError('Passport must be an image file (JPG, PNG)')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Passport image must be under 5MB')
      return
    }
    setError('')
    setPassportFile(file)
    setPassportPreview(URL.createObjectURL(file))
    setPassportRemoved(false)
  }

  const handleRemovePassport = () => {
    setPassportFile(null)
    setPassportPreview('')
    setPassportRemoved(true)
  }

  const onSubmit = async (data: FormData) => {
    setLoading(true)
    setError('')
    try {
      // Store the storage *path* not the URL — generate signed URL at view time
      let passport_url: string | null = defaultValues?.passport_url ?? null

      if (passportFile) {
        const ext = passportFile.name.split('.').pop()?.toLowerCase()
        const path = `clients/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
        const { error: uploadErr } = await supabase.storage.from('passports').upload(path, passportFile, { upsert: false })
        if (uploadErr) throw uploadErr
        // Store the storage path; we generate signed URLs only on display
        passport_url = path
      } else if (passportRemoved) {
        passport_url = null
      }

      const payload = { ...data, email: data.email?.trim().toLowerCase() || null, passport_url }

      let result
      if (defaultValues?.id) {
        const { data: updated, error } = await supabase
          .from('clients').update(payload).eq('id', defaultValues.id).select().single()
        if (error) throw error
        result = updated
      } else {
        const { data: created, error } = await supabase
          .from('clients').insert(payload).select().single()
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
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      {/* Passport Photo */}
      <div className="flex items-center gap-4">
        <div className="w-20 h-20 rounded-full bg-gray-100 border-2 border-dashed border-gray-300 overflow-hidden flex items-center justify-center shrink-0">
          {passportPreview
            ? <img src={passportPreview} alt="Passport" className="w-full h-full object-cover" />
            : <Upload size={24} className="text-gray-400" />}
        </div>
        <div>
          <p className="text-sm font-medium text-gray-700 mb-1">Passport Photo</p>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">
              {passportPreview ? <RefreshCw size={13} /> : <Upload size={13} />}
              {passportPreview ? 'Change Photo' : 'Upload Photo'}
              <input type="file" accept="image/*" onChange={handlePassportChange} className="hidden" />
            </label>
            {passportPreview && (
              <button type="button" onClick={handleRemovePassport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 text-red-600 hover:bg-red-50">
                <Trash2 size={13} />
                Remove
              </button>
            )}
          </div>
          <p className="text-xs text-gray-400 mt-1">JPG or PNG, max 5MB</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="Client Name" {...register('client_name')} error={errors.client_name?.message} required />
        <Input label="Company Name" {...register('company_name')} error={errors.company_name?.message} />
        <Input label="Email Address (needed to send invoices)" type="email" {...register('email')} error={errors.email?.message} />
        <Input label="Phone Number" {...register('phone')} error={errors.phone?.message} />
      </div>

      <TextArea label="Residential Address" {...register('address')} error={errors.address?.message} />
      <TextArea label="Notes" {...register('notes')} error={errors.notes?.message} rows={2} />

      <div className="flex gap-3 justify-end pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={loading}>
          {defaultValues?.id ? 'Update Client' : 'Create Client'}
        </Button>
      </div>
    </form>
  )
}
