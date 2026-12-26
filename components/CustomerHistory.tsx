'use client'

import React from 'react'
import { useBusinessData } from '@/lib/business-context'
import { can } from '@/lib/team-access'
import { useRouter } from 'next/navigation'
import { BTN, BTN_SM, LINE, TEXT, TEXT3, WHITE } from '@/components/forms'
import { Status, type StatusTone } from '@/components/Status'
import { money } from '@/lib/format'
import { isOverdue } from '@/lib/report-data'
import { jobLabel } from '@/lib/job-label'
import { VISIT_STATUS, fmtTime, isLate } from '@/lib/schedule'
import type { VisitStatus } from '@/lib/schedule'
import { parseDateLocal, formatDate } from '@/lib/service'

export type HistoryVisit = { id: string; title: string; status: VisitStatus; start_at: string; end_at: string; staff_members?: { name?: string | null } | null }
export type HistoryInvoice = { id: string; job_id?: string | null; invoice_number: string; status: string; total: number; amount_paid?: number | null; due_date?: string | null; created_at: string }
export type HistoryQuote = { id: string; quote_number: string; status: string; total: number; valid_until?: string | null; created_at: string }
export type HistoryJob = { id: string; equipment_type: string | null; brand: string | null; model: string | null; install_location: string | null }

type Row = { id: string; href: string; title: string; sub: string; amount?: string; status: string; tone: StatusTone }

const INVOICE: Record<string, [string, StatusTone]> = { draft: ['Draft', 'muted'], sent: ['Sent', 'neutral'], paid: ['Paid', 'success'], overdue: ['Overdue', 'danger'], cancelled: ['Cancelled', 'muted'] }
const QUOTE: Record<string, [string, StatusTone]> = { draft: ['Draft', 'muted'], sent: ['Sent', 'neutral'], accepted: ['Accepted', 'success'], declined: ['Declined', 'danger'], expired: ['Expired', 'muted'] }

const day = (value?: string | null) => formatDate(parseDateLocal(value))

const card: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }
const tile: React.CSSProperties = { background: '#FCFCFD', border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px', minWidth: 0 }
const tileLabel: React.CSSProperties = { fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TEXT3, marginBottom: 5 }

function Section({ title, count, action, summary, rows, empty, open }: { title: string; count: number; action?: { label: string; onClick: () => void }; summary?: React.ReactNode; rows: Row[]; empty: string; open: (href: string) => void }) {
  return (
    <div style={card}>
      <div style={{ padding: '13px 18px', borderBottom: `1px solid ${LINE}`, display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: TEXT, flex: 1 }}>
          {title} <span style={{ color: TEXT3, fontWeight: 700 }}>{count}</span>
        </span>
        {action && (
          <button type="button" onClick={action.onClick} style={{ ...BTN.secondary, ...BTN_SM }}>
            {action.label}
          </button>
        )}
      </div>

      {summary}

      {rows.length === 0 ? (
        <div style={{ padding: '24px 18px', textAlign: 'center', color: TEXT3, fontSize: 13 }}>{empty}</div>
      ) : (
        rows.map((row, i) => (
          <button
            key={row.id}
            type="button"
            onClick={() => open(row.href)}
            style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 18px', border: 'none', borderTop: i === 0 ? 'none' : `1px solid ${LINE}`, background: WHITE, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}
          >
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.title}</span>
              <span style={{ display: 'block', fontSize: 12, color: TEXT3, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.sub}</span>
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, flexShrink: 0 }}>
              {row.amount && <span style={{ fontSize: 13, fontWeight: 800, color: TEXT, fontVariantNumeric: 'tabular-nums' }}>{row.amount}</span>}
              <Status label={row.status} tone={row.tone} size={12} />
            </span>
          </button>
        ))
      )}
    </div>
  )
}

/** Everything on file for one customer, laid out in full: quotes, invoices and visits. Each line opens that record. */
export function CustomerHistory({ customerId, jobs, visits, invoices, quotes }: { customerId: string; jobs: HistoryJob[]; visits: HistoryVisit[]; invoices: HistoryInvoice[]; quotes: HistoryQuote[] }) {
  const router = useRouter()
  const { access } = useBusinessData()
  const now = new Date()
  const jobById = new Map(jobs.map(j => [j.id, j]))

  const quoteRows: Row[] = quotes.map(q => {
    const [status, tone] = QUOTE[q.status] || QUOTE.draft
    return { id: q.id, href: `/dashboard/quotes?open=${q.id}`, title: q.quote_number, sub: [day(q.created_at), q.valid_until ? `Valid until ${day(q.valid_until)}` : ''].filter(Boolean).join(' · '), amount: money(q.total), status, tone }
  })

  const invoiceRows: Row[] = invoices.map(i => {
    const [status, tone] = isOverdue(i as any, now) ? INVOICE.overdue : INVOICE[i.status] || INVOICE.draft
    const job = i.job_id ? jobById.get(i.job_id) : undefined
    return { id: i.id, href: `/dashboard/invoices?open=${i.id}`, title: i.invoice_number, sub: [i.due_date ? `Due ${day(i.due_date)}` : day(i.created_at), job ? jobLabel(job) : ''].filter(Boolean).join(' · '), amount: money(i.total), status, tone }
  })

  const visitRows: Row[] = visits.map(v => {
    const late = isLate(v, now)
    return {
      id: v.id,
      href: `/dashboard/calendar?visit=${v.id}`,
      title: v.title,
      sub: [day(v.start_at), fmtTime(new Date(v.start_at)), v.staff_members?.name].filter(Boolean).join(' · '),
      status: late ? 'Late' : VISIT_STATUS[v.status]?.label || v.status,
      tone: late ? 'danger' : VISIT_STATUS[v.status]?.tone || 'muted',
    }
  })

  const billed = invoices.filter(i => i.status !== 'cancelled' && i.status !== 'draft')
  const invoiced = billed.reduce((s, i) => s + Number(i.total || 0), 0)
  const paid = billed.reduce((s, i) => s + Number(i.amount_paid || 0), 0)
  const owing = Math.max(0, invoiced - paid)

  const invoiceSummary =
    billed.length > 0 ? (
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, padding: '12px 18px', borderBottom: `1px solid ${LINE}` }}>
        {([['Invoiced', money(invoiced), TEXT], ['Paid', money(paid), TEXT], ['Owing', money(owing), owing > 0 ? '#B91C1C' : TEXT]] as const).map(([label, value, colour]) => (
          <div key={label} style={tile}>
            <div style={tileLabel}>{label}</div>
            <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: '-0.03em', color: colour }}>{value}</div>
          </div>
        ))}
      </div>
    ) : null

  const go = (href: string) => router.push(href)

  return (
    <div id="customer-history" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {can(access, 'quotes') && <Section title="Quotes" count={quotes.length} action={{ label: 'New quote', onClick: () => go(`/dashboard/quotes?new=1&customer_id=${customerId}`) }} rows={quoteRows} empty="No quotes yet." open={go} />}
      {can(access, 'invoices') && <Section title="Invoices" count={invoices.length} action={{ label: 'New invoice', onClick: () => go(`/dashboard/invoices?new=1&customer_id=${customerId}`) }} summary={invoiceSummary} rows={invoiceRows} empty="No invoices yet." open={go} />}
      <Section title="Visits" count={visits.length} action={can(access, 'schedule') ? { label: 'Open calendar', onClick: () => go('/dashboard/calendar') } : undefined} rows={visitRows} empty="No visits yet." open={go} />
    </div>
  )
}
