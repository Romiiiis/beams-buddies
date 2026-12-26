'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { money } from '@/lib/format'
import { BTN, BTN_SM, LINE, RED, TEAL, TEAL_DARK, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'
import { type Expense, categoryLabel, exGst } from '@/lib/expenses'
import { BILLED_STATUSES, type TimeLike, jobCosting } from '@/lib/job-costing'
import { JobCostModal } from './JobCostModal'

type Inv = { id: string; invoice_number: string; status: string; subtotal: number; total: number }
type VisitRow = { id: string; start_at: string; end_at: string; status: string; staff_id: string | null }

const COLUMNS = 'id, business_id, spent_on, description, supplier, category, amount, gst, job_id, created_at'
const INV_COLUMNS = 'id, invoice_number, status, subtotal, total'

const tile: React.CSSProperties = { background: '#FCFCFD', border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px', minWidth: 0 }
const tileLabel: React.CSSProperties = { fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TEXT3, marginBottom: 5 }
const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 13 }
const dayText = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
}

/**
 * "Did this job make money?" Billed invoices (without GST), less what was spent on it and the time of the
 * technicians who worked on it. Sits in the job panel; nothing about invoices themselves changes.
 */
export function JobCosts({ job, isMobile, refresh = 0 }: { job: any; isMobile: boolean; refresh?: number }) {
  const [loading, setLoading] = useState(true)
  const [invoices, setInvoices] = useState<Inv[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [visits, setVisits] = useState<VisitRow[]>([])
  const [rates, setRates] = useState<Map<string, number>>(new Map())
  const [time, setTime] = useState<TimeLike[]>([])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      supabase.from('invoices').select(INV_COLUMNS).eq('job_id', job.id).order('created_at'),
      supabase.from('expenses').select(COLUMNS).eq('job_id', job.id).order('spent_on', { ascending: false }),
      supabase.from('job_visits').select('id, start_at, end_at, status, staff_id').eq('job_id', job.id),
      supabase.from('staff_pay').select('staff_id, hourly_cost').eq('business_id', job.business_id),
    ]).then(async ([inv, ex, vi, st]) => {
      const ids = ((vi.data as unknown as VisitRow[]) || []).map(v => v.id)
      const clocked = ids.length ? await supabase.from('time_entries').select('visit_id, staff_id, started_at, ended_at').in('visit_id', ids) : null
      if (cancelled) return
      setTime((clocked?.data as TimeLike[]) || [])
      if (inv.error || ex.error) setError('Some figures could not be loaded.')
      setInvoices((inv.data as unknown as Inv[]) || [])
      setExpenses((ex.data as unknown as Expense[]) || [])
      setVisits((vi.data as unknown as VisitRow[]) || [])
      setRates(new Map(((st.data as { staff_id: string; hourly_cost: number | null }[]) || []).filter(s => Number(s.hourly_cost) > 0).map(s => [s.staff_id, Number(s.hourly_cost)])))
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [job.id, job.business_id, refresh])

  const result = useMemo(() => jobCosting({ invoices, expenses, visits, time, hourlyCost: rates }), [invoices, expenses, visits, time, rates])

  function saved(e: Expense) {
    setExpenses(prev => {
      const rest = prev.filter(x => x.id !== e.id)
      return e.job_id === job.id ? [e, ...rest].sort((a, b) => (a.spent_on < b.spent_on ? 1 : -1)) : rest
    })
    setAdding(false)
    setEditing(null)
  }

  const profitColour = result.profit < 0 ? RED : TEAL_DARK
  // The whole price of the job: every invoice for it that has not been cancelled, drafts included, without GST
  const price = invoices.filter(i => i.status !== 'cancelled').reduce((sum, i) => sum + Number(i.subtotal || 0), 0)
  const notCounted = invoices.filter(i => !BILLED_STATUSES.includes(i.status) && i.status !== 'cancelled').length
  const empty = invoices.length === 0 && expenses.length === 0 && result.hours === 0

  return (
    <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden', padding: 16, flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{ width: 4, height: 34, borderRadius: 999, background: TEAL, flexShrink: 0 }} />
        <div style={{ fontSize: 14, fontWeight: 900, color: TEXT, flex: 1 }}>Job profit</div>
        <button type="button" onClick={() => setAdding(true)} style={{ ...BTN.secondary, ...BTN_SM }}>Add a cost</button>
      </div>

      {loading ? (
        <div style={{ fontSize: 13, color: TEXT3 }}>Loading...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <div style={tile}>
              <div style={tileLabel}>Job price</div>
              <div style={{ fontSize: isMobile ? 15 : 17, fontWeight: 900, letterSpacing: '-0.03em', color: price > 0 ? TEXT : TEXT3 }}>{money(price)}</div>
            </div>
            <div style={tile}>
              <div style={tileLabel}>Profit</div>
              <div style={{ fontSize: isMobile ? 15 : 17, fontWeight: 900, letterSpacing: '-0.03em', color: empty ? TEXT3 : profitColour }}>{money(result.profit)}</div>
            </div>
            <div style={tile}>
              <div style={tileLabel}>Margin</div>
              <div style={{ fontSize: isMobile ? 15 : 17, fontWeight: 900, letterSpacing: '-0.03em', color: result.margin === null ? TEXT3 : profitColour }}>{result.margin === null ? '-' : `${result.margin}%`}</div>
            </div>
          </div>

          {empty && <div style={{ fontSize: 12, color: TEXT3, lineHeight: 1.5 }}>Nothing billed or spent on this job yet. Add a cost and an invoice to see if it made money.</div>}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={rowStyle}>
              <span style={{ fontWeight: 800, color: TEXT }}>Job price, without GST</span>
              <span style={{ fontWeight: 800, color: TEXT }}>{money(price)}</span>
            </div>
            <div style={{ ...rowStyle, color: TEXT2, paddingLeft: 10 }}>
              <span>Billed so far</span>
              <span>{money(result.income)}</span>
            </div>
            {notCounted > 0 && (
              <div style={{ fontSize: 12, color: TEXT3, lineHeight: 1.5, paddingLeft: 10 }}>
                {notCounted} invoice{notCounted === 1 ? '' : 's'} not counted until sent
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={rowStyle}>
              <span style={{ fontWeight: 800, color: TEXT }}>Costs, without GST</span>
              <span style={{ fontWeight: 800, color: TEXT }}>{money(result.cost)}</span>
            </div>
            <div style={{ ...rowStyle, color: TEXT2, paddingLeft: 10 }}>
              <span>Materials and other</span>
              <span>{money(result.expenses)}</span>
            </div>
            <div style={{ ...rowStyle, color: TEXT2, paddingLeft: 10 }}>
              <span>Labour{result.hours > 0 ? ` · ${result.hours} h clocked or booked` : ''}</span>
              <span>{money(result.labour)}</span>
            </div>
            {result.unvaluedHours > 0 && (
              <div style={{ fontSize: 12, fontWeight: 700, color: '#0B1220', lineHeight: 1.5, paddingLeft: 10 }}>
                {result.unvaluedHours} h were not counted because no cost per hour is set for the technician. Add it under Team on the Calendar page.
              </div>
            )}
          </div>

          {expenses.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ ...tileLabel, marginBottom: 4 }}>Spent on this job</div>
              {expenses.map(e => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setEditing(e)}
                  style={{ ...rowStyle, width: '100%', textAlign: 'left', background: '#FCFCFD', border: `1px solid ${LINE}`, borderRadius: 10, padding: '9px 12px', cursor: 'pointer', fontFamily: 'inherit', color: TEXT2 }}
                >
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 700, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.description}</span>
                    <span style={{ display: 'block', fontSize: 12, color: TEXT3, marginTop: 1 }}>
                      {dayText(e.spent_on)} · {categoryLabel(e.category)}
                    </span>
                  </span>
                  <span style={{ fontWeight: 800, color: TEXT, flexShrink: 0 }}>{money(exGst(e))}</span>
                </button>
              ))}
              <div style={{ fontSize: 11, color: TEXT3, lineHeight: 1.5 }}>Shown without GST. Tap one to change it.</div>
            </div>
          )}

          {error && <div style={{ fontSize: 12, color: RED }}>{error}</div>}
        </div>
      )}

      {(adding || editing) && (
        <JobCostModal
          key={editing?.id || 'new'}
          businessId={job.business_id}
          jobId={job.id}
          cost={editing}
          layer={400}
          onClose={() => {
            setAdding(false)
            setEditing(null)
          }}
          onSaved={saved}
          onDeleted={id => {
            setExpenses(prev => prev.filter(x => x.id !== id))
            setAdding(false)
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
