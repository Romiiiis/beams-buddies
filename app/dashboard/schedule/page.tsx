'use client'

import { useLinkParam, useLiveTick } from '@/lib/use-live'
import React, { useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { readCache, writeCache } from '@/lib/page-cache'
import { PageSkeleton } from '@/components/Skeleton'
import { StatStrip } from '@/components/StatStrip'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { useBusinessData } from '@/lib/business-context'
import { formatCapacity, getEquipmentLabel } from '@/lib/industry-config'
import { AppIcon } from '@/components/AppIcon'
import { nextServiceDate, daysUntilService, serviceBucket, timingText, formatDate } from '@/lib/service'
import { DataList, PersonCell, TitleCell, StatusPill } from '@/components/DataList'
import { Status } from '@/components/Status'
import { type ReminderSender, reminderSms } from '@/lib/reminder-email'
import { senderFrom } from '@/lib/automation-email'
import { SendReminderModal } from './SendReminderModal'
import { useIsMobile } from '@/lib/use-is-mobile'
import { useCachedStart } from '@/lib/use-cached-start'
import { SEND_DOMAIN } from '@/lib/brand'

const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const TEAL_LIGHT = '#EBFAF7'
const RED = '#B91C1C'
const TEXT = '#0B1220'
const TEXT2 = '#1F2937'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const BG = '#FAFAFA'
const WHITE = '#FFFFFF'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

const TYPE = {
  label: {
    fontSize: '10px',
    fontWeight: 800,
    letterSpacing: '0.08em' as const,
    textTransform: 'uppercase' as const,
    color: TEXT3,
  },
  bodySm: {
    fontSize: '11px',
    fontWeight: 500,
    color: TEXT3,
    lineHeight: 1.45,
  },
  titleSm: {
    fontSize: '12px',
    fontWeight: 800,
    color: TEXT,
    lineHeight: 1.3,
  },
}

// The timing line is dark text; only an overdue service turns red
const URGENCY_STYLES = {
  overdue: { valColor: '#B42318' },
  due_soon: { valColor: TEXT },
  good: { valColor: TEXT },
}

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'due_soon', label: 'Due soon' },
  { key: 'good', label: 'On track' },
]

function IconMail({ size = 14 }: { size?: number }) {
  return <AppIcon name="mail" size={size} />
}

function IconSms({ size = 14 }: { size?: number }) {
  return <AppIcon name="sms" size={size} />
}


/**
 * Email / SMS buttons for a service reminder.
 * Email opens a preview of the formatted reminder (design C) that Jobuls sends itself (Resend),
 * so it's ready to send on any device. SMS opens the phone's messages app with a short text.
 */
function ReminderButtons({ job, sender, compact, onEmail }: { job: any; sender: ReminderSender; compact?: boolean; onEmail: (job: any) => void }) {
  const sms = reminderSms(job, sender)
  const email = String(job.customers?.email || '').trim()
  const phone = String(job.customers?.phone || '').replace(/[^\d+]/g, '')
  const hasEmail = Boolean(email)
  const smsHref = phone ? `sms:${phone}?&body=${encodeURIComponent(sms)}` : null

  function openEmail(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (hasEmail) onEmail(job)
  }

  const base: React.CSSProperties = {
    height: compact ? 30 : 34,
    width: compact ? undefined : 86,
    padding: compact ? '0 10px' : 0,
    borderRadius: 8,
    fontSize: compact ? 11 : 12,
    fontWeight: 700,
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: compact ? 5 : 6,
    textDecoration: 'none',
    boxSizing: 'border-box',
    whiteSpace: 'nowrap',
  }
  const emailStyle: React.CSSProperties = { ...base, border: `1px solid ${BORDER}`, background: WHITE, color: TEXT2 }
  const smsStyle: React.CSSProperties = { ...base, border: 'none', background: TEAL, color: WHITE }
  const off: React.CSSProperties = { opacity: 0.4, cursor: 'not-allowed' }
  const size = compact ? 12 : 13

  return (
    <>
      {hasEmail ? (
        <button type="button" style={{ ...emailStyle, cursor: 'pointer' }} onClick={openEmail}>
          <IconMail size={size} /> Email
        </button>
      ) : (
        <span style={{ ...emailStyle, ...off }} title="No email saved for this customer">
          <IconMail size={size} /> Email
        </span>
      )}
      {smsHref ? (
        <a href={smsHref} style={smsStyle} onClick={e => e.stopPropagation()}>
          <IconSms size={size} /> SMS
        </a>
      ) : (
        <span style={{ ...smsStyle, ...off }} title="No phone number saved for this customer">
          <IconSms size={size} /> SMS
        </span>
      )}
    </>
  )
}

export default function SchedulePage() {
  const router = useRouter()
  const isMobile = useIsMobile()
  const { business } = useBusinessData()
  const [jobs, setJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [sender, setSender] = useState<ReminderSender>({ name: '', phone: '', email: '' })
  const [notice, setNotice] = useState<string | null>(null)
  const [emailJob, setEmailJob] = useState<any | null>(null)
  const [fromDomain, setFromDomain] = useState(SEND_DOMAIN)

  // After Jobuls sends a reminder: remember when, and confirm it to the user
  function handleReminderSent(jobId: string, sentAt: string, to: string) {
    setJobs(prev => prev.map(j => (j.id === jobId ? { ...j, last_reminder_at: sentAt } : j)))
    setEmailJob(null)
    showNotice(`Reminder sent to ${to}`)
  }

  // Brief "reminder copied, paste it" message after the Email button
  function showNotice(msg: string) {
    setNotice(msg)
    window.setTimeout(() => setNotice(current => (current === msg ? null : current)), 9000)
  }

  const uid = useRef('')

  useCachedStart<any>('schedule', cached => {
    setJobs(cached.jobs)
    setSender(cached.sender)
    setFromDomain(cached.fromDomain)
    setLoading(false)
  })

  useEffect(() => {

    if (!loading && uid.current) writeCache('schedule', uid.current, { jobs, sender, fromDomain })

  }, [loading, jobs, sender, fromDomain])


  const live = useLiveTick(['jobs', 'customers'])
  useLinkParam('filter', jobs, value => {
    setFilter(value)
    return true
  })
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

      const cached = readCache<any>('schedule', session.user.id)

      if (cached) {

        setJobs(cached.jobs)

        setSender(cached.sender)

        setFromDomain(cached.fromDomain)

        setLoading(false)

      }

      const { data: userData } = await getUserRow(session.user.id)

      if (!userData) {
        setLoading(false)
        return
      }

      const [{ data, error }, { data: biz }] = await Promise.all([
        supabase
          .from('jobs')
          .select('*, customers(first_name, last_name, email, phone, address, suburb), customer_sites(address, suburb)')
          .eq('business_id', userData.business_id)
          .order('next_service_date', { ascending: true }),
        // Business contact details for the reminder signature
        supabase.from('businesses').select('name, phone, email, logo_url, email_domain, email_domain_verified').eq('id', userData.business_id).single(),
      ])

      if (error) {
        setLoading(false)
        return
      }

      setJobs(data || [])
      if (biz) {
        const emailSender = senderFrom(biz)
        setSender({ name: emailSender.name || '', phone: emailSender.phone || '', email: emailSender.email || '', logoUrl: emailSender.logoUrl })
      }
      if (biz) setFromDomain(biz.email_domain_verified && biz.email_domain ? String(biz.email_domain).toLowerCase() : SEND_DOMAIN)
      setLoading(false)
    }

    load()
  }, [router, live])

  function getUrgency(job: any) {
    const t = timingText(job)
    const key = t.bucket === 'overdue' ? 'overdue' : t.bucket === 'due_soon' ? 'due_soon' : 'good'
    return { status: key as 'overdue' | 'due_soon' | 'good', ...URGENCY_STYLES[key], sub: t.headline, dateLabel: t.sub }
  }

  const counts = useMemo(
    () => ({
      all: jobs.length,
      overdue: jobs.filter(j => serviceBucket(j) === 'overdue').length,
      due_soon: jobs.filter(j => serviceBucket(j) === 'due_soon').length,
      good: jobs.filter(j => serviceBucket(j) === 'on_track').length,
    }),
    [jobs]
  )

  const filtered = useMemo(
    () =>
      jobs.filter(j => {
        if (filter === 'all') return true
        if (!nextServiceDate(j)) return false
        return getUrgency(j).status === filter
      }),
    [jobs, filter]
  )

  const overdueJobs = useMemo(() => jobs.filter(j => serviceBucket(j) === 'overdue'), [jobs])
  const dueSoonJobs = useMemo(() => jobs.filter(j => serviceBucket(j) === 'due_soon'), [jobs])

  const todayStr = new Date().toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const card: React.CSSProperties = {
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '14px',
    overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
  }

  const sideCard: React.CSSProperties = {
    ...card,
    padding: '16px',
  }

  const cardArrowBtn: React.CSSProperties = {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: TEXT3,
    padding: 0,
    display: 'flex',
    alignItems: 'center',
  }

  const btnOutline: React.CSSProperties = {
    height: '36px',
    padding: '0 14px',
    border: 'none',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 700,
    color: TEXT3,
    background: 'transparent',
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  }

  const btnTeal: React.CSSProperties = {
    height: '36px',
    padding: '0 14px',
    border: 'none',
    borderBottom: '2px solid #2AA198',
    borderRadius: 0,
    fontSize: '12px',
    fontWeight: 800,
    color: TEAL,
    background: 'transparent',
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '7px',
    whiteSpace: 'nowrap',
  }

  const btnMobileSm: React.CSSProperties = {
    height: '36px',
    padding: '0 12px',
    border: '1px solid #E8EDF2',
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
    gap: '5px',
    whiteSpace: 'nowrap',
    flex: 1,
  }

  const btnMobileTeal: React.CSSProperties = {
    ...btnMobileSm,
    background: TEAL,
    border: `1px solid ${TEAL}`,
    color: WHITE,
  }

  const statChips = [
    {
      label: 'Scheduled jobs',
      value: counts.all,
      sub: 'With service tracking',
      onClick: () => setFilter('all'),
    },
    {
      label: 'Overdue',
      value: counts.overdue,
      sub: counts.overdue > 0 ? 'Need attention' : 'All clear',
      onClick: () => setFilter('overdue'),
    },
    {
      label: 'Due soon',
      value: counts.due_soon,
      sub: 'Within 30 days',
      onClick: () => setFilter('due_soon'),
    },
    {
      label: 'On track',
      value: counts.good,
      sub: 'More than 30 days',
      onClick: () => setFilter('good'),
    },
  ]

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="list" label="Loading schedule" />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: BG }}>
        <div
          style={{
            background: BG,
            borderBottom: `1px solid ${BORDER}`,
            padding: isMobile ? '14px 14px 12px' : '16px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <h1 style={{ fontSize: isMobile ? '20px' : '22px', fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>
            Service schedule
          </h1>
          <HeaderToolbar isMobile={isMobile} items={[
            { label: 'Customers', icon: <AppIcon name="customers" size={15} />, onClick: () => router.push('/dashboard/customers') },
            { label: 'Add job', icon: <AppIcon name="add" size={15} />, tone: 'primary', onClick: () => router.push('/dashboard/jobs/add') },
          ]} />
        </div>

        <div className="page-content"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '12px' : '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : '48px',
            background: BG,
          }}
        >
          <StatStrip items={statChips} isMobile={isMobile} />

          <div style={{ padding: isMobile ? '0 12px' : 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {overdueJobs.length > 0 && (
              <div style={{ background: WHITE, border: `1px solid ${BORDER}`, borderRadius: '14px', display: 'flex', alignItems: 'center', padding: '10px 16px', gap: '10px' }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <Status label={`${overdueJobs.length} overdue service${overdueJobs.length > 1 ? 's' : ''}`} tone="danger" strong />
                </span>
                <HeaderToolbar size="sm" items={[{ label: 'View all', onClick: () => setFilter('overdue') }]} />
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr)',
                gap: '14px',
                alignItems: 'start',
              }}
            >
              <DataList<any>
                title="Scheduled services"
                isMobile={isMobile}
                rows={filtered}
                rowKey={job => job.id}
                loading={loading}
                loadingText="Loading..."
                emptyText="No services in this category."
                onRowClick={job => router.push(`/dashboard/customers/${job.customer_id}`)}
                tabs={FILTER_TABS.map(t => ({
                  value: t.key,
                  label: t.label,
                  count: t.key === 'all' ? counts.all : t.key === 'overdue' ? counts.overdue : t.key === 'due_soon' ? counts.due_soon : counts.good,
                }))}
                activeTab={filter}
                onTabChange={setFilter}
                renderMobile={job => {
                  const u = nextServiceDate(job) ? getUrgency(job) : null
                  const name = `${job.customers?.first_name || ''} ${job.customers?.last_name || ''}`.trim() || 'Unknown customer'
                  const what = [job.brand ? `${job.brand} ${formatCapacity(job.capacity_kw, business?.industry)}`.trim() : '', job.equipment_type ? getEquipmentLabel(job.equipment_type) : ''].filter(Boolean).join(' · ')
                  return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, letterSpacing: '-0.02em', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: TEXT3, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[what, job.customers?.suburb].filter(Boolean).join(' · ') || '-'}</div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: u?.valColor || TEXT3, marginTop: 6 }}>{u?.sub || 'No date set'}</div>
                        {u?.dateLabel && <div style={{ fontSize: 12, fontWeight: 600, color: TEXT3, marginTop: 1 }}>{u.dateLabel}</div>}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                        <ReminderButtons job={job} sender={{ ...sender, name: sender.name || business?.name || "" }} onEmail={setEmailJob} />
                      </div>
                    </div>
                  )
                }}
                columns={[
                  {
                    key: 'customer',
                    label: 'Customer',
                    width: 'minmax(0,1.5fr)',
                    render: job => (
                      <PersonCell
                        name={`${job.customers?.first_name || ''} ${job.customers?.last_name || ''}`.trim() || 'Unknown customer'}
                        sub={[job.customers?.suburb || '-', job.customers?.email || job.customers?.phone].filter(Boolean).join(' · ')}
                      />
                    ),
                  },
                  {
                    key: 'job',
                    label: 'Job',
                    width: 'minmax(0,1.1fr)',
                    hideOnMobile: true,
                    render: job => (
                      <TitleCell
                        title={`${job.brand || '-'} ${formatCapacity(job.capacity_kw, business?.industry)}`.trim()}
                        sub={job.equipment_type ? getEquipmentLabel(job.equipment_type) : 'No type set'}
                      />
                    ),
                  },
                  {
                    key: 'timing',
                    label: 'Service timing',
                    width: 'minmax(0,1fr)',
                    mobileLabel: 'Timing',
                    render: job => {
                      const u = nextServiceDate(job) ? getUrgency(job) : null
                      return (
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 800, color: u?.valColor || TEXT3, whiteSpace: 'nowrap' }}>{u?.sub || 'No date set'}</div>
                          <div style={{ fontSize: 12, fontWeight: 600, color: TEXT3, marginTop: 2, whiteSpace: 'nowrap' }}>{u?.dateLabel || '-'}</div>
                        </div>
                      )
                    },
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    width: '110px',
                    mobileHeader: true,
                    render: job => {
                      const u = nextServiceDate(job) ? getUrgency(job) : null
                      if (!u) return <StatusPill label="No date" tone="neutral" />
                      return <StatusPill label={u.status === 'overdue' ? 'Overdue' : u.status === 'due_soon' ? 'Due soon' : 'On track'} tone={u.status === 'overdue' ? 'danger' : u.status === 'due_soon' ? 'warn' : 'success'} />
                    },
                  },
                  {
                    key: 'actions',
                    label: 'Actions',
                    width: '160px',
                    align: 'right',
                    mobileFull: true,
                    render: job => (
                      <div style={{ display: 'inline-flex', gap: '6px' }} onClick={e => e.stopPropagation()}>
                        <ReminderButtons job={job} sender={{ ...sender, name: sender.name || business?.name || "" }} compact onEmail={setEmailJob} />
                      </div>
                    ),
                  },
                ]}
              />

            </div>
          </div>
        </div>
      </div>
      {emailJob && (
        <SendReminderModal
          job={emailJob}
          sender={{ ...sender, name: sender.name || business?.name || "" }}
          isMobile={isMobile}
          onClose={() => setEmailJob(null)}
          onSent={handleReminderSent}
          onNotice={showNotice}
          fromAddress={`reminders@${fromDomain}`}
        />
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            left: "50%",
            transform: "translateX(-50%)",
            bottom: isMobile ? "calc(var(--tabbar-h) + 18px)" : "28px",
            zIndex: 400,
            width: "max-content",
            maxWidth: "calc(100vw - 32px)",
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "12px 12px 12px 16px",
            background: TEXT,
            color: WHITE,
            borderRadius: 12,
            boxShadow: "0 8px 24px rgba(15,23,42,0.18)",
            fontFamily: FONT,
            fontSize: 13,
            fontWeight: 600,
            lineHeight: 1.4,
          }}
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
            style={{ flexShrink: 0, width: 26, height: 26, border: "none", borderRadius: 7, background: "rgba(255,255,255,0.12)", color: WHITE, fontSize: 15, lineHeight: 1, cursor: "pointer" }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  )
}
