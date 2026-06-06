'use client'
import { useEffect, useState, useCallback } from 'react'
import { Plus, Shield, User, Pencil, Trash2, Users, Check, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { PageLoader } from '@/components/ui/Spinner'
import { formatDate } from '@/lib/utils'

interface Profile {
  id: string
  full_name: string
  role: 'admin' | 'staff'
  created_at: string
  email?: string
}

export default function UsersPage() {
  const [users, setUsers]         = useState<Profile[]>([])
  const [loading, setLoading]     = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editUser, setEditUser]   = useState<Profile | null>(null)
  const [creating, setCreating]   = useState(false)
  const [error, setError]         = useState('')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [form, setForm] = useState({ email: '', full_name: '', password: '', role: 'staff' as 'admin' | 'staff' })
  const supabase = createClient()

  const load = useCallback(async () => {
    const [{ data: profiles }, { data: { user } }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.auth.getUser(),
    ])
    setUsers(profiles ?? [])
    setCurrentUserId(user?.id ?? null)
    setLoading(false)
  }, []) // eslint-disable-line

  useEffect(() => { load() }, [load])

  const openCreate = () => {
    setEditUser(null)
    setForm({ email: '', full_name: '', password: '', role: 'staff' })
    setError('')
    setShowModal(true)
  }

  const openEdit = (u: Profile) => {
    setEditUser(u)
    setForm({ email: '', full_name: u.full_name, password: '', role: u.role })
    setError('')
    setShowModal(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    setError('')
    try {
      if (editUser) {
        // Update existing user
        const res = await fetch(`/api/users/${editUser.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ full_name: form.full_name, role: form.role }),
        })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error ?? 'Failed to update')
      } else {
        // Create new user
        const res = await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error ?? 'Failed to create user')
      }
      setShowModal(false)
      load()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async (u: Profile) => {
    if (!confirm(`Delete ${u.full_name}? They will lose access immediately.`)) return
    const res = await fetch(`/api/users/${u.id}`, { method: 'DELETE' })
    const body = await res.json()
    if (!res.ok) { alert(body.error); return }
    load()
  }

  const toggleRole = async (u: Profile) => {
    const newRole = u.role === 'admin' ? 'staff' : 'admin'
    await fetch(`/api/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: newRole }),
    })
    load()
  }

  if (loading) return <PageLoader />

  const admins = users.filter(u => u.role === 'admin')
  const staff  = users.filter(u => u.role === 'staff')

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Team Members</h1>
          <p className="text-sm text-gray-500">{users.length} users · {admins.length} admin{admins.length !== 1 ? 's' : ''} · {staff.length} staff</p>
        </div>
        <Button onClick={openCreate}><Plus size={16} /> Add User</Button>
      </div>

      {users.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 text-center py-16">
          <Users size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500">No team members yet</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Admins */}
          {admins.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-2 px-1">
                <Shield size={14} className="text-gray-900" />
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Administrators</span>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
                {admins.map(u => <UserRow key={u.id} u={u} isSelf={u.id === currentUserId} onEdit={openEdit} onDelete={handleDelete} onToggleRole={toggleRole} />)}
              </div>
            </div>
          )}

          {/* Staff */}
          {staff.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-2 px-1">
                <User size={14} className="text-gray-500" />
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Staff</span>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm divide-y divide-gray-100">
                {staff.map(u => <UserRow key={u.id} u={u} isSelf={u.id === currentUserId} onEdit={openEdit} onDelete={handleDelete} onToggleRole={toggleRole} />)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Role legend */}
      <div className="bg-gray-50 rounded-xl border border-gray-200 p-4 grid sm:grid-cols-2 gap-3 text-sm">
        <div className="flex gap-3">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-900 text-white text-xs font-medium shrink-0"><Shield size={11} /> Admin</span>
          <p className="text-gray-500 text-xs">Full access: manage users, view all data, create invoices and receipts.</p>
        </div>
        <div className="flex gap-3">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 text-xs font-medium shrink-0"><User size={11} /> Staff</span>
          <p className="text-gray-500 text-xs">Standard access: clients, properties, invoices, payments. Cannot manage users.</p>
        </div>
      </div>

      {/* Create / Edit Modal */}
      <Modal open={showModal} onClose={() => setShowModal(false)} title={editUser ? 'Edit Team Member' : 'Add Team Member'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}

          <Input label="Full Name" value={form.full_name}
            onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} required />

          {!editUser && (
            <>
              <Input label="Email Address" type="email" value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required />
              <Input label="Password" type="password" value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                required minLength={8} placeholder="Min. 8 characters" />
            </>
          )}

          {/* Role selector — visual cards */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Role</label>
            <div className="grid grid-cols-2 gap-3">
              {(['staff', 'admin'] as const).map(r => (
                <button key={r} type="button"
                  onClick={() => setForm(f => ({ ...f, role: r }))}
                  className={`relative p-3 rounded-xl border-2 text-left transition-all ${
                    form.role === r
                      ? 'border-gray-900 bg-gray-900 text-white'
                      : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
                  }`}>
                  {form.role === r && (
                    <span className="absolute top-2 right-2"><Check size={14} /></span>
                  )}
                  <div className="flex items-center gap-2 mb-1">
                    {r === 'admin' ? <Shield size={15} /> : <User size={15} />}
                    <span className="font-semibold capitalize">{r}</span>
                  </div>
                  <p className={`text-xs leading-tight ${form.role === r ? 'text-gray-300' : 'text-gray-400'}`}>
                    {r === 'admin'
                      ? 'Full access including user management'
                      : 'Standard access, no user management'}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-3 justify-end pt-1">
            <Button type="button" variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit" loading={creating}>{editUser ? 'Save Changes' : 'Create User'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

function UserRow({ u, isSelf, onEdit, onDelete, onToggleRole }: {
  u: Profile
  isSelf: boolean
  onEdit: (u: Profile) => void
  onDelete: (u: Profile) => void
  onToggleRole: (u: Profile) => void
}) {
  const initials = u.full_name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) ?? '?'
  return (
    <div className="flex items-center px-5 py-4 hover:bg-gray-50 transition-colors gap-4">
      {/* Avatar */}
      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
        u.role === 'admin' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700'
      }`}>
        {initials}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="font-medium text-gray-900">{u.full_name}</p>
          {isSelf && <span className="text-xs bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded font-medium">You</span>}
        </div>
        <p className="text-xs text-gray-400 mt-0.5">Joined {formatDate(u.created_at)}</p>
      </div>

      {/* Role toggle */}
      {!isSelf && (
        <button onClick={() => onToggleRole(u)} title={`Switch to ${u.role === 'admin' ? 'staff' : 'admin'}`}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all hover:opacity-80 ${
            u.role === 'admin' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}>
          {u.role === 'admin' ? <Shield size={11} /> : <User size={11} />}
          {u.role}
        </button>
      )}
      {isSelf && (
        <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
          u.role === 'admin' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700'
        }`}>
          {u.role === 'admin' ? <Shield size={11} /> : <User size={11} />}
          {u.role}
        </span>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1">
        <button onClick={() => onEdit(u)} className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded" title="Edit">
          <Pencil size={14} />
        </button>
        {!isSelf && (
          <button onClick={() => onDelete(u)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded" title="Delete">
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </div>
  )
}
