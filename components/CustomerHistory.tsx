'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LINE, TEXT, TEXT3, WHITE } from '@/components/forms'
import { Status, type StatusTone } from '@/components/Status'
import { money } from '@/lib/format'
import { isOverdue } from '@/lib/report-data'
import { VISIT_STATUS, fmtTime, isLate, type VisitStatus } from '@/lib/schedule'
import { parseDateLocal, formatDate } from '@/lib/service'

export type HistoryVisit = { id: string; title: string; status: VisitStatus; start_at: string; end_at: string; staff_members?: { name?: string | null } | null }
export type HistoryInvoice = { id: string; invoice_number: string; status: string; total: number; amount_paid?: number | null; due_date?: string | null; created_at: string }
export type HistoryQuote = { id: string; quote_number: string; status: string; total: number; created_at: string }

type Row = { id: string; href: string; title: string; sub: string; amount?: string; status: string; tone: StatusTone }
type Tab = 'visits' | 'invoices' | 'quotes'

const INVOICE: Record<string, [string, StatusTone]> = { draft: ['Draft', 'muted'], sent: ['Sent', 'neutral'], paid: ['Paid', 'success'], overdue: ['Overdue', 'danger'], cancelled: ['Cancelled', 'muted'] }
const QUOTE: Record<string, [string, StatusTone]> = { draft: ['Draft', 'muted'], sent: ['Sent', 'neutral'], accepted: ['Accepted', 'success'], declined: ['Declined', 'danger'], expired: ['Expired', 'muted'] }

const day = (value?: string | null) => formatDate(parseDateLocal(value))

/** Everything else on file for one customer. Each line opens that record. */
export function CustomerHistory({ visits, invoices, quotes }: { visits: HistoryVisit[]; invoices: HistoryInvoice[]; quotes: HistoryQuote[] }) {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('visits')
  const now = new Date()

  const rows: Record<Tab, Row[]> = {
    visits: visits.map(v => {
      const late = isLate(v, now)
      return {
        id: v.id,
        href: `/dashboard/calendar?visit=${v.id}`,
        title: v.title,
        sub: [day(v.start_at), fmtTime(new Date(v.start_at)), v.staff_members?.name].filter(Boolean).join(' · '),
        status: late ? 'Late' : VISIT_STATUS[v.status]?.label || v.status,
        tone: late ? 'danger' : VISIT_STATUS[v.status]?.tone || 'muted',
      }
    }),
    invoices: invoices.map(i => {
      const [status, tone] = isOverdue(i as any, now) ? INVOICE.overdue : INVOICE[i.status] || INVOICE.draft
      return { id: i.id, href: `/dashboard/invoices?open=${i.id}`, title: i.invoice_number, sub: i.due_date ? `Due ${day(i.due_date)}` : day(i.created_at), amount: money(i.total), status, tone }
    }),
    quotes: quotes.map(q => {
      const [status, tone] = QUOTE[q.status] || QUOTE.draft
      return { id: q.id, href: `/dashboard/quotes?open=${q.id}`, title: q.quote_number, sub: day(q.created_at), amount: money(q.total), status, tone }
    }),
  }
  const tabs: { value: Tab; label: string }[] = [
    { value: 'visits', label: 'Visits' },
    { value: 'invoices', label: 'Invoices' },
    { value: 'quotes', label: 'Quotes' },
  ]
  const empty: Record<Tab, string> = { visits: 'No visits yet.', invoices: 'No invoices yet.', quotes: 'No quotes yet.' }

  return (
    <div id="customer-history" style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
      <div style={{ padding: '13px 18px', borderBottom: `1px solid ${LINE}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: TEXT }}>Visits, invoices &amp; quotes</span>
        <div className="jb-chips">
          {tabs.map(t => (
            <button key={t.value} type="button" className="jb-chip" aria-pressed={t.value === tab} onClick={() => setTab(t.value)}>
              {t.label}
              <span className="count">{rows[t.value].length}</span>
            </button>
          ))}
        </div>
      </div>

      {rows[tab].length === 0 ? (
        <div style={{ padding: '28px 18px', textAlign: 'center', color: TEXT3, fontSize: 13 }}>{empty[tab]}</div>
      ) : (
        rows[tab].map((row, i) => (
          <button
            key={row.id}
            type="button"
            onClick={() => router.push(row.href)}
            style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 18px', border: 'none', borderTop: i === 0 ? 'none' : `1px solid ${LINE}`, background: WHITE, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}
          >
            <span style={{ minWidth: 0, flex: 1 }}>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 800, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.title}</span>
              <span style={{ display: 'block', fontSize: 12, color: TEXT3, marginTop: 2 }}>{row.sub}</span>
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
