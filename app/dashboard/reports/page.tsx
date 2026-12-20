'use client'

import { useLiveTick } from '@/lib/use-live'
import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { PageSkeleton } from '@/components/Skeleton'
import { StatStrip } from '@/components/StatStrip'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { AreaChart } from '@/components/AreaChart'
import { useBusinessData } from '@/lib/business-context'
import { CrewReportView } from './CrewReport'
import { AppIcon, type AppIconName } from '@/components/AppIcon'
import { Select } from '@/components/Select'
import { DataList, PersonCell, TextCell } from '@/components/DataList'
import { useIsPhone } from '@/components/forms'
import { money } from '@/lib/format'
import {
  AGE_LABELS,
  METRICS,
  PERIODS,
  VIEWS,
  agedReceivables,
  earliestDate,
  formatMoney,
  makeBuckets,
  periodWindow,
  rankingsFor,
  seriesFor,
  stripFor,
  type OwingRow,
  type Period,
  type RLine,
  type Ranked,
  type ReportData,
  type ReportView,
  type RevenueMetric,
} from '@/lib/report-data'

const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const TEAL_LIGHT = '#EBFAF7'
const TEXT = '#0B1220'
const TEXT2 = '#1F2937'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const BG = '#FAFAFA'
const WHITE = '#FFFFFF'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

// Rank badges on the "Top ..." cards: 1st solid teal, 2nd soft teal, 3rd soft grey, the rest plain
const RANK_STYLES: Record<number | 'rest', React.CSSProperties> = {
  0: { background: TEAL, color: '#FFFFFF' },
  1: { background: TEAL_LIGHT, color: TEAL_DARK, boxShadow: 'inset 0 0 0 1px #BFE7E3' },
  2: { background: '#F1F4F7', color: TEXT2, boxShadow: `inset 0 0 0 1px ${BORDER}` },
  rest: { background: 'transparent', color: TEXT3 },
}

const card: React.CSSProperties = { background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }

const VIEW_ICON: Record<ReportView | 'crew', AppIconName> = { revenue: 'dollar', jobs: 'jobs', quotes: 'document', services: 'calendar-clock', crew: 'customers' }
const TREND_TITLE: Record<ReportView, string> = { revenue: 'Revenue trend', jobs: 'Jobs trend', quotes: 'Quote trend', services: 'Service trend' }
const SERIES_LABEL: Record<ReportView, string> = { revenue: 'Revenue', jobs: 'Jobs added', quotes: 'Quote value', services: 'Service dates' }
const STRIP_LINK: Record<ReportView, string> = { revenue: '/dashboard/invoices', jobs: '/dashboard/jobs', quotes: '/dashboard/quotes', services: '/dashboard/schedule' }

export default function ReportsPage() {
  const router = useRouter()
  const isMobile = useIsPhone()
  const [loading, setLoading] = useState(true)
  const [bizId, setBizId] = useState('')
  const [data, setData] = useState<ReportData>({ invoices: [], quotes: [], jobs: [], customers: [] })
  const { entitlements, loading: planLoading } = useBusinessData()
  // Until the plan has loaded every feature shows as on, so wait rather than flash a tab that then disappears
  const crewOn = !planLoading && entitlements.has('reporting_crew')
  const [pick, setPick] = useState<ReportView | 'crew'>('revenue')
  // The Crew report is only offered on plans that include it. The other four reports behave as before
  const choice = pick === 'crew' && !crewOn ? 'revenue' : pick
  const showCrew = choice === 'crew'
  const view: ReportView = choice === 'crew' ? 'revenue' : choice
  const [period, setPeriod] = useState<Period>('6m')
  const [metric, setMetric] = useState<RevenueMetric>('invoiced')
  const [owingTab, setOwingTab] = useState('all')
  const [showAllOwing, setShowAllOwing] = useState(false)
  // Line items (what was sold) are only needed for the "Top products" card, so they arrive after the page is up
  const [lines, setLines] = useState<Record<string, RLine[]>>({})
  const [linesFrom, setLinesFrom] = useState<number | null>(null)

  const live = useLiveTick(['jobs', 'invoices', 'quotes', 'customers'])
  useEffect(() => {
    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }
      const { data: userData } = await getUserRow(session.user.id)
      if (!userData) {
        setLoading(false)
        return
      }
      const bid = userData.business_id as string
      setBizId(bid)

      const [jobsRes, invoicesRes, quotesRes, customersRes] = await Promise.all([
        supabase.from('jobs').select('id, created_at, next_service_date, brand, customer_id').eq('business_id', bid),
        supabase.from('invoices').select('id, created_at, status, total, amount_paid, customer_id, due_date, invoice_number').eq('business_id', bid),
        supabase.from('quotes').select('id, created_at, status, total, customer_id').eq('business_id', bid),
        supabase.from('customers').select('id, created_at, suburb, first_name, last_name').eq('business_id', bid),
      ])

      if ([jobsRes, invoicesRes, quotesRes, customersRes].some(r => r.error)) {
        setLoading(false)
        return
      }
      // What was sold is fetched again for the new rows
      setLinesFrom(null)
      setData({
        jobs: (jobsRes.data || []) as ReportData['jobs'],
        invoices: (invoicesRes.data || []) as ReportData['invoices'],
        quotes: (quotesRes.data || []) as ReportData['quotes'],
        customers: (customersRes.data || []) as ReportData['customers'],
      })
      setLoading(false)
    }
    load()
  }, [router, live])

  const now = useMemo(() => new Date(), [])
  const earliest = useMemo(() => earliestDate(data), [data])
  const win = useMemo(() => periodWindow(period, now, earliest), [period, now, earliest])
  const words = PERIODS.find(p => p.value === period)?.words || ''
  const isMoney = view === 'revenue' || view === 'quotes'

  const cells = useMemo(() => stripFor(view, data, win, words, now), [view, data, win, words, now])
  const buckets = useMemo(() => makeBuckets(period, win), [period, win])
  const series = useMemo(() => seriesFor(view, metric, data, buckets, now), [view, metric, data, buckets, now])
  const maxVal = Math.max(...series.map(p => p.total), 1)
  const fmt = (v: number) => (isMoney ? formatMoney(v) : String(Math.round(v)))

  // Fetch line items for the dates being looked at, once, and again only if the period reaches further back
  const needFrom = win.start.getTime()
  useEffect(() => {
    if (loading || !bizId || showCrew || (view !== 'revenue' && view !== 'quotes')) return
    if (linesFrom !== null && linesFrom <= needFrom) return
    let cancelled = false
    const since = new Date(needFrom).toISOString()
    Promise.all([
      supabase.from('invoices').select('id, line_items').eq('business_id', bizId).gte('created_at', since),
      supabase.from('quotes').select('id, line_items').eq('business_id', bizId).gte('created_at', since),
    ]).then(([inv, quo]) => {
      if (cancelled) return
      const next: Record<string, RLine[]> = {}
      for (const r of [...((inv.data as { id: string; line_items: RLine[] | null }[]) || []), ...((quo.data as { id: string; line_items: RLine[] | null }[]) || [])]) {
        next[r.id] = Array.isArray(r.line_items) ? r.line_items : []
      }
      setLines(prev => ({ ...prev, ...next }))
      setLinesFrom(needFrom)
    })
    return () => {
      cancelled = true
    }
  }, [loading, bizId, view, showCrew, needFrom, linesFrom])

  const linesReady = linesFrom !== null && linesFrom <= needFrom
  const rankings = useMemo(() => rankingsFor(view, metric, data, win, now, linesReady ? lines : null), [view, metric, data, win, now, lines, linesReady])

  const customerName = useMemo(() => {
    const m = new Map(data.customers.map(c => [c.id, [c.first_name, c.last_name].filter(Boolean).join(' ').trim()]))
    return (id?: string | null) => (id ? m.get(id) || '' : '')
  }, [data.customers])
  const aged = useMemo(() => agedReceivables(data.invoices, customerName, now), [data.invoices, customerName, now])
  const owingRows = useMemo(() => {
    const tab = owingTab === 'all' ? null : Number(owingTab)
    return aged.rows.filter(r => tab === null || r.buckets[tab] > 0)
  }, [aged.rows, owingTab])

  function renderRankingCard({ title, subtitle, items, empty, route }: { title: string; subtitle: string; items: Ranked[] | null; empty: string; route: string }) {
    const maxValue = Math.max(...(items || []).map(i => i.value), 1)
    const totalValue = (items || []).reduce((s, i) => s + i.value, 0)
    const show = (v: number) => (rankings.money ? formatMoney(v) : String(v))

    return (
      <div style={card}>
        <div style={{ padding: isMobile ? '16px' : '18px 20px', borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, background: WHITE }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0 }}>
            <div style={{ width: 4, alignSelf: 'stretch', minHeight: 22, borderRadius: 999, background: TEAL, flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em' }}>{title}</div>
              <div style={{ fontSize: 11, fontWeight: 500, color: TEXT3, marginTop: 3, lineHeight: 1.4 }}>{subtitle}</div>
            </div>
          </div>
          <button type="button" onClick={() => router.push(route)} aria-label={`Open ${title}`} style={{ background: 'none', border: 'none', cursor: 'pointer', color: TEXT3, padding: 0, width: 36, height: 36, margin: '-8px -8px -8px 0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <AppIcon name="external-link" size={14} />
          </button>
        </div>

        <div style={{ padding: isMobile ? 14 : 16 }}>
          {items === null ? (
            <div style={{ padding: '22px 14px', borderRadius: 12, background: '#F8FAFC', border: `1px solid ${BORDER}`, textAlign: 'center', fontSize: 12, fontWeight: 600, color: TEXT3 }}>Loading...</div>
          ) : items.length === 0 ? (
            <div style={{ padding: '22px 14px', borderRadius: 12, background: '#F8FAFC', border: `1px solid ${BORDER}`, textAlign: 'center', fontSize: 12, fontWeight: 600, color: TEXT3 }}>{empty}</div>
          ) : (
            <div style={{ display: 'grid', gap: 9 }}>
              {items.map((item, index) => {
                const width = Math.max(8, Math.round((item.value / maxValue) * 100))
                return (
                  <div key={item.name} style={{ padding: 12, borderRadius: 12, background: WHITE, border: `1px solid ${BORDER}` }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 9 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <div aria-label={`Rank ${index + 1}`} style={{ width: 28, height: 28, borderRadius: 999, ...(RANK_STYLES[index] || RANK_STYLES.rest), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em', flexShrink: 0 }}>
                          {index + 1}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</div>
                          <div style={{ fontSize: 10, fontWeight: 700, color: TEXT3, marginTop: 2 }}>{Math.round((item.value / Math.max(totalValue, 1)) * 100)}% of the top {items.length}</div>
                        </div>
                      </div>
                      <div style={{ minWidth: 34, height: 28, padding: '0 9px', borderRadius: 8, background: '#F8FAFC', border: `1px solid ${BORDER}`, color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{show(item.value)}</div>
                    </div>
                    <div style={{ width: '100%', height: 8, borderRadius: 999, background: '#EAEFF4', overflow: 'hidden' }}>
                      <div style={{ width: `${width}%`, height: '100%', borderRadius: 999, background: TEAL }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="report" label="Loading reports" />
      </div>
    )
  }

  const metricLabel = METRICS.find(m => m.value === metric)?.label.toLowerCase() || ''
  const basis = view === 'revenue' ? `${metricLabel} invoices, ${words}` : view === 'quotes' ? `quoted value, ${words}` : view === 'jobs' ? `jobs added, ${words}` : `service dates, ${words}`
  const stripItems = cells.map(c => ({ label: c.label, value: c.value, sub: c.sub, delta: c.delta, up: c.up, onClick: () => router.push(STRIP_LINK[view]) }))

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: BG }}>
        <div style={{ background: BG, borderBottom: `1px solid ${BORDER}`, padding: isMobile ? '14px 14px 12px' : '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <h1 style={{ fontSize: isMobile ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Reports</h1>
          <HeaderToolbar
            isMobile={isMobile}
            items={[
              { label: 'Print', icon: <AppIcon name="print" size={15} />, onClick: () => window.print() },
              { label: 'View invoices', icon: <AppIcon name="invoice" size={15} />, onClick: () => router.push('/dashboard/invoices') },
            ]}
          />
        </div>

        <div className="page-content" style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 12 : '20px 24px', display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : 48, background: BG }}>
          {/* One pair of controls drives everything below: the four figures, the chart and both rankings */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div className="jb-chips" role="group" aria-label="Report">
              {[...VIEWS, ...(crewOn ? [{ value: 'crew' as const, label: 'Crew' }] : [])].map(v => (
                <button key={v.value} type="button" className="jb-chip" aria-pressed={choice === v.value} onClick={() => setPick(v.value)}>
                  {!isMobile && <AppIcon name={VIEW_ICON[v.value]} size={16} />}
                  {v.label}
                </button>
              ))}
            </div>
            <Select value={period} onChange={e => setPeriod(e.target.value as Period)} style={{ height: isMobile ? 40 : 36, width: isMobile ? '100%' : 150 }} aria-label="Period">
              {PERIODS.map(p => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </Select>
          </div>

          {showCrew ? (
            <CrewReportView bizId={bizId} win={win} buckets={buckets} words={words} isMobile={isMobile} now={now} />
          ) : (
            <>
          <StatStrip items={stripItems} isMobile={isMobile} variant="full" />

          <div style={card}>
            <div style={{ padding: isMobile ? '16px 16px 0' : '20px 24px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div style={{ width: 4, alignSelf: 'stretch', minHeight: 22, borderRadius: 999, background: TEAL, flexShrink: 0 }} />
                <div style={{ fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em', lineHeight: 1.2 }}>{TREND_TITLE[view]}</div>
              </div>

              {view === 'revenue' && (
                <div className="jb-chips" role="group" aria-label="Show">
                  {METRICS.map(m => (
                    <button key={m.value} type="button" className="jb-chip" aria-pressed={metric === m.value} onClick={() => setMetric(m.value)}>
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div style={{ padding: isMobile ? '16px 12px 12px 44px' : '20px 24px 16px' }}>
              <AreaChart series={series} maxVal={maxVal} height={isMobile ? 210 : 240} isMobile={isMobile} formatValue={fmt} />

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: isMobile ? 0 : 52, marginTop: 6, gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 16, height: 2, background: TEAL, borderRadius: 1 }} />
                  <span style={{ fontSize: 10, fontWeight: 700, color: TEXT3 }}>{view === 'revenue' ? `${METRICS.find(m => m.value === metric)?.label} value` : SERIES_LABEL[view]}</span>
                </div>
                <div style={{ fontSize: 10, fontWeight: 600, color: TEXT3 }}>{words.charAt(0).toUpperCase() + words.slice(1)}</div>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14, alignItems: 'start' }}>
            {renderRankingCard({
              title: 'Top suburbs',
              subtitle: view === 'revenue' || view === 'quotes' ? `By amount: ${basis}` : `By number of customers' ${basis}`,
              items: rankings.suburbs,
              empty: 'Nothing in this period yet.',
              route: '/dashboard/customers',
            })}
            {renderRankingCard({
              title: rankings.productsKind === 'items' ? 'Top products & services' : 'Top brands & products',
              subtitle: rankings.productsKind === 'items' ? `By the amount on invoice and quote lines: ${basis}` : `By number of units: ${basis}`,
              items: rankings.products,
              empty: 'Nothing in this period yet.',
              route: view === 'quotes' ? '/dashboard/quotes' : view === 'revenue' ? '/dashboard/invoices' : '/dashboard/jobs',
            })}
          </div>

          {view === 'revenue' && (
            <>
              <DataList<OwingRow>
                title={`Who owes you · ${money(aged.total)}`}
                isMobile={isMobile}
                rows={showAllOwing ? owingRows : owingRows.slice(0, 10)}
                rowKey={r => r.customerId || r.name}
                emptyText="Nobody owes you anything right now."
                onRowClick={r => {
                  if (r.customerId) router.push(`/dashboard/customers/${r.customerId}`)
                }}
                tabs={[{ value: 'all', label: 'Everyone', count: aged.rows.length }, ...AGE_LABELS.map((l, i) => ({ value: String(i), label: l, count: aged.rows.filter(r => r.buckets[i] > 0).length }))]}
                activeTab={owingTab}
                onTabChange={setOwingTab}
                columns={[
                  { key: 'who', label: 'Customer', width: 'minmax(0,1.5fr)', render: r => <PersonCell name={r.name} sub={`${r.invoices} unpaid invoice${r.invoices === 1 ? '' : 's'}`} /> },
                  ...AGE_LABELS.map((l, i) => ({ key: `age${i}`, label: l, width: '112px', mobileLabel: l, render: (r: OwingRow) => <TextCell>{r.buckets[i] > 0 ? money(r.buckets[i]) : '-'}</TextCell> })),
                  { key: 'total', label: 'Total owing', width: '104px', mobileHeader: true, render: (r: OwingRow) => <TextCell strong>{money(r.total)}</TextCell> },
                ]}
              />
              {owingRows.length > 10 && (
                <button type="button" onClick={() => setShowAllOwing(s => !s)} style={{ alignSelf: 'center', background: 'none', border: 'none', color: TEAL_DARK, fontFamily: FONT, fontSize: 13, fontWeight: 800, cursor: 'pointer', padding: 6 }}>
                  {showAllOwing ? 'Show fewer' : `Show all ${owingRows.length} customers`}
                </button>
              )}
              <div style={{ fontSize: 12, color: TEXT3, lineHeight: 1.5, marginTop: -6 }}>Counts invoices that are sent or overdue and not fully paid. An invoice with no due date counts as not due yet. This list is as of today and does not change with the period.</div>
            </>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
