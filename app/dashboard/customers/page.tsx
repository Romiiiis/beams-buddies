'use client'

import { useLiveTick } from '@/lib/use-live'
import React, { useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { readCache, writeCache } from '@/lib/page-cache'
import { PageSkeleton } from '@/components/Skeleton'
import { ContactDrawer } from '@/components/ContactDrawer'
import { SERVICE_LABEL, worstBucket, soonestJob, nextServiceDate, formatDate, timingText } from '@/lib/service'
import { StatStrip } from '@/components/StatStrip'
import { monthlyTrend } from '@/lib/trend'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { ImportCustomers } from './ImportCustomers'
import { AppIcon } from '@/components/AppIcon'
import { DataList, PersonCell, TitleCell, TextCell, StatusPill } from '@/components/DataList'
import { BTN, FIELD, LABEL, Modal, RED } from '@/components/forms'
import { Select } from '@/components/Select'
import { useIsMobile } from '@/lib/use-is-mobile'
import { useCachedStart } from '@/lib/use-cached-start'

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

function parseDateLocal(dateStr?: string | null): Date | null {
  if (!dateStr) return null

  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number)
    return new Date(y, m - 1, d)
  }

  const parsed = new Date(dateStr)

  if (isNaN(parsed.getTime())) return null

  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
}

function startOfDay(d: Date) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

function isBetween(dateStr: string | null | undefined, start: Date, end: Date) {
  if (!dateStr) return false

  const d = parseDateLocal(dateStr)

  if (!d || isNaN(d.getTime())) return false

  return d >= start && d < end
}

function pctChange(current: number, previous: number) {
  if (previous === 0) {
    if (current === 0) return 0
    return 100
  }

  return Math.round(((current - previous) / previous) * 100)
}

function formatDelta(n: number) {
  return `${n >= 0 ? '+' : ''}${n}%`
}

function IconSpark({ size = 16 }: { size?: number }) {
  return <AppIcon name="sparkle" size={size} />
}

function IconPlus({ size = 13 }: { size?: number }) {
  return <AppIcon name="add" size={size} />
}

function IconSearch({ size = 16 }: { size?: number }) {
  return <AppIcon name="search" size={size} />
}

function IconArrow({ size = 15 }: { size?: number }) {
  return <AppIcon name="arrow-right" size={size} />
}

function IconTrendUp({ size = 11 }: { size?: number }) {
  return <AppIcon name="trend-up" size={size} />
}

function IconTrendDown({ size = 11 }: { size?: number }) {
  return <AppIcon name="trend-down" size={size} />
}

export default function CustomersPage() {
  const router = useRouter()
  const isMobile = useIsMobile()

  const [customers, setCustomers] = useState<any[]>([])
  const [reviewClicks, setReviewClicks] = useState<Record<string, number>>({})
  const [totalPlatforms, setTotalPlatforms] = useState(0)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [contactCustomer, setContactCustomer] = useState<any | null>(null)
  const [statusTab, setStatusTab] = useState('all')
  const [tagFilter, setTagFilter] = useState('all')
  const [businessId, setBusinessId] = useState<string | null>(null)
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [showImport, setShowImport] = useState(false)
  // Bumped after an import, so the list is read again straight away
  const [round, setRound] = useState(0)
  const [addForm, setAddForm] = useState({ firstName: '', lastName: '', phone: '', email: '' })
  const [addSaving, setAddSaving] = useState(false)
  const [addError, setAddError] = useState('')

  // Keep the device's copy in step with what is on screen (including edits made here)

  const uid = useRef('')

  useCachedStart<any>('customers', cached => {
    setCustomers(cached.customers)
    setReviewClicks(cached.reviewClicks)
    setTotalPlatforms(cached.totalPlatforms)
    setLoading(false)
  })

  useEffect(() => {

    if (!loading && uid.current) writeCache('customers', uid.current, { customers, reviewClicks, totalPlatforms })

  }, [loading, customers, reviewClicks, totalPlatforms])


  const live = useLiveTick(['customers', 'jobs', 'review_clicks'])
  useEffect(() => {
    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        router.push('/login')
        return
      }

      uid.current = session.user.id

      const cached = readCache<any>('customers', session.user.id)

      if (cached) {

        setCustomers(cached.customers)

        setReviewClicks(cached.reviewClicks)

        setTotalPlatforms(cached.totalPlatforms)

        setLoading(false)

      }

      const { data: userData } = await getUserRow(session.user.id)

      if (!userData) {
        setLoading(false)
        return
      }

      setBusinessId(userData.business_id)

      const [customersRes, clicksRes, settingsRes] = await Promise.all([
        supabase
          .from('customers')
          .select('*, jobs(id, brand, model, capacity_kw, next_service_date, created_at)')
          .eq('business_id', userData.business_id)
          .order('created_at', { ascending: false }),

        supabase
          .from('review_clicks')
          .select('customer_id, platform')
          .eq('business_id', userData.business_id),

        supabase
          .from('business_settings')
          .select('google_review_url, facebook_review_url, custom_review_platforms')
          .eq('business_id', userData.business_id)
          .maybeSingle(),
      ])

      if (customersRes.error || clicksRes.error) {
        setLoading(false)
        return
      }

      setCustomers(customersRes.data || [])

      const uniqueClicks: Record<string, Set<string>> = {}

      for (const click of clicksRes.data || []) {
        if (!uniqueClicks[click.customer_id]) uniqueClicks[click.customer_id] = new Set()
        uniqueClicks[click.customer_id].add(click.platform)
      }

      const clicks: Record<string, number> = {}

      for (const [cid, platforms] of Object.entries(uniqueClicks)) {
        clicks[cid] = platforms.size
      }

      setReviewClicks(clicks)

      const s = settingsRes.data

      setTotalPlatforms(
        (s?.google_review_url ? 1 : 0) +
          (s?.facebook_review_url ? 1 : 0) +
          ((s?.custom_review_platforms || []).filter((p: any) => p.url).length)
      )

      setLoading(false)
    }

    load()
  }, [router, live, round])

  function statusPill(jobs: any[]) {
    if (!jobs?.length) return { label: 'No jobs' }
    return { label: SERVICE_LABEL[worstBucket(jobs)] }
  }

  const STATUS_TONE: Record<string, 'danger' | 'warn' | 'brand' | 'success' | 'neutral'> = {
    Overdue: 'danger',
    'Due soon': 'warn',
    'On track': 'success',
  }

  function nextServiceLabel(jobs: any[]) {
    const next = soonestJob(jobs)
    const d = next ? nextServiceDate(next) : null
    return d ? formatDate(d, d.getFullYear() !== new Date().getFullYear()) : 'Not set'
  }

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (statusTab !== 'all' && statusPill(c.jobs).label !== statusTab) return false
      if (tagFilter !== 'all' && !(c.tags || []).includes(tagFilter)) return false
      if (!search) return true
      return `${(c.tags || []).join(' ')} ${c.first_name || ''} ${c.last_name || ''} ${c.email || ''} ${c.phone || ''} ${c.suburb || ''} ${c.address || ''}`
        .toLowerCase()
        .includes(search.toLowerCase())
    })
  }, [customers, search, statusTab, tagFilter])

  const allTags = useMemo(() => [...new Set(customers.flatMap((c) => (c.tags || []) as string[]))].sort((a, b) => a.localeCompare(b)), [customers])

  const statusTabs = ['Overdue', 'Due soon', 'On track'].reduce(
    (tabs, label) => [...tabs, { value: label, label, count: customers.filter((c) => statusPill(c.jobs).label === label).length }],
    [{ value: 'all', label: 'All customers', count: customers.length }] as { value: string; label: string; count: number }[]
  )

  const stats = useMemo(() => {
    const totalCustomers = customers.length
    const totalUnits = customers.reduce((sum, c) => sum + (c.jobs?.length || 0), 0)
    const dueSoon = customers.filter((c) => statusPill(c.jobs).label === 'Due soon').length
    const overdue = customers.filter((c) => statusPill(c.jobs).label === 'Overdue').length
    const totalReviewClicks = Object.values(reviewClicks).reduce((sum, val) => sum + val, 0)

    return { totalCustomers, totalUnits, dueSoon, overdue, totalReviewClicks }
  }, [customers, reviewClicks])

  const engagedCustomers = useMemo(
    () => Object.values(reviewClicks).filter((v) => v > 0).length,
    [reviewClicks]
  )

  const now = new Date()

  const todayStr = now.toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const startCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const startPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const startNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  const startCurrent30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)
  const startPrev30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60)

  const newCustomersCurrent = useMemo(
    () => customers.filter((c) => isBetween(c.created_at, startCurrentMonth, startNextMonth)).length,
    [customers]
  )

  const newCustomersPrev = useMemo(
    () => customers.filter((c) => isBetween(c.created_at, startPrevMonth, startCurrentMonth)).length,
    [customers]
  )

  const unitsCurrent = useMemo(
    () =>
      customers
        .filter((c) => isBetween(c.created_at, startCurrent30, now))
        .reduce((sum, c) => sum + (c.jobs?.length || 0), 0),
    [customers]
  )

  const unitsPrev = useMemo(
    () =>
      customers
        .filter((c) => isBetween(c.created_at, startPrev30, startCurrent30))
        .reduce((sum, c) => sum + (c.jobs?.length || 0), 0),
    [customers]
  )

  const customersDelta = pctChange(newCustomersCurrent, newCustomersPrev)
  const unitsDelta = pctChange(unitsCurrent, unitsPrev)
  const dueSoonDelta = pctChange(stats.dueSoon, Math.max(stats.totalCustomers - stats.dueSoon, 1))
  const reviewDelta = pctChange(stats.totalReviewClicks, Math.max(stats.totalReviewClicks - engagedCustomers, 0))

  const statChips = [
    {
      label: 'Total customers',
      trend: monthlyTrend(customers, c => c.created_at),
      value: stats.totalCustomers,
      sub: 'in your CRM',
      onClick: () => setStatusTab('all'),
    },
    {
      label: 'Total jobs',
      trend: monthlyTrend(customers.flatMap((c: any) => c.jobs || []), (j: any) => j.created_at),
      value: stats.totalUnits,
      sub: 'linked to profiles',
      onClick: () => router.push('/dashboard/jobs'),
    },
    {
      label: 'Due soon',
      value: stats.dueSoon,
      sub: 'need attention',
      onClick: () => router.push('/dashboard/schedule?filter=due_soon'),
    },
    {
      label: 'Review clicks',
      value: stats.totalReviewClicks,
      sub:
        totalPlatforms > 0
          ? `${totalPlatforms} platform${totalPlatforms === 1 ? '' : 's'}`
          : 'No platforms',
      onClick: () => router.push('/dashboard/qrcodes'),
    },
  ]

  const card: React.CSSProperties = {
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '14px',
    overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
  }

  const btnOutline: React.CSSProperties = {
    height: '34px',
    padding: '0 14px',
    border: `1px solid ${BORDER}`,
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    color: TEXT2,
    background: WHITE,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  }

  const btnTeal: React.CSSProperties = {
    height: '34px',
    padding: '0 14px',
    background: TEAL,
    color: WHITE,
    border: 'none',
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="list" label="Loading customers" />
      </div>
    )
  }

  return (
    <>
    <div style={{ display: 'flex', background: BG, minHeight: '100vh', fontFamily: FONT }}>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Unified sticky page header */}
        <div
          style={{
            background: BG,
            borderBottom: `1px solid ${BORDER}`,
            padding: isMobile ? '14px 14px 12px' : '16px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
            gap: '12px',
          }}
        >
          <h1 style={{ fontSize: isMobile ? '20px' : '22px', fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>
            Customers
          </h1>
          <HeaderToolbar
            isMobile={isMobile}
            search={{ value: search, onChange: setSearch, placeholder: 'Search...' }}
            items={[
              { label: 'Import', icon: <AppIcon name="upload" size={15} />, onClick: () => setShowImport(true), disabled: !businessId },
              { label: 'New customer', icon: <AppIcon name="add" size={15} />, tone: 'primary', onClick: () => setShowAddCustomer(true) },
            ]}
          />
        </div>

        {/* Scrollable content */}
        <div className="page-content"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '12px 14px' : '16px 24px',
            paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : '48px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            background: BG,
          }}
        >
          {/* Connected stat chips bar */}
          <StatStrip items={statChips} isMobile={isMobile} />

          {/* Customer directory card */}
          <DataList<any>
            title="All customers"
            isMobile={isMobile}
            rows={filtered}
            rowKey={c => c.id}
            loading={loading}
            loadingText="Loading customers..."
            emptyText="No matching customers."
            onRowClick={c => router.push(`/dashboard/customers/${c.id}`)}
            rowActions={() => [{ label: 'Open customer', onClick: c => router.push(`/dashboard/customers/${c.id}`) }]}
            filters={allTags.length > 0 ? (
              <Select value={tagFilter} onChange={e => setTagFilter(e.target.value)} style={{ height: 36, minWidth: 160 }} aria-label="Tag">
                <option value="all">All tags</option>
                {allTags.map(t => <option key={t} value={t}>{t}</option>)}
              </Select>
            ) : undefined}
            tabs={statusTabs}
            activeTab={statusTab}
            onTabChange={setStatusTab}
            renderMobile={c => {
              const name = `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Unnamed customer'
              const label = statusPill(c.jobs).label
              const jobsList = c.jobs || []
              const soon = soonestJob(jobsList)
              const t = soon ? timingText(soon) : null
              const first = jobsList[0]
              const unit = first ? `${first.brand || ''} ${first.model || ''}`.trim() : ''
              const timingColor = label === 'Overdue' ? '#B91C1C' : label === 'Due soon' ? TEXT : TEAL_DARK
              return (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 32 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, letterSpacing: '-0.02em', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                    <StatusPill label={label} tone={STATUS_TONE[label] || 'neutral'} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 2, marginRight: -40 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: TEXT3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.address || c.suburb || 'No address saved'}</div>
                      {(c.tags || []).length > 0 && <div style={{ fontSize: 12, fontWeight: 600, color: TEXT3, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(c.tags as string[]).join(' · ')}</div>}
                      <div style={{ fontSize: 14, fontWeight: 700, color: TEXT2, marginTop: 8 }}>
                        {jobsList.length === 0 ? 'No jobs yet' : `${jobsList.length} job${jobsList.length === 1 ? '' : 's'}${unit ? ` · ${unit}` : ''}`}
                      </div>
                      {t && (
                        <>
                          <div style={{ fontSize: 14, fontWeight: 800, color: timingColor, marginTop: 2 }}>{t.headline}</div>
                          {t.sub && <div style={{ fontSize: 12, fontWeight: 600, color: TEXT3, marginTop: 1 }}>{t.sub}</div>}
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation()
                        setContactCustomer(c)
                      }}
                      style={{ height: 36, padding: '0 14px', borderRadius: 10, border: 'none', background: TEAL, color: WHITE, fontFamily: FONT, fontSize: 13, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
                    >
                      <AppIcon name="call" size={14} /> Contact
                    </button>
                  </div>
                </div>
              )
            }}
            columns={[
              {
                key: 'customer',
                label: 'Customer',
                width: 'minmax(0,1.4fr)',
                render: c => <PersonCell name={`${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Unnamed customer'} sub={isMobile ? c.phone || c.email || c.address || c.suburb || 'No contact saved' : c.address || c.suburb || 'No address saved'} />,
              },
              {
                key: 'contact',
                label: 'Contact',
                width: 'minmax(0,1.2fr)',
                hideOnMobile: true,
                render: c => <TitleCell title={c.email || c.phone || 'No contact saved'} sub={c.email && c.phone ? c.phone : ''} />,
              },
              {
                key: 'tags',
                label: 'Tags',
                width: 'minmax(0,1fr)',
                hideOnMobile: true,
                render: c => <TextCell>{(c.tags || []).length ? (c.tags as string[]).join(', ') : '-'}</TextCell>,
              },
              {
                key: 'jobs',
                label: 'Jobs',
                width: 'minmax(0,1fr)',
                render: c => {
                  const n = c.jobs?.length || 0
                  const latest = c.jobs?.[0]
                  const unit = latest?.brand || latest?.model ? `${latest?.brand || ''} ${latest?.model || ''}`.trim() : 'No job details'
                  return <TitleCell title={`${n} job${n === 1 ? '' : 's'}`} sub={unit} />
                },
              },
              {
                key: 'next',
                label: 'Next maintenance',
                width: '130px',
                mobileLabel: 'Next maintenance',
                render: c => <TextCell>{nextServiceLabel(c.jobs)}</TextCell>,
              },
              {
                key: 'reviews',
                label: 'Reviews',
                width: '90px',
                hideOnMobile: true,
                render: c => {
                  const n = reviewClicks[c.id] || 0
                  return <TextCell>{n} click{n === 1 ? '' : 's'}</TextCell>
                },
              },
              {
                key: 'status',
                label: 'Status',
                width: '120px',
                mobileHeader: true,
                render: c => {
                  const label = statusPill(c.jobs).label
                  return <StatusPill label={label} tone={STATUS_TONE[label] || 'neutral'} />
                },
              },
            ]}
          />
        </div>
      </div>
    </div>

      <ContactDrawer
        customer={contactCustomer || {}}
        jobType={contactCustomer?.jobs?.[0]?.equipment_type || contactCustomer?.jobs?.[0]?.brand}
        isOpen={!!contactCustomer}
        onClose={() => setContactCustomer(null)}
        isMobile={isMobile}
      />

      {showImport && businessId && <ImportCustomers businessId={businessId} onClose={() => setShowImport(false)} onImported={() => setRound(r => r + 1)} />}

      {showAddCustomer && (
        <Modal
          title="New customer"
          size="sm"
          busy={addSaving}
          onClose={() => setShowAddCustomer(false)}
          footer={
            <>
              <button type="button" onClick={() => setShowAddCustomer(false)} style={BTN.secondary}>Cancel</button>
              <button
                type="button"
                disabled={!addForm.firstName.trim() || addSaving}
                onClick={async () => {
                  if (!businessId || !addForm.firstName.trim()) return
                  setAddSaving(true)
                  setAddError('')
                  // The database needs a last name, so a blank one is saved as empty text (not "nothing"),
                  // which is what let a first-name-only customer fail without any message before.
                  const { data, error } = await supabase.from('customers').insert({
                    business_id: businessId,
                    first_name: addForm.firstName.trim(),
                    last_name: addForm.lastName.trim(),
                    phone: addForm.phone.trim() || null,
                    email: addForm.email.trim() || null,
                  }).select('id').single()
                  setAddSaving(false)
                  if (error || !data?.id) {
                    // Keep the form open with everything typed, so nothing is lost
                    setAddError('The customer could not be saved. Please try again.')
                    return
                  }
                  setShowAddCustomer(false)
                  setAddForm({ firstName: '', lastName: '', phone: '', email: '' })
                  router.push(`/dashboard/customers/${data.id}`)
                }}
                style={{ ...BTN.primary, ...(!addForm.firstName.trim() || addSaving ? BTN.disabled : {}) }}
              >
                {addSaving ? 'Saving...' : 'Create customer'}
              </button>
            </>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={LABEL}>First name *</label>
                <input value={addForm.firstName} onChange={e => setAddForm(f => ({ ...f, firstName: e.target.value }))} placeholder="First name" style={FIELD} autoFocus />
              </div>
              <div>
                <label style={LABEL}>Last name</label>
                <input value={addForm.lastName} onChange={e => setAddForm(f => ({ ...f, lastName: e.target.value }))} placeholder="Last name" style={FIELD} />
              </div>
            </div>
            <div>
              <label style={LABEL}>Phone</label>
              <input type="tel" value={addForm.phone} onChange={e => setAddForm(f => ({ ...f, phone: e.target.value }))} placeholder="Phone" style={FIELD} />
            </div>
            <div>
              <label style={LABEL}>Email</label>
              <input type="email" value={addForm.email} onChange={e => setAddForm(f => ({ ...f, email: e.target.value }))} placeholder="Email" style={FIELD} />
            </div>
            {addError && (
              <div role="alert" style={{ fontSize: 13, fontWeight: 600, color: RED, lineHeight: 1.4 }}>{addError}</div>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
