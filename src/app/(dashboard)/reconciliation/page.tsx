'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Landmark, Upload, CheckCircle, Link2, EyeOff, Undo2, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser'
import { BankStatementLine, Payment } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { PageLoader } from '@/components/ui/Spinner'
import { formatCurrency, formatDate } from '@/lib/utils'

const SUGGESTION_WINDOW_DAYS = 7

// Minimal CSV parser with quoted-field support
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += c
    } else if (c === '"') {
      inQuotes = true
    } else if (c === ',') {
      row.push(field); field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(f => f.trim() !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some(f => f.trim() !== '')) rows.push(row)
  return rows
}

// Accepts YYYY-MM-DD or DD/MM/YYYY (Nigerian bank exports) or DD-MM-YYYY
function parseStatementDate(raw: string): string | null {
  const s = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
  if (m) {
    const [, d, mo, y] = m
    const day = Number(d), month = Number(mo)
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }
  const t = new Date(s)
  return isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10)
}

// Strips ₦/NGN/commas; (1,000) means negative
function parseAmount(raw: string): number | null {
  let s = raw.trim().replace(/[₦,\s]/g, '').replace(/NGN/i, '')
  if (!s) return null
  let negative = false
  if (s.startsWith('(') && s.endsWith(')')) { negative = true; s = s.slice(1, -1) }
  const n = Number(s)
  if (isNaN(n)) return null
  return negative ? -n : n
}

function guessColumn(headers: string[], candidates: string[]): number {
  const lower = headers.map(h => h.toLowerCase())
  for (const c of candidates) {
    const idx = lower.findIndex(h => h.includes(c))
    if (idx !== -1) return idx
  }
  return -1
}

interface ImportRow {
  statement_date: string
  amount: number
  description: string | null
  reference: string | null
}

export default function ReconciliationPage() {
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [lines, setLines] = useState<BankStatementLine[]>([])
  const [candidates, setCandidates] = useState<Payment[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  // CSV import state
  const [csvRows, setCsvRows] = useState<string[][]>([])
  const [bankName, setBankName] = useState('')
  const [colDate, setColDate] = useState(-1)
  const [colAmount, setColAmount] = useState(-1)
  const [colDesc, setColDesc] = useState(-1)
  const [colRef, setColRef] = useState(-1)
  const fileRef = useRef<HTMLInputElement>(null)

  const supabase = createClient()

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      setIsAdmin(prof?.role === 'admin')
    }
    const { data: lineData } = await supabase
      .from('bank_statement_lines')
      .select('*, payment:payments(id, amount, payment_date, reference_number, sale:sales(client:clients(client_name)))')
      .order('statement_date', { ascending: false })
      .limit(500)
    const loaded = (lineData ?? []) as BankStatementLine[]
    setLines(loaded)

    // Candidate payments for suggestions: same amounts as unmatched lines, not yet reconciled
    const amounts = [...new Set(loaded.filter(l => l.status === 'unmatched').map(l => l.amount))]
    if (amounts.length) {
      const { data: pays } = await supabase
        .from('payments')
        .select('id, amount, payment_date, reference_number, sale_id, sale:sales(client:clients(client_name), property:properties(estate_name, plot_number))')
        .in('amount', amounts)
        .gt('amount', 0)
        .order('payment_date', { ascending: false })
        .limit(1000)
      const matchedIds = new Set(loaded.filter(l => l.matched_payment_id).map(l => l.matched_payment_id))
      setCandidates(((pays ?? []) as unknown as Payment[]).filter(p => !matchedIds.has(p.id)))
    } else {
      setCandidates([])
    }
    setLoading(false)
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  const unmatched = lines.filter(l => l.status === 'unmatched')
  const matched = lines.filter(l => l.status === 'matched')
  const ignored = lines.filter(l => l.status === 'ignored')
  const unmatchedTotal = unmatched.reduce((sum, l) => sum + Number(l.amount), 0)

  const suggestionsFor = (line: BankStatementLine): Payment[] => {
    const lineDate = new Date(line.statement_date).getTime()
    return candidates
      .filter(p => Number(p.amount) === Number(line.amount))
      .filter(p => Math.abs(new Date(p.payment_date).getTime() - lineDate) <= SUGGESTION_WINDOW_DAYS * 86400000)
      .slice(0, 3)
  }

  const importRows: ImportRow[] = useMemo(() => {
    if (csvRows.length < 2 || colDate < 0 || colAmount < 0) return []
    const out: ImportRow[] = []
    for (const r of csvRows.slice(1)) {
      const date = parseStatementDate(r[colDate] ?? '')
      const amount = parseAmount(r[colAmount] ?? '')
      if (!date || amount === null || amount <= 0) continue   // skip debits/invalid rows
      out.push({
        statement_date: date,
        amount,
        description: colDesc >= 0 ? (r[colDesc]?.trim() || null) : null,
        reference: colRef >= 0 ? (r[colRef]?.trim() || null) : null,
      })
    }
    return out
  }, [csvRows, colDate, colAmount, colDesc, colRef])

  const onFile = async (file: File) => {
    const text = await file.text()
    const rows = parseCsv(text)
    if (rows.length < 2) { setMsg('error:Could not read any rows from that file.'); return }
    setCsvRows(rows)
    const headers = rows[0]
    setColDate(guessColumn(headers, ['date', 'value date', 'tran date']))
    setColAmount(guessColumn(headers, ['credit', 'amount', 'deposit', 'paid in']))
    setColDesc(guessColumn(headers, ['narration', 'description', 'details', 'remarks']))
    setColRef(guessColumn(headers, ['reference', 'ref', 'transaction id']))
    setMsg('')
  }

  const runImport = async () => {
    if (!importRows.length) { setMsg('error:No importable credit rows found — check the column mapping.'); return }
    setBusy(true); setMsg('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const payload = importRows.map(r => ({ ...r, bank_name: bankName.trim() || null, imported_by: user?.id ?? null }))
      const { error } = await supabase
        .from('bank_statement_lines')
        .upsert(payload, { onConflict: 'import_hash', ignoreDuplicates: true })
      if (error) throw error
      const skipped = csvRows.length - 1 - importRows.length
      setMsg(`success:Imported ${importRows.length} credit line(s)${skipped > 0 ? ` (${skipped} debit/invalid rows skipped)` : ''}. Duplicates from earlier imports are ignored automatically.`)
      setCsvRows([])
      if (fileRef.current) fileRef.current.value = ''
      load()
    } catch (err: unknown) {
      setMsg(`error:${err instanceof Error ? err.message : 'Import failed'}`)
    } finally { setBusy(false) }
  }

  const callRpc = async (fn: string, args: Record<string, unknown>, okMsg: string) => {
    setBusy(true); setMsg('')
    try {
      const { error } = await supabase.rpc(fn, args)
      if (error) throw error
      setMsg(`success:${okMsg}`)
      load()
    } catch (err: unknown) {
      setMsg(`error:${err instanceof Error ? err.message : 'Action failed'}`)
    } finally { setBusy(false) }
  }

  const matchLine = (line: BankStatementLine, payment: Payment) =>
    callRpc('match_bank_line', { p_line_id: line.id, p_payment_id: payment.id },
      `Matched ${formatCurrency(line.amount)} to ${(payment.sale as any)?.client?.client_name ?? 'payment'}.`)

  const unmatchLine = (line: BankStatementLine) => {
    if (!confirm('Unmatch this bank line? The payment will show as uncleared again.')) return
    callRpc('unmatch_bank_line', { p_line_id: line.id }, 'Bank line unmatched.')
  }

  const ignoreLine = (line: BankStatementLine) => {
    const reason = prompt('Why should this bank line be ignored? (e.g. "not a client payment — interest credit")')
    if (!reason?.trim()) return
    callRpc('ignore_bank_line', { p_line_id: line.id, p_reason: reason.trim() }, 'Bank line ignored.')
  }

  const deleteLine = async (line: BankStatementLine) => {
    if (!confirm('Delete this imported line? Only do this for bad imports.')) return
    setBusy(true); setMsg('')
    const { error } = await supabase.from('bank_statement_lines').delete().eq('id', line.id)
    if (error) setMsg(`error:${error.message}`)
    else { setMsg('success:Line deleted.'); load() }
    setBusy(false)
  }

  if (loading) return <PageLoader />

  if (!isAdmin) {
    return (
      <div className="text-center py-20">
        <Landmark size={40} className="mx-auto text-gray-300 mb-3" />
        <p className="text-gray-500">Bank reconciliation is available to admins only.</p>
      </div>
    )
  }

  const lineClientName = (l: BankStatementLine) =>
    ((l.payment as any)?.sale?.client?.client_name as string | undefined) ?? null

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Bank Reconciliation</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Import your bank statement and match each credit to a recorded payment, so the books always reflect money that actually landed.
        </p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-xs text-gray-500">Unmatched bank credits</p>
          <p className="text-xl font-bold text-amber-700">{unmatched.length}</p>
          <p className="text-xs text-gray-400">{formatCurrency(unmatchedTotal)} awaiting reconciliation</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-xs text-gray-500">Matched</p>
          <p className="text-xl font-bold text-green-700">{matched.length}</p>
          <p className="text-xs text-gray-400">cleared payments</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-xs text-gray-500">Ignored</p>
          <p className="text-xl font-bold text-gray-600">{ignored.length}</p>
          <p className="text-xs text-gray-400">non-client credits (interest, transfers)</p>
        </div>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 text-sm p-3 rounded-lg ${msg.startsWith('success') ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.startsWith('success') && <CheckCircle size={14} className="shrink-0" />}
          <span>{msg.replace(/^(success|error):/, '')}</span>
        </div>
      )}

      {/* Import */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Upload size={16} className="text-gray-500" />
          <h2 className="font-semibold text-gray-900">Import bank statement (CSV)</h2>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            ref={fileRef} type="file" accept=".csv,text/csv"
            onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f) }}
            className="text-sm text-gray-600 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-amber-50 file:text-amber-700 file:text-sm file:font-medium hover:file:bg-amber-100"
          />
          <input
            value={bankName} onChange={e => setBankName(e.target.value)} placeholder="Bank name (e.g. Zenith)"
            className="px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-ink focus:ring-[3px] focus:ring-ink/10"
          />
        </div>

        {csvRows.length > 1 && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {([
                ['Date', colDate, setColDate],
                ['Amount (credit)', colAmount, setColAmount],
                ['Description', colDesc, setColDesc],
                ['Reference', colRef, setColRef],
              ] as [string, number, (n: number) => void][]).map(([label, value, setter]) => (
                <div key={label}>
                  <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
                  <select
                    value={value} onChange={e => setter(Number(e.target.value))}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg"
                  >
                    <option value={-1}>— none —</option>
                    {csvRows[0].map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              {importRows.length} importable credit row(s) detected out of {csvRows.length - 1}. Debit and invalid rows are skipped.
            </p>
            {importRows.slice(0, 5).map((r, i) => (
              <div key={i} className="text-xs text-gray-600 font-mono">
                {r.statement_date} · {formatCurrency(r.amount)} · {r.description ?? '—'} · {r.reference ?? '—'}
              </div>
            ))}
            <div className="flex justify-end">
              <Button loading={busy} onClick={runImport}>Import {importRows.length} line(s)</Button>
            </div>
          </div>
        )}
      </div>

      {/* Unmatched lines with suggestions */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Unmatched bank credits</h2>
        </div>
        {unmatched.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-10">Nothing awaiting reconciliation. 🎉</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {unmatched.map(line => {
              const suggestions = suggestionsFor(line)
              return (
                <div key={line.id} className="px-5 py-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-gray-900">{formatCurrency(line.amount)}</p>
                      <p className="text-xs text-gray-500">
                        {formatDate(line.statement_date)}{line.bank_name ? ` · ${line.bank_name}` : ''}
                        {line.reference ? ` · ${line.reference}` : ''}
                      </p>
                      {line.description && <p className="text-xs text-gray-400 mt-0.5">{line.description}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => ignoreLine(line)} disabled={busy}
                        className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 font-medium px-2 py-1"
                        title="Not a client payment (interest, internal transfer)">
                        <EyeOff size={12} /> Ignore
                      </button>
                      <button onClick={() => deleteLine(line)} disabled={busy}
                        className="flex items-center gap-1 text-xs text-gray-400 hover:text-red-600 font-medium px-2 py-1"
                        title="Delete a badly imported line">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  {suggestions.length > 0 ? (
                    <div className="space-y-1.5">
                      {suggestions.map(p => (
                        <div key={p.id} className="flex items-center justify-between gap-3 bg-amber-50/60 border border-amber-100 rounded-lg px-3 py-2">
                          <p className="text-xs text-gray-700">
                            <span className="font-medium">{(p.sale as any)?.client?.client_name ?? 'Unknown client'}</span>
                            {' · '}{formatCurrency(p.amount)} on {formatDate(p.payment_date)}
                            {p.reference_number ? ` · ${p.reference_number}` : ''}
                          </p>
                          <button onClick={() => matchLine(line, p)} disabled={busy}
                            className="flex items-center gap-1 text-xs text-amber-700 hover:text-amber-900 font-semibold shrink-0">
                            <Link2 size={12} /> Match
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400">
                      No recorded payment matches this amount within {SUGGESTION_WINDOW_DAYS} days — record the payment first, or ignore this line.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Matched + ignored history */}
      {(matched.length > 0 || ignored.length > 0) && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="font-semibold text-gray-900">Reconciled & ignored</h2>
          </div>
          <div className="divide-y divide-gray-100">
            {[...matched, ...ignored].map(line => (
              <div key={line.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div>
                  <p className="text-sm text-gray-900">
                    <span className="font-semibold">{formatCurrency(line.amount)}</span>
                    <span className="text-gray-500"> · {formatDate(line.statement_date)}</span>
                    {line.status === 'matched' && lineClientName(line) && (
                      <span className="text-green-700"> → {lineClientName(line)}</span>
                    )}
                  </p>
                  <p className="text-xs text-gray-400">
                    {line.status === 'matched' ? 'Cleared' : `Ignored: ${line.ignore_reason}`}
                  </p>
                </div>
                {line.status === 'matched' && (
                  <button onClick={() => unmatchLine(line)} disabled={busy}
                    className="flex items-center gap-1 text-xs text-gray-500 hover:text-amber-700 font-medium shrink-0">
                    <Undo2 size={12} /> Unmatch
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
