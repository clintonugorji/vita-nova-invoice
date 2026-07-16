import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'

async function getCallerRole() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  return data?.role ?? null
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const role = await getCallerRole()
  if (role !== 'admin') return NextResponse.json({ error: 'Admin access required' }, { status: 403 })

  const { id } = await params
  const { role: newRole, full_name } = await req.json()

  // Whitelist allowed roles
  if (newRole && !['admin', 'staff'].includes(newRole)) {
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
  }

  const admin = await createAdminClient()
  const updates: Record<string, string> = {}
  if (newRole)    updates.role      = newRole
  if (full_name)  updates.full_name = String(full_name).slice(0, 100)
  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }

  // Never allow the last admin to be demoted — the app would have no
  // one left who can manage users, periods, or reconciliation.
  if (newRole === 'staff') {
    const { count } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin')
      .neq('id', id)
    if ((count ?? 0) === 0) {
      return NextResponse.json({ error: 'Cannot demote the only admin' }, { status: 400 })
    }
  }

  const { error } = await admin.from('profiles').update(updates).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const role = await getCallerRole()
  if (role !== 'admin') return NextResponse.json({ error: 'Admin access required' }, { status: 403 })

  const { id } = await params
  if (id === user?.id) return NextResponse.json({ error: 'Cannot delete your own account' }, { status: 400 })

  const admin = await createAdminClient()
  const { error } = await admin.auth.admin.deleteUser(id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ success: true })
}
