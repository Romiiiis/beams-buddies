'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Select } from '@/components/Select'
import { Status, type StatusTone } from '@/components/Status'
import { money } from '@/lib/format'
import { isOverdue, owing } from '@/lib/report-data'
import { BTN, BTN_SM, LINE, RED, TEAL, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'

type Inv = { id: string; invoice_number: string; status: string; subtotal: number; total: number; amount_paid: number; due_date: string | null; created_at: string }

const COLUMNS = 'id, invoice_number, status, subtotal, total, amount_paid, due_date, created_at'
const STATUS_WORD: Record<string, string> = { draft: 'Draft', sent: 'Sent', paid: 'Paid', overdue: 'Overdue', cancelled: 'Cancelled' }
const STATUS_TONE: Record<string, StatusTone> = { draft: 'muted', sent: 'neutral', paid: 'success', overdue: 'danger', cancelled: 'muted' }

const tile: React.CSSProperties = { background: '#FCFCFD', border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px', minWidth: 0 }
const tileLabel: React.CSSProperties = { fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TEXT3, marginBottom: 5 }

/**
 * Every invoice raised for this job in one place: what was billed, what has been paid, and a way to raise the next one.
 * Starting an invoice here opens the normal invoice form with this customer and job already chosen.
 */
export function JobInvoices({ job, isMobile, onChanged }: { job: any; isMobile: boolean; onChanged: () => void }) {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [invoices, setInvoices] = useState<Inv[]>([])
  const [spare, setSpare] = useState<Inv[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      supabase.from('invoices').select(COLUMNS).eq('job_id', job.id).order('created_at', { ascending: false }),
      job.customer_id
        ? supabase.from('invoices').select(COLUMNS).eq('customer_id', job.customer_id).is('job_id', null).neq('status', 'cancelled').order('created_at', { ascending: false })
        : Promise.resolve({ data: [] as Inv[], error: null }),
    ]).then(([inv, sp]) => {
      if (cancelled) return
      if (inv.error) setError('The invoices could not be loaded.')
      setInvoices((inv.data as unknown as Inv[]) || [])
      setSpare((sp.data as unknown as Inv[]) || [])
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [job.id, job.customer_id])

  async function link(id: string) {
    const inv = spare.find(i => i.id === id)
    if (!inv) return
    setBusy(true)
    setError('')
    const { error: err } = await supabase.from('invoices').update({ job_id: job.id }).eq('id', id)
    setBusy(false)
    if (err) return setError('Could not add that invoice to the job.')
    setSpare(prev => prev.filter(i => i.id !== id))
    setInvoices(prev => [inv, ...prev])
    onChanged()
  }

  async function unlink(inv: Inv) {
    setBusy(true)
    setError('')
    const { error: err } = await supabase.from('invoices').update({ job_id: null }).eq('id', inv.id)
    setBusy(false)
    if (err) return setError('Could not take that invoice off the job.')
    setInvoices(prev => prev.filter(i => i.id !== inv.id))
    setSpare(prev => [inv, ...prev])
    onChanged()
  }

  const live = invoices.filter(i => i.status !== 'cancelled' && i.status !== 'draft')
  const invoiced = live.reduce((s, i) => s + Number(i.total || 0), 0)
  const paid = live.reduce((s, i) => s + Number(i.amount_paid || 0), 0)
  const stillOwing = Math.max(0, invoiced - paid)
  const now = new Date()

  return (
    <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden', padding: 16, flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{ width: 4, height: 34, borderRadius: 999, background: TEAL, flexShrink: 0 }} />
        <div style={{ fontSize: 14, fontWeight: 900, color: TEXT, flex: 1 }}>Invoices</div>
        <button
          type="button"
          onClick={() => router.push(`/dashboard/invoices?new=1&customer_id=${job.customer_id}&job_id=${job.id}`)}
          style={{ ...BTN.secondary, ...BTN_SM }}
        >
          Create invoice
        </button>
      </div>

      {loading ? (
        <div style={{ fontSize: 13, color: TEXT3 }}>Loading...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {live.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              {[
                ['Invoiced', money(invoiced), TEXT],
                ['Paid', money(paid), TEXT],
                ['Owing', money(stillOwing), stillOwing > 0 ? RED : TEXT],
              ].map(([label, value, colour]) => (
                <div key={label} style={tile}>
                  <div style={tileLabel}>{label}</div>
                  <div style={{ fontSize: isMobile ? 15 : 16, fontWeight: 900, letterSpacing: '-0.03em', color: colour }}>{value}</div>
                </div>
              ))}
            </div>
          )}

          {invoices.length === 0 ? (
            <div style={{ fontSize: 13, color: TEXT3 }}>No invoices for this job yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {invoices.map(inv => {
                const late = isOverdue({ ...inv, id: inv.id } as any, now) && owing(inv as any) > 0
                const status = late ? 'overdue' : inv.status
                return (
                  <div key={inv.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#FCFCFD', border: `1px solid ${LINE}`, borderRadius: 10, padding: '9px 12px' }}>
                    <button
                      type="button"
                      onClick={() => router.push(`/dashboard/invoices?open=${inv.id}`)}
                      style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}
                    >
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: TEXT, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{inv.invoice_number}</span>
                        <span style={{ display: 'block', marginTop: 3 }}>
                          <Status label={STATUS_WORD[status] || status} tone={STATUS_TONE[status] || 'muted'} size={12} />
                        </span>
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 800, color: TEXT, flexShrink: 0 }}>{money(inv.total)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => unlink(inv)}
                      disabled={busy}
                      style={{ background: 'none', border: 'none', padding: 0, color: TEXT3, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}
                    >
                      Take off
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {spare.length > 0 && (
            <Select value="" onChange={e => e.target.value && link(e.target.value)} disabled={busy} style={{ height: 36, width: '100%', color: TEXT2 }} aria-label="Add an invoice to this job">
              <option value="">Add an existing invoice to this job...</option>
              {spare.map(i => (
                <option key={i.id} value={i.id}>
                  {i.invoice_number} · {money(i.total)} · {STATUS_WORD[i.status] || i.status}
                </option>
              ))}
            </Select>
          )}

          {error && <div style={{ fontSize: 12, color: RED }}>{error}</div>}
        </div>
      )}
    </div>
  )
}
