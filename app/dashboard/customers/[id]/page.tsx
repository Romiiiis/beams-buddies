'use client'

import { CustomerHistory, type HistoryInvoice, type HistoryQuote, type HistoryVisit } from '@/components/CustomerHistory'
import { MarkServicedModal } from '@/components/MarkServicedModal'
import { useLiveTick } from '@/lib/use-live'
import { removeFilesForVisits } from '@/lib/photo-client'
import React, { useEffect, useMemo, useRef, useState, use } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { PageSkeleton } from '@/components/Skeleton'
import { StatStrip } from '@/components/StatStrip'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { ContactDrawer } from '@/components/ContactDrawer'
import { CustomerEmails } from '@/components/CustomerEmails'
import { useBusinessData } from '@/lib/business-context'
import { can } from '@/lib/team-access'
import { intervalOptions } from '@/lib/industry-automation'
import { getIndustry, getEquipmentLabel, formatCapacity } from '@/lib/industry-config'
import { AppIcon } from '@/components/AppIcon'
import { Select } from '@/components/Select'
import { ConfirmDialog, Toast } from '@/components/forms'
import { FIELD, FIELD_TEXTAREA, LABEL } from '@/components/forms'
import { PropertyModal } from './PropertyModal'
import { TagEditor, TagList, cleanTags } from '@/components/TagEditor'
import { Status, type StatusTone } from '@/components/Status'
import { customerAddress, type Site } from '@/lib/schedule'
import { useIsMobile } from '@/lib/use-is-mobile'
import { money } from '@/lib/format'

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
  body: {
    fontSize: '12px',
    fontWeight: 500,
    color: TEXT2,
    lineHeight: 1.5,
  },
  titleSm: {
    fontSize: '12px',
    fontWeight: 800,
    color: TEXT,
    lineHeight: 1.3,
  },
  title: {
    fontSize: '13px',
    fontWeight: 700,
    color: TEXT2,
    lineHeight: 1.35,
  },
  valueLg: {
    fontSize: '28px',
    fontWeight: 900,
    letterSpacing: '-0.05em' as const,
    lineHeight: 1,
    color: TEXT,
  },
}

function parseDateLocal(raw: string | null | undefined): Date | null {
  if (!raw) return null
  const s = String(raw).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function startOfDay(d: Date) {
  const c = new Date(d)
  c.setHours(0, 0, 0, 0)
  return c
}

function IconArrowLeft({ size = 15 }: { size?: number }) {
  return <AppIcon name="arrow-left" size={size} />
}

function IconPlus({ size = 13 }: { size?: number }) {
  return <AppIcon name="add" size={size} />
}

function IconEdit({ size = 15 }: { size?: number }) {
  return <AppIcon name="edit" size={size} />
}

function IconTrash({ size = 15 }: { size?: number }) {
  return <AppIcon name="trash" size={size} />
}

function IconMail({ size = 16 }: { size?: number }) {
  return <AppIcon name="mail" size={size} />
}

function IconPhone({ size = 16 }: { size?: number }) {
  return <AppIcon name="call" size={size} />
}

function IconMapPin({ size = 16 }: { size?: number }) {
  return <AppIcon name="location" size={size} />
}

function IconClock({ size = 16 }: { size?: number }) {
  return <AppIcon name="clock" size={size} />
}


const SERVICE_NAMES: Record<string, string> = { service: 'Service', annual_clean: 'Annual clean', filter_check: 'Filter check', repair: 'Repair', warranty_claim: 'Warranty claim', other: 'Other' }
const serviceName = (type?: string | null) => SERVICE_NAMES[type || ''] || 'Service'

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const isMobile = useIsMobile()
  const { business, trialEndsAt, access } = useBusinessData()
  const [isTester, setIsTester] = useState(false)
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setIsTester(String(data.session?.user?.email || '').trim().toLowerCase() === 'ramizarib@hotmail.com')) }, [])
  const canEmail = (isTester || (!!trialEndsAt && new Date(trialEndsAt).getTime() > Date.now())) && can(access, 'messaging')
  const industryConfig = getIndustry(business?.industry)

  const [customer, setCustomer] = useState<any>(null)
  const [jobs, setJobs] = useState<any[]>([])
  const [reviewClicks, setReviewClicks] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [editingCustomer, setEditingCustomer] = useState(false)
  const [editingJobId, setEditingJobId] = useState<string | null>(null)
  const [customerForm, setCustomerForm] = useState<any>({})
  const [jobForms, setJobForms] = useState<Record<string, any>>({})
  const [showContact, setShowContact] = useState(false)
  const [sites, setSites] = useState<Site[]>([])
  const [editingSite, setEditingSite] = useState<Site | null>(null)
  const [addingSite, setAddingSite] = useState(false)
  const [history, setHistory] = useState<{ visits: HistoryVisit[]; invoices: HistoryInvoice[]; quotes: HistoryQuote[] }>({ visits: [], invoices: [], quotes: [] })
  const [servicing, setServicing] = useState<any>(null)
  const [removingService, setRemovingService] = useState<{ id: string; jobId: string } | null>(null)
  const [editingService, setEditingService] = useState<{ job: any; record: any } | null>(null)
  const [serviceBusy, setServiceBusy] = useState(false)
  const editingRef = useRef<{ customer: boolean; jobId: string | null }>({ customer: false, jobId: null })
  useEffect(() => {
    editingRef.current = { customer: editingCustomer, jobId: editingJobId }
  }, [editingCustomer, editingJobId])

  const live = useLiveTick(['customers', 'jobs', 'review_clicks', 'job_visits', 'invoices', 'quotes'])
  useEffect(() => {
    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        router.push('/login')
        return
      }

      const [customerRes, jobsRes, clicksRes, sitesRes, visitsRes, invoicesRes, quotesRes] = await Promise.all([
        supabase.from('customers').select('*').eq('id', id).single(),
        supabase.from('jobs').select('*, service_records(*)').eq('customer_id', id).order('created_at', { ascending: false }),
        supabase.from('review_clicks').select('*').eq('customer_id', id).order('clicked_at', { ascending: false }),
        supabase.from('customer_sites').select('id, customer_id, label, address, suburb, state, postcode, notes').eq('customer_id', id).order('created_at'),
        supabase.from('job_visits').select('id, title, status, start_at, end_at, staff_members!job_visits_staff_id_fkey(name)').eq('customer_id', id).order('start_at', { ascending: false }).limit(100),
        supabase.from('invoices').select('id, job_id, invoice_number, status, total, amount_paid, due_date, created_at').eq('customer_id', id).order('created_at', { ascending: false }),
        supabase.from('quotes').select('id, quote_number, status, total, valid_until, created_at').eq('customer_id', id).order('created_at', { ascending: false }),
      ])

      // A refresh that fails leaves what is already on screen
      if (live && [customerRes, jobsRes, clicksRes, sitesRes, visitsRes, invoicesRes, quotesRes].some(r => r.error)) return

      setCustomer(customerRes.data)
      setJobs(jobsRes.data || [])
      setSites((sitesRes.data as Site[]) || [])

      // Anything being typed into an edit form is left alone
      setCustomerForm((current: any) => (editingRef.current.customer ? current : customerRes.data))
      setJobForms(current => {
        const forms: Record<string, any> = {}
        for (const job of jobsRes.data || []) {
          forms[job.id] = job.id === editingRef.current.jobId && current[job.id] ? current[job.id] : { ...job }
        }
        return forms
      })

      setReviewClicks(clicksRes.data || [])
      setHistory({
        visits: (visitsRes.data as unknown as HistoryVisit[]) || [],
        invoices: (invoicesRes.data as HistoryInvoice[]) || [],
        quotes: (quotesRes.data as HistoryQuote[]) || [],
      })
      setLoading(false)
    }

    load()
  }, [id, router, live])

  async function saveCustomer() {
    setSaving(true)
    setSaveError('')

    const { error } = await supabase
      .from('customers')
      .update({
        first_name: customerForm.first_name,
        last_name: customerForm.last_name,
        email: customerForm.email,
        phone: customerForm.phone,
        address: customerForm.address,
        suburb: customerForm.suburb,
        postcode: customerForm.postcode,
        notes: customerForm.notes,
        tags: cleanTags(customerForm.tags || []),
      })
      .eq('id', id)

    if (error) {
      // Stay in edit mode with everything typed, so nothing is lost
      setSaving(false)
      setSaveError('The changes could not be saved. Please try again.')
      return
    }

    setCustomer({ ...customerForm, tags: cleanTags(customerForm.tags || []) })
    setEditingCustomer(false)
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  async function saveJob(jobId: string) {
    setSaving(true)
    const f = jobForms[jobId]
    setSaveError('')

    const { data: stored, error } = await supabase
      .from('jobs')
      .update({
        brand: f.brand,
        model: f.model,
        capacity_kw: f.capacity_kw ? parseFloat(f.capacity_kw) : null,
        equipment_type: f.equipment_type,
        serial_number: f.serial_number,
        install_location: f.install_location,
        install_date: f.install_date,
        warranty_expiry: f.warranty_expiry || null,
        service_interval_months: parseInt(f.service_interval_months),
        reminder_lead_days: parseInt(f.reminder_lead_days),
        notes: f.notes,
        site_id: f.site_id || null,
      })
      .eq('id', jobId)
      .select('next_service_date')
      .single()

    if (error) {
      setSaving(false)
      setSaveError('The changes could not be saved. Please try again.')
      return
    }

    setJobs(prev => prev.map(j => (j.id === jobId ? { ...j, ...f, next_service_date: stored?.next_service_date ?? j.next_service_date, service_records: j.service_records } : j)))
    setEditingJobId(null)
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  /** One job's history and next date again, after a service is added or removed. */
  async function reloadJob(jobId: string) {
    const { data } = await supabase.from('jobs').select('*, service_records(*)').eq('id', jobId).single()
    if (!data) return
    setJobs(prev => prev.map(j => (j.id === jobId ? data : j)))
    setJobForms(prev => (editingRef.current.jobId === jobId ? prev : { ...prev, [jobId]: { ...data } }))
  }

  async function removeService() {
    if (!removingService) return
    setServiceBusy(true)
    const { error } = await supabase.from('service_records').delete().eq('id', removingService.id)
    setServiceBusy(false)
    if (error) {
      setRemovingService(null)
      setSaveError('That service could not be removed. Please try again.')
      return
    }
    await reloadJob(removingService.jobId)
    setRemovingService(null)
  }

  async function deleteCustomer() {
    setDeleting(true)
    setDeleteError('')

    try {
      const { data: jobData, error: jobFetchError } = await supabase.from('jobs').select('id').eq('customer_id', id)
      if (jobFetchError) throw new Error(`Fetch jobs: ${jobFetchError.message}`)

      const jobIds = jobData?.map(j => j.id) || []

      if (jobIds.length > 0) {
        const { error: srError } = await supabase.from('service_records').delete().in('job_id', jobIds)
        if (srError) throw new Error(`Delete service_records: ${srError.message}`)

        const { error: rcJobError } = await supabase.from('review_clicks').delete().in('job_id', jobIds)
        if (rcJobError) throw new Error(`Delete review_clicks by job: ${rcJobError.message}`)
      }

      const { error: rcError } = await supabase.from('review_clicks').delete().eq('customer_id', id)
      if (rcError) throw new Error(`Delete review_clicks by customer: ${rcError.message}`)

      // Visits still to happen would be left on the calendar with nobody attached
      const { data: openVisits, error: visitFetchError } = await supabase.from('job_visits').select('id').eq('customer_id', id).neq('status', 'completed')
      if (visitFetchError) throw new Error(`Fetch visits: ${visitFetchError.message}`)
      const visitIds = (openVisits || []).map(v => v.id)
      if (visitIds.length > 0) {
        await removeFilesForVisits(visitIds)
        const { error: visitError } = await supabase.from('job_visits').delete().in('id', visitIds)
        if (visitError) throw new Error(`Delete visits: ${visitError.message}`)
      }

      const { error: invError } = await supabase.from('invoices').delete().eq('customer_id', id)
      if (invError) throw new Error(`Delete invoices: ${invError.message}`)

      const { error: quoteError } = await supabase.from('quotes').delete().eq('customer_id', id)
      if (quoteError) throw new Error(`Delete quotes: ${quoteError.message}`)

      const { error: jobsError } = await supabase.from('jobs').delete().eq('customer_id', id)
      if (jobsError) throw new Error(`Delete jobs: ${jobsError.message}`)

      const { error: customerError } = await supabase.from('customers').delete().eq('id', id)
      if (customerError) throw new Error(`Delete: ${customerError.message}`)

      router.push('/dashboard/customers')
    } catch (err: any) {
      console.error('Delete failed:', err.message)
      setDeleteError(err.message)
      setDeleting(false)
    }
  }

  function setJobField(jobId: string, field: string, value: any) {
    setJobForms(prev => ({ ...prev, [jobId]: { ...prev[jobId], [field]: value } }))
  }

  function getDays(d: string) {
    const target = parseDateLocal(d)
    if (!target) return 0
    return Math.floor((startOfDay(target).getTime() - startOfDay(new Date()).getTime()) / 86400000)
  }

  function statusPill(nextServiceDate: string | null): { label: string; tone: StatusTone } {
    if (!nextServiceDate) return { label: 'No date', tone: 'muted' }
    const days = getDays(nextServiceDate)
    if (days < 0) return { label: 'Overdue', tone: 'danger' }
    if (days <= 30) return { label: 'Due soon', tone: 'warn' }
    return { label: 'On track', tone: 'success' }
  }

  const totalServiceRecords = useMemo(() => {
    return jobs.reduce((s, j) => s + (j.service_records?.length || 0), 0)
  }, [jobs])

  const uniquePlatforms = [...new Set(reviewClicks.map(r => r.platform))]

  const stats = useMemo(() => {
    const overdue = jobs.filter(j => statusPill(j.next_service_date).label === 'Overdue').length
    const dueSoon = jobs.filter(j => statusPill(j.next_service_date).label === 'Due soon').length
    const scheduled = jobs.filter(j => statusPill(j.next_service_date).label === 'On track').length
    return {
      jobs: jobs.length,
      serviceRecords: totalServiceRecords,
      reviewClicks: reviewClicks.length,
      dueSoon,
      overdue,
      scheduled,
    }
  }, [jobs, totalServiceRecords, reviewClicks])

  const reviewRate = stats.jobs > 0 ? Math.round((stats.reviewClicks / stats.jobs) * 100) : 0

  const todayStr = new Date().toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const siteById = useMemo(() => new Map(sites.map(s => [s.id, s])), [sites])

  const card: React.CSSProperties = {
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '14px',
    overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
  }

  const inputStyle: React.CSSProperties = FIELD

  const textareaStyle: React.CSSProperties = FIELD_TEXTAREA

  const labelStyle: React.CSSProperties = LABEL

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

  const scrollTo = (anchor: string) => document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const statChips = [
    {
      label: 'Jobs',
      value: stats.jobs.toLocaleString('en-AU'),
      sub: 'Tracked on this customer',
      onClick: () => scrollTo('customer-jobs'),
    },
    {
      label: 'Services done',
      value: stats.serviceRecords.toLocaleString('en-AU'),
      sub: 'On record',
      onClick: () => scrollTo('customer-jobs'),
    },
    {
      label: stats.overdue > 0 ? 'Overdue' : 'Due soon',
      value: (stats.overdue > 0 ? stats.overdue : stats.dueSoon).toLocaleString('en-AU'),
      sub: stats.overdue > 0 ? `${stats.dueSoon} more due soon` : 'Within 30 days',
      onClick: () => scrollTo('customer-jobs'),
    },
    {
      label: 'Review clicks',
      value: stats.reviewClicks.toLocaleString('en-AU'),
      sub: uniquePlatforms.length > 0 ? `${uniquePlatforms.length} platform${uniquePlatforms.length === 1 ? '' : 's'}` : 'No activity',
      onClick: () => scrollTo('customer-reviews'),
    },
  ]


  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="detail" label="Loading customer" />
      </div>
    )
  }

  if (!customer) return null

  return (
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
          <div style={{ minWidth: 0 }}>
            <button
              onClick={() => router.push('/dashboard/customers')}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                margin: 0,
                color: TEXT3,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: FONT,
                minHeight: isMobile ? 36 : 24,
                marginBottom: isMobile ? '-4px' : '2px',
              }}
            >
              <IconArrowLeft size={12} />
              Customers
            </button>
            <h1 style={{ fontSize: isMobile ? '20px' : '22px', fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {customer.first_name} {customer.last_name}
            </h1>
          </div>

          <HeaderToolbar
            isMobile={isMobile}
            items={[
              // Phones show the secondary actions in the row below the header
              ...(!isMobile
                ? [
                    { label: 'Contact', icon: <IconPhone size={15} />, onClick: () => setShowContact(true) },
                    ...(canEmail && customer.email ? [{ label: 'Email', icon: <IconMail size={15} />, onClick: () => router.push(`/dashboard/inbox?new=${customer.id}`) }] : []),
                    { label: 'Edit customer', icon: <IconEdit size={15} />, onClick: () => setEditingCustomer(true) },
                    ...(access ? [] : [{ label: 'Delete', icon: <IconTrash size={15} />, tone: 'danger' as const, onClick: () => setShowDeleteConfirm(true) }]),
                  ]
                : []),
              { label: 'Add job', icon: <IconPlus size={15} />, tone: 'primary' as const, onClick: () => router.push(`/dashboard/jobs/add?customer_id=${customer.id}`) },
            ]}
          />
        </div>

        {/* Mobile action buttons row */}
        {isMobile && (
          <div style={{ padding: '10px 14px', borderBottom: `1px solid ${BORDER}`, display: 'flex', gap: '8px', background: BG }}>
            <button onClick={() => setShowContact(true)} style={{ ...btnOutline, flex: 1 }}>
              <IconPhone size={12} /> Contact
            </button>
            {canEmail && customer.email && (
              <button onClick={() => router.push(`/dashboard/inbox?new=${customer.id}`)} style={{ ...btnOutline, flex: 1 }}>
                <IconMail size={12} /> Email
              </button>
            )}
            <button onClick={() => setEditingCustomer(true)} style={{ ...btnOutline, flex: 1 }}>
              <IconEdit size={12} /> Edit
            </button>
            {!access && (
              <button onClick={() => setShowDeleteConfirm(true)} style={{ ...btnOutline, flex: 1, color: RED }}>
                <IconTrash size={12} /> Delete
              </button>
            )}
          </div>
        )}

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

          {saveError && <Toast message={saveError} tone="error" onClose={() => setSaveError('')} />}

          {saved && (
            <div
              style={{
                background: WHITE,
                border: `1px solid ${BORDER}`,
                borderRadius: '12px',
                padding: '12px 14px',
                color: TEAL_DARK,
                fontSize: '12px',
                fontWeight: 700,
                boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
              }}
            >
              Changes saved successfully.
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Customer profile card */}
            <div style={card}>
              <div
                style={{
                  padding: '13px 18px',
                  borderBottom: `1px solid ${BORDER}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 800, color: TEXT }}>Customer profile</span>
              </div>

              {!editingCustomer ? (
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr' }}>
                  {[
                    { label: 'Email', value: customer.email || '-', icon: <IconMail size={15} /> },
                    { label: 'Phone', value: customer.phone || '-', icon: <IconPhone size={15} /> },
                    { label: 'Address', value: customer.address || '-', icon: <IconMapPin size={15} /> },
                    { label: 'Suburb', value: customer.suburb || '-', icon: <IconMapPin size={15} /> },
                    { label: 'Postcode', value: customer.postcode || '-', icon: <IconMapPin size={15} /> },
                    {
                      label: 'Customer since',
                      value: customer.created_at ? new Date(customer.created_at).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' }) : '-',
                      icon: <IconClock size={15} />,
                    },
                  ].map((row, index) => (
                    <div
                      key={row.label}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '14px 18px',
                        borderBottom: index >= 4 && isMobile ? 'none' : `1px solid ${BORDER}`,
                        borderRight: !isMobile && index % 2 === 0 ? `1px solid ${BORDER}` : 'none',
                      }}
                    >
                      <div style={{ color: TEXT3, marginTop: '1px', flexShrink: 0 }}>{row.icon}</div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ ...TYPE.label, marginBottom: '4px' }}>{row.label}</div>
                        <div style={{ ...TYPE.body, wordBreak: 'break-word' }}>{row.value}</div>
                      </div>
                    </div>
                  ))}

                  <div style={{ padding: '14px 18px', gridColumn: '1 / -1', borderBottom: `1px solid ${BORDER}` }}>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>Tags</div>
                    <TagList tags={customer.tags} />
                  </div>

                  <div style={{ padding: '14px 18px', gridColumn: '1 / -1' }}>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>Notes</div>
                    <div style={TYPE.body}>{customer.notes || '-'}</div>
                  </div>
                </div>
              ) : (
                <div style={{ padding: '18px', display: 'grid', gap: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={labelStyle}>First name</label>
                      <input style={inputStyle} value={customerForm.first_name || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, first_name: e.target.value }))} />
                    </div>
                    <div>
                      <label style={labelStyle}>Last name</label>
                      <input style={inputStyle} value={customerForm.last_name || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, last_name: e.target.value }))} />
                    </div>
                  </div>

                  <div>
                    <label style={labelStyle}>Email</label>
                    <input style={inputStyle} value={customerForm.email || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, email: e.target.value }))} />
                  </div>

                  <div>
                    <label style={labelStyle}>Phone</label>
                    <input style={inputStyle} value={customerForm.phone || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, phone: e.target.value }))} />
                  </div>

                  <div>
                    <label style={labelStyle}>Address</label>
                    <input style={inputStyle} value={customerForm.address || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, address: e.target.value }))} />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '8px' }}>
                    <div>
                      <label style={labelStyle}>Suburb</label>
                      <input style={inputStyle} value={customerForm.suburb || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, suburb: e.target.value }))} />
                    </div>
                    <div>
                      <label style={labelStyle}>Postcode</label>
                      <input style={inputStyle} value={customerForm.postcode || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, postcode: e.target.value }))} />
                    </div>
                  </div>

                  <div>
                    <label style={labelStyle}>Tags</label>
                    <TagEditor tags={customerForm.tags || []} onChange={tags => setCustomerForm((p: any) => ({ ...p, tags }))} inputStyle={inputStyle} />
                  </div>

                  <div>
                    <label style={labelStyle}>Notes</label>
                    <textarea style={textareaStyle} value={customerForm.notes || ''} onChange={e => setCustomerForm((p: any) => ({ ...p, notes: e.target.value }))} />
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => setEditingCustomer(false)}
                      style={{
                        flex: 1,
                        height: '38px',
                        borderRadius: '10px',
                        border: `1px solid ${BORDER}`,
                        background: WHITE,
                        color: TEXT2,
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: FONT,
                      }}
                    >
                      Cancel
                    </button>

                    <button
                      onClick={saveCustomer}
                      disabled={saving}
                      style={{
                        flex: 1,
                        height: '38px',
                        borderRadius: '10px',
                        border: 'none',
                        background: TEAL,
                        color: WHITE,
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        fontFamily: FONT,
                      }}
                    >
                      {saving ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Properties card: the customer's own address is the main one; extra ones are added here */}
            <div style={card}>
              <div style={{ padding: '13px 18px', borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ fontSize: '13px', fontWeight: 800, color: TEXT }}>Properties</span>
                <button type="button" onClick={() => setAddingSite(true)} style={{ ...btnOutline, height: 32 }}>
                  <IconPlus size={12} /> Add property
                </button>
              </div>

              <div style={{ display: 'grid' }}>
                <div style={{ padding: '14px 18px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ ...TYPE.title, fontSize: '14px', fontWeight: 850, color: TEXT, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      Main address
                      <span style={{ fontSize: 12, fontWeight: 600, color: TEXT3 }}>Main</span>
                    </div>
                    <div style={{ ...TYPE.bodySm, marginTop: 4, wordBreak: 'break-word' }}>{customerAddress(customer) || 'No address saved'}</div>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: TEXT3, whiteSpace: 'nowrap' }}>{jobs.filter(j => !j.site_id).length} unit{jobs.filter(j => !j.site_id).length === 1 ? '' : 's'}</div>
                </div>

                {sites.map(s => {
                  const units = jobs.filter(j => j.site_id === s.id).length
                  return (
                    <div key={s.id} style={{ padding: '14px 18px', borderTop: `1px solid ${BORDER}`, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ ...TYPE.title, fontSize: '14px', fontWeight: 850, color: TEXT, wordBreak: 'break-word' }}>{s.label}</div>
                        <div style={{ ...TYPE.bodySm, marginTop: 4, wordBreak: 'break-word' }}>{customerAddress(s)}</div>
                        {s.notes && <div style={{ ...TYPE.bodySm, marginTop: 4, wordBreak: 'break-word' }}>{s.notes}</div>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: TEXT3, whiteSpace: 'nowrap' }}>{units} unit{units === 1 ? '' : 's'}</span>
                        <button type="button" onClick={() => setEditingSite(s)} style={{ ...btnOutline, height: 32 }}>Edit</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Jobs card */}
            <div id="customer-jobs" style={card}>
              <div
                style={{
                  padding: '13px 18px',
                  borderBottom: `1px solid ${BORDER}`,
                  display: 'flex',
                  alignItems: isMobile ? 'stretch' : 'center',
                  justifyContent: 'space-between',
                  flexDirection: isMobile ? 'column' : 'row',
                  gap: '10px',
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 800, color: TEXT }}>Jobs &amp; equipment</span>

                <div
                  style={{
                    height: '34px',
                    borderRadius: '9px',
                    border: `1px solid ${BORDER}`,
                    background: '#F8FAFC',
                    color: TEXT2,
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '0 12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    fontFamily: FONT,
                    width: isMobile ? '100%' : undefined,
                  }}
                >
                  {jobs.length} job{jobs.length !== 1 ? 's' : ''}
                </div>
              </div>

              {jobs.length === 0 ? (
                <div
                  style={{
                    padding: '32px 18px',
                    textAlign: 'center',
                    color: TEXT3,
                    fontSize: '13px',
                  }}
                >
                  No jobs yet for this customer.
                </div>
              ) : (
                <div style={{ display: 'grid' }}>
                  {jobs.map((job, idx) => {
                    const s = statusPill(job.next_service_date)
                    const f = jobForms[job.id] || job
                    const isEditing = editingJobId === job.id

                    return (
                      <div key={job.id} style={{ borderBottom: idx === jobs.length - 1 ? 'none' : `1px solid ${BORDER}` }}>
                        <div
                          style={{
                            margin: isMobile ? '0' : '10px 12px',
                            padding: isMobile ? '14px 16px' : '14px 16px',
                            display: 'flex',
                            alignItems: isMobile ? 'flex-start' : 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            flexDirection: isMobile ? 'column' : 'row',
                            borderBottom: isMobile && !isEditing ? `1px solid ${BORDER}` : 'none',
                            border: isMobile ? 'none' : `1px solid ${BORDER}`,
                            borderRadius: isMobile ? '0' : '14px',
                            background: WHITE,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                            <div style={{ width: 4, alignSelf: 'stretch', minHeight: 46, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ ...TYPE.title, fontSize: '14px', fontWeight: 850, color: TEXT }}>
                                {getEquipmentLabel(job.equipment_type) || 'Job'}{job.capacity_kw ? ` · ${formatCapacity(job.capacity_kw, business?.industry)}` : ''}{job.brand ? ` · ${job.brand}` : ''}
                              </div>
                              {job.model && <div style={{ ...TYPE.bodySm, marginTop: '4px' }}>{industryConfig.fields.model.label}: {job.model}</div>}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: isMobile ? '100%' : undefined }}>
                            <Status label={s.label} tone={s.tone} />

                            {!isEditing && (
                              <button type="button" onClick={() => setServicing(job)} style={{ ...btnOutline, marginLeft: isMobile ? 'auto' : undefined }}>
                                Mark serviced
                              </button>
                            )}

                            {!isEditing && (
                              <button
                                onClick={() => setEditingJobId(job.id)}
                                style={{
                                  height: '34px',
                                  borderRadius: '9px',
                                  border: `1px solid ${BORDER}`,
                                  background: WHITE,
                                  color: TEXT2,
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  padding: '0 12px',
                                  cursor: 'pointer',
                                  fontFamily: FONT,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '7px',
                                }}
                              >
                                <IconEdit size={14} />
                                Edit
                              </button>
                            )}
                          </div>
                        </div>

                        {!isEditing ? (
                          <>
                            <div
                              style={{
                                padding: isMobile ? '14px 16px' : '4px 18px 14px',
                                display: 'grid',
                                gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(3, minmax(0,1fr))',
                                gap: '10px',
                              }}
                            >
                              {[
                                {
                                  label: 'Serial number',
                                  value: job.serial_number || '-',
                                  mono: true,
                                  icon: <AppIcon name="receipt" size={14} />,
                                },
                                {
                                  label: industryConfig.fields.installDate.label,
                                  value: job.install_date ? new Date(job.install_date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '-',
                                  icon: <AppIcon name="calendar-check" size={14} />,
                                },
                                {
                                  label: 'Next service',
                                  value: job.next_service_date ? new Date(job.next_service_date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '-',
                                  danger: job.next_service_date && getDays(job.next_service_date) < 0,
                                  icon: <AppIcon name="calendar-clock" size={14} />,
                                },
                                {
                                  label: 'Warranty expiry',
                                  value: job.warranty_expiry ? new Date(job.warranty_expiry).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '-',
                                  icon: <AppIcon name="shield" size={14} />,
                                },
                                {
                                  label: industryConfig.fields.installLocation.label,
                                  value: job.install_location || '-',
                                  icon: <IconMapPin size={14} />,
                                },
                                {
                                  label: 'Service interval',
                                  value: `Every ${job.service_interval_months} months`,
                                  icon: <AppIcon name="repeat" size={14} />,
                                },
                                ...(job.site_id && siteById.get(job.site_id)
                                  ? [{ label: 'Property', value: `${siteById.get(job.site_id)!.label} · ${customerAddress(siteById.get(job.site_id))}`, icon: <IconMapPin size={14} /> }]
                                  : []),
                              ].map(row => (
                                <div
                                  key={row.label}
                                  style={{
                                    borderRadius: '12px',
                                    border: `1px solid ${BORDER}`,
                                    background: '#FCFCFD',
                                    padding: '12px',
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '7px', color: TEXT3 }}>
                                    {row.icon}
                                    <div style={TYPE.label}>{row.label}</div>
                                  </div>
                                  <div
                                    style={{
                                      ...TYPE.body,
                                      fontWeight: 700,
                                      color: row.danger ? RED : TEXT,
                                      fontFamily: row.mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : FONT,
                                      wordBreak: 'break-word',
                                    }}
                                  >
                                    {row.value}
                                  </div>
                                </div>
                              ))}
                            </div>

                            {job.notes && (
                              <div style={{ padding: '0 18px 14px' }}>
                                <div
                                  style={{
                                    borderRadius: '12px',
                                    border: `1px solid ${BORDER}`,
                                    background: '#FCFCFD',
                                    padding: '12px',
                                  }}
                                >
                                  <div style={{ ...TYPE.label, marginBottom: '6px' }}>Notes</div>
                                  <div style={TYPE.body}>{job.notes}</div>
                                </div>
                              </div>
                            )}
                          </>
                        ) : (
                          <div style={{ padding: '18px', display: 'grid', gap: '10px', borderTop: `1px solid ${BORDER}` }}>
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '10px' }}>
                              <div>
                                <label style={labelStyle}>{industryConfig.fields.brand.label}</label>
                                <input style={inputStyle} value={f.brand || ''} onChange={e => setJobField(job.id, 'brand', e.target.value)} />
                              </div>
                              <div>
                                <label style={labelStyle}>{industryConfig.fields.model.label}</label>
                                <input style={inputStyle} value={f.model || ''} onChange={e => setJobField(job.id, 'model', e.target.value)} />
                              </div>
                              {industryConfig.fields.capacityKw.show && (
                                <div>
                                  <label style={labelStyle}>{industryConfig.fields.capacityKw.label}</label>
                                  <input style={inputStyle} value={f.capacity_kw || ''} onChange={e => setJobField(job.id, 'capacity_kw', e.target.value)} />
                                </div>
                              )}
                              <div>
                                <label style={labelStyle}>Type</label>
                                <Select style={inputStyle} value={f.equipment_type || ''} onChange={e => setJobField(job.id, 'equipment_type', e.target.value)}>
                                  {industryConfig.equipmentTypes.map(opt => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                  ))}
                                  {f.equipment_type && !industryConfig.equipmentTypes.some(opt => opt.value === f.equipment_type) && (
                                    <option value={f.equipment_type}>{getEquipmentLabel(f.equipment_type)}</option>
                                  )}
                                </Select>
                              </div>
                              <div>
                                <label style={labelStyle}>Serial number</label>
                                <input style={inputStyle} value={f.serial_number || ''} onChange={e => setJobField(job.id, 'serial_number', e.target.value)} />
                              </div>
                              <div>
                                <label style={labelStyle}>{industryConfig.fields.installLocation.label}</label>
                                <input style={inputStyle} value={f.install_location || ''} onChange={e => setJobField(job.id, 'install_location', e.target.value)} />
                              </div>
                              {sites.length > 0 && (
                                <div>
                                  <label style={labelStyle}>Property</label>
                                  <Select style={inputStyle} value={f.site_id || ''} onChange={e => setJobField(job.id, 'site_id', e.target.value)}>
                                    <option value="">Main address</option>
                                    {sites.map(s => (
                                      <option key={s.id} value={s.id}>{s.label}</option>
                                    ))}
                                  </Select>
                                </div>
                              )}
                              <div>
                                <label style={labelStyle}>{industryConfig.fields.installDate.label}</label>
                                <input type="date" className="jb-date" style={inputStyle} value={f.install_date?.slice(0, 10) || ''} onChange={e => setJobField(job.id, 'install_date', e.target.value)} />
                              </div>
                              <div>
                                <label style={labelStyle}>Warranty expiry</label>
                                <input type="date" className="jb-date" style={inputStyle} value={f.warranty_expiry?.slice(0, 10) || ''} onChange={e => setJobField(job.id, 'warranty_expiry', e.target.value)} />
                              </div>
                              <div>
                                <label style={labelStyle}>Service interval</label>
                                <Select style={inputStyle} value={f.service_interval_months || 12} onChange={e => setJobField(job.id, 'service_interval_months', e.target.value)}>
                                  {intervalOptions(f.service_interval_months || 12).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                </Select>
                              </div>
                              <div>
                                <label style={labelStyle}>Reminder</label>
                                <Select style={inputStyle} value={f.reminder_lead_days || 14} onChange={e => setJobField(job.id, 'reminder_lead_days', e.target.value)}>
                                  <option value="14">2 weeks before</option>
                                  <option value="28">4 weeks before</option>
                                  <option value="42">6 weeks before</option>
                                  <option value="56">8 weeks before</option>
                                </Select>
                              </div>
                            </div>

                            <div>
                              <label style={labelStyle}>Notes</label>
                              <textarea style={textareaStyle} value={f.notes || ''} onChange={e => setJobField(job.id, 'notes', e.target.value)} />
                            </div>

                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                onClick={() => setEditingJobId(null)}
                                style={{
                                  flex: 1,
                                  height: '38px',
                                  borderRadius: '10px',
                                  border: `1px solid ${BORDER}`,
                                  background: WHITE,
                                  color: TEXT2,
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  fontFamily: FONT,
                                }}
                              >
                                Cancel
                              </button>

                              <button
                                onClick={() => saveJob(job.id)}
                                disabled={saving}
                                style={{
                                  flex: 1,
                                  height: '38px',
                                  borderRadius: '10px',
                                  border: 'none',
                                  background: TEAL,
                                  color: WHITE,
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  fontFamily: FONT,
                                }}
                              >
                                {saving ? 'Saving...' : 'Save changes'}
                              </button>
                            </div>
                          </div>
                        )}

                        {job.service_records?.length > 0 && (
                          <div style={{ borderTop: `1px solid ${BORDER}`, background: '#FAFBFC' }}>
                            <div style={{ padding: '14px 18px 10px', ...TYPE.label }}>Service history</div>

                            <div style={{ display: 'grid' }}>
                              {[...job.service_records].sort((a: any, b: any) => String(b.service_date).localeCompare(String(a.service_date))).map((sr: any, srIndex: number) => (
                                <div
                                  key={sr.id}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'flex-start',
                                    gap: '12px',
                                    padding: '12px 18px',
                                    borderTop: srIndex === 0 ? 'none' : `1px solid ${BORDER}`,
                                    background: WHITE,
                                  }}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <div style={TYPE.titleSm}>{serviceName(sr.service_type)}</div>
                                    {sr.notes && <div style={{ ...TYPE.bodySm, marginTop: '4px' }}>{sr.notes}</div>}
                                  </div>

                                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                    <div style={TYPE.body}>
                                      {(parseDateLocal(sr.service_date) || new Date(sr.service_date)).toLocaleDateString('en-AU', {
                                        day: 'numeric',
                                        month: 'short',
                                        year: 'numeric',
                                      })}
                                    </div>
                                    {sr.cost ? <div style={{ ...TYPE.bodySm, marginTop: '4px' }}>{money(sr.cost)}</div> : null}
                                    {/* One entered by hand can be taken back; one from a visit follows that visit */}
                                    {!sr.visit_id && (
                                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 14 }}>
                                        <button type="button" onClick={() => setEditingService({ job, record: sr })} style={{ border: 'none', background: 'none', padding: '4px 0 0', cursor: 'pointer', fontFamily: FONT, fontSize: 12, fontWeight: 700, color: TEXT3 }}>
                                          Edit
                                        </button>
                                        <button type="button" onClick={() => setRemovingService({ id: sr.id, jobId: job.id })} style={{ border: 'none', background: 'none', padding: '4px 0 0', cursor: 'pointer', fontFamily: FONT, fontSize: 12, fontWeight: 700, color: TEXT3 }}>
                                          Remove
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <CustomerHistory customerId={id} jobs={jobs} visits={history.visits} invoices={history.invoices} quotes={history.quotes} />

            {/* Review activity card */}
            {can(access, 'messaging') && <CustomerEmails customer={customer} isMobile={isMobile} />}

            {reviewClicks.length > 0 && (
              <div id="customer-reviews" style={card}>
                <div
                  style={{
                    padding: '13px 18px',
                    borderBottom: `1px solid ${BORDER}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: 800, color: TEXT }}>Review activity</span>
                  <span style={{ fontSize: '11px', fontWeight: 600, color: TEXT3 }}>
                    {uniquePlatforms.length} platform{uniquePlatforms.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div style={{ display: 'grid' }}>
                  {uniquePlatforms.map((platform, index) => {
                    const clicks = reviewClicks.filter(r => r.platform === platform)
                    const latest = new Date(clicks[0].clicked_at).toLocaleDateString('en-AU', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })

                    return (
                      <div
                        key={platform as string}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '12px 18px',
                          borderBottom: index === uniquePlatforms.length - 1 ? 'none' : `1px solid ${BORDER}`,
                        }}
                      >
                        <div>
                          <div style={TYPE.titleSm}>{platform as string}</div>
                          <div style={{ ...TYPE.bodySm, marginTop: '3px' }}>
                            {clicks.length} click{clicks.length !== 1 ? 's' : ''}
                          </div>
                        </div>
                        <div style={{ ...TYPE.bodySm, fontWeight: 700 }}>{latest}</div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {servicing && (
        <MarkServicedModal
          job={servicing}
          onClose={() => setServicing(null)}
          onSaved={() => {
            const jobId = servicing.id
            setServicing(null)
            reloadJob(jobId)
          }}
        />
      )}

      {editingService && (
        <MarkServicedModal
          job={editingService.job}
          record={editingService.record}
          onClose={() => setEditingService(null)}
          onSaved={() => {
            const jobId = editingService.job.id
            setEditingService(null)
            reloadJob(jobId)
          }}
        />
      )}

      {removingService && (
        <ConfirmDialog
          title="Remove this service?"
          message="The job's next service date is worked out again without it."
          confirmLabel="Remove"
          busy={serviceBusy}
          busyLabel="Removing..."
          onCancel={() => setRemovingService(null)}
          onConfirm={removeService}
        />
      )}

      {showDeleteConfirm && (
        <ConfirmDialog
          title={`Delete ${customer.first_name} ${customer.last_name}?`}
          message={
            <>
              This will permanently delete this customer with their jobs ({jobs.length}), invoices, quotes and any visits still booked. Completed visits stay on the calendar. This cannot be undone.
              {deleteError && (
                <div style={{ marginTop: 14, padding: '12px 14px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, fontSize: 13, color: '#B91C1C', fontWeight: 500 }}>
                  {deleteError}
                </div>
              )}
            </>
          }
          confirmLabel="Yes, delete"
          busy={deleting}
          busyLabel="Deleting..."
          onCancel={() => {
            setShowDeleteConfirm(false)
            setDeleteError('')
          }}
          onConfirm={deleteCustomer}
        />
      )}

      <ContactDrawer
        customer={customer}
        jobType={jobs[0]?.equipment_type || jobs[0]?.brand}
        isOpen={showContact}
        onClose={() => setShowContact(false)}
        isMobile={isMobile}
      />

      {(addingSite || editingSite) && customer && (
        <PropertyModal
          key={editingSite?.id || 'new'}
          businessId={customer.business_id}
          customerId={id}
          site={editingSite}
          unitCount={editingSite ? jobs.filter(j => j.site_id === editingSite.id).length : 0}
          onClose={() => {
            setAddingSite(false)
            setEditingSite(null)
          }}
          onSaved={saved => {
            setSites(prev => (prev.some(x => x.id === saved.id) ? prev.map(x => (x.id === saved.id ? saved : x)) : [...prev, saved]))
            setAddingSite(false)
            setEditingSite(null)
          }}
          onDeleted={deletedId => {
            setSites(prev => prev.filter(x => x.id !== deletedId))
            setJobs(prev => prev.map(j => (j.site_id === deletedId ? { ...j, site_id: null } : j)))
            setAddingSite(false)
            setEditingSite(null)
          }}
        />
      )}
    </div>
  )
}
