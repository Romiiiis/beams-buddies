'use client'

// The Crew report on the Reports page: who did the work, for how long, and what was billed on those jobs.
// The figures are worked out in lib/crew-report.ts (see the notes at the top of that file for how things are counted).

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { useLiveTick } from '@/lib/use-live'
import { AreaChart } from '@/components/AreaChart'
import { StatStrip } from '@/components/StatStrip'
import { DataList, PersonCell, TextCell } from '@/components/DataList'
import { moneyWhole } from '@/lib/format'
import type { Bucket, Window } from '@/lib/report-data'
import { crewFigures, crewSeries, crewStrip, fmtHours, type CInvoice, type CStaff, type CVisit, type CrewRow, type TypeRow } from '@/lib/crew-report'
import type { TimeLike } from '@/lib/job-costing'

const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const TEXT = '#0B1220'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const WHITE = '#FFFFFF'

const card: React.CSSProperties = { background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }

type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>

// Supabase hands back at most 1000 rows a call, so read in pages until a short one comes back
async function readAll<T>(page: (from: number, to: number) => Page): Promise<T[] | null> {
  const rows: T[] = []
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) return null
    rows.push(...((data || []) as T[]))
    if (!data || data.length < 1000) break
  }
  return rows
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function CrewReportView({ bizId, win, buckets, words, isMobile, now }: { bizId: string; win: Window; buckets: Bucket[]; words: string; isMobile: boolean; now: Date }) {
  const live = useLiveTick(['job_visits', 'invoices', 'staff_members'])
  const [base, setBase] = useState<{ visits: CVisit[]; staff: CStaff[]; time: TimeLike[] } | null>(null)
  const [inv, setInv] = useState<{ key: string; rows: CInvoice[] } | null>(null)
  const [failed, setFailed] = useState(false)

  const start = win.start.getTime()
  const end = win.end.getTime()
  const key = `${start}-${end}`

  // Every visit and every team member: the period only decides which of them are counted
  useEffect(() => {
    let cancelled = false
    Promise.all([
      readAll<CVisit>((a, b) =>
        supabase.from('job_visits').select('id, job_id, staff_id, kind, status, start_at, end_at').eq('business_id', bizId).order('start_at', { ascending: false }).order('id').range(a, b),
      ),
      supabase.from('staff_members').select('id, name, active').eq('business_id', bizId),
      supabase.from('staff_pay').select('staff_id, hourly_cost').eq('business_id', bizId),
      readAll<TimeLike>((a, b) =>
        supabase.from('time_entries').select('visit_id, staff_id, started_at, ended_at').eq('business_id', bizId).order('started_at').order('id').range(a, b),
      ),
    ]).then(([visits, staff, pay, time]) => {
      if (cancelled) return
      if (!visits || !time || staff.error || pay.error) {
        setFailed(true)
        return
      }
      setFailed(false)
      const rates = new Map(((pay.data || []) as { staff_id: string; hourly_cost: number | null }[]).map(p => [p.staff_id, p.hourly_cost]))
      setBase({ visits, time, staff: ((staff.data || []) as CStaff[]).map(s => ({ ...s, hourly_cost: rates.get(s.id) ?? null })) })
    })
    return () => {
      cancelled = true
    }
  }, [bizId, live])

  // Only the invoices made in this period are billed money for it
  useEffect(() => {
    let cancelled = false
    readAll<CInvoice>((a, b) =>
      supabase
        .from('invoices')
        .select('job_id, subtotal, status, created_at')
        .eq('business_id', bizId)
        .gte('created_at', new Date(start).toISOString())
        .lt('created_at', new Date(end).toISOString())
        .order('created_at')
        .order('id')
        .range(a, b),
    ).then(rows => {
      if (cancelled) return
      if (!rows) {
        setFailed(true)
        return
      }
      setInv({ key: `${start}-${end}`, rows })
    })
    return () => {
      cancelled = true
    }
  }, [bizId, live, start, end])

  const figures = useMemo(
    () => (base && inv && inv.key === key ? crewFigures({ visits: base.visits, staff: base.staff, time: base.time, invoices: inv.rows, win, now }) : null),
    [base, inv, key, win, now],
  )
  const series = useMemo(() => (base ? crewSeries(base.visits, buckets, base.time) : []), [base, buckets])
  const maxVal = Math.max(...series.map(p => p.total), 1)

  const stripItems = figures
    ? crewStrip(figures, words)
    : ['Visits completed', 'Hours on site', 'Crew working', 'Completion rate'].map(label => ({ label, value: '...' }))

  const notes: React.ReactNode[] = []
  if (figures) {
    notes.push('Visits and hours count visits marked completed, on the day of the visit. Hours are the clocked time, or the booked time where nobody clocked on. Billed is what was invoiced in this period, without GST, shared between the people who worked on each job by their hours.')
    if (figures.unattributed.invoices > 0) {
      notes.push(`${moneyWhole(figures.unattributed.amount)} from ${plural(figures.unattributed.invoices, 'invoice')} is not shown against anyone, because the invoice is not linked to a job or the job has no completed visit yet.`)
    }
    if (figures.unvaluedHours > 0) {
      notes.push(
        <span key="rate">
          {fmtHours(figures.unvaluedHours)} worked by people with no cost per hour is left out of labour cost.{' '}
          <Link href="/dashboard/calendar?team=1" style={{ color: TEAL_DARK, fontWeight: 800 }}>
            Set a cost per hour
          </Link>
        </span>,
      )
    }
  }

  return (
    <>
      <StatStrip items={stripItems} isMobile={isMobile} variant="full" />

      <div style={card}>
        <div style={{ padding: isMobile ? '16px 16px 0' : '20px 24px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 4, alignSelf: 'stretch', minHeight: 22, borderRadius: 999, background: TEAL, flexShrink: 0 }} />
          <div style={{ fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em', lineHeight: 1.2 }}>Hours on site</div>
        </div>
        <div style={{ padding: isMobile ? '16px 12px 12px 44px' : '20px 24px 16px' }}>
          <AreaChart series={series} maxVal={maxVal} height={isMobile ? 210 : 240} isMobile={isMobile} formatValue={fmtHours} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: isMobile ? 0 : 52, marginTop: 6, gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{ width: 16, height: 2, background: TEAL, borderRadius: 1 }} />
              <span style={{ fontSize: 10, fontWeight: 700, color: TEXT3 }}>Hours of completed visits</span>
            </div>
            <div style={{ fontSize: 10, fontWeight: 600, color: TEXT3 }}>{words.charAt(0).toUpperCase() + words.slice(1)}</div>
          </div>
        </div>
      </div>

      <DataList<CrewRow>
        title="By crew member"
        isMobile={isMobile}
        rows={figures ? figures.rows : []}
        loading={!figures && !failed}
        rowKey={r => r.id || 'none'}
        emptyText={failed ? 'The crew figures could not be loaded.' : 'No completed visits in this period.'}
        columns={[
          { key: 'who', label: 'Crew member', width: 'minmax(0,1.5fr)', render: r => <PersonCell name={r.name} sub={r.active ? plural(r.jobs, 'job') : 'No longer on the team'} /> },
          { key: 'visits', label: 'Visits', width: '72px', mobileLabel: 'Visits', render: r => <TextCell>{r.visits}</TextCell> },
          { key: 'hours', label: 'Hours', width: '84px', mobileLabel: 'Hours', render: r => <TextCell strong>{fmtHours(r.hours)}</TextCell> },
          { key: 'avg', label: 'Average visit', width: '104px', mobileLabel: 'Average visit', render: r => <TextCell>{fmtHours(r.avgHours)}</TextCell> },
          { key: 'billed', label: 'Billed', width: '104px', mobileHeader: true, render: r => <TextCell strong>{moneyWhole(r.billed)}</TextCell> },
          { key: 'labour', label: 'Labour cost', width: '112px', mobileLabel: 'Labour cost', render: r => <TextCell>{r.labour === null ? '-' : moneyWhole(r.labour)}</TextCell> },
        ]}
      />

      <DataList<TypeRow>
        title="By job type"
        isMobile={isMobile}
        rows={figures ? figures.types : []}
        loading={!figures && !failed}
        rowKey={r => r.kind}
        emptyText={failed ? 'The job type figures could not be loaded.' : 'No completed visits in this period.'}
        columns={[
          { key: 'type', label: 'Job type', width: 'minmax(0,1.5fr)', render: r => <PersonCell name={r.label} sub={plural(r.visits, 'visit')} /> },
          { key: 'hours', label: 'Hours', width: '84px', mobileLabel: 'Hours', render: r => <TextCell strong>{fmtHours(r.hours)}</TextCell> },
          { key: 'avg', label: 'Average visit', width: '104px', mobileLabel: 'Average visit', render: r => <TextCell>{fmtHours(r.avgHours)}</TextCell> },
          { key: 'top', label: 'Most hours by', width: '140px', mobileLabel: 'Most hours by', render: r => <TextCell>{r.topCrew || '-'}</TextCell> },
          { key: 'billed', label: 'Billed', width: '104px', mobileHeader: true, render: r => <TextCell strong>{moneyWhole(r.billed)}</TextCell> },
        ]}
      />

      {notes.length > 0 && (
        <div style={{ display: 'grid', gap: 6, marginTop: -6 }}>
          {notes.map((n, i) => (
            <div key={i} style={{ fontSize: 12, color: TEXT3, lineHeight: 1.5 }}>
              {n}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
