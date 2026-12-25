'use client'

import { useLinkParam, useLiveTick } from '@/lib/use-live'
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { toYMD } from '@/lib/service'
import { readCache, writeCache } from '@/lib/page-cache'
import { PageSkeleton } from '@/components/Skeleton'
import { StatStrip } from '@/components/StatStrip'
import { monthlyTrend } from '@/lib/trend'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { AppIcon } from '@/components/AppIcon'
import { Select } from '@/components/Select'
import { Status, STATUS_DOT, type StatusTone } from '@/components/Status'
import { LeadPipeline, type PipelineStage } from './LeadPipeline'
import { AddLeadModal } from './AddLeadModal'
import { ConfirmDialog, Toast } from '@/components/forms'
import { DrawerHeader } from '@/components/DrawerHeader'
import { useIsMobile } from '@/lib/use-is-mobile'
import { useCachedStart } from '@/lib/use-cached-start'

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
    lineHeight: 1.45,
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
}

function IconPhone({ size = 17 }: { size?: number }) {
  return <AppIcon name="call" size={size} />
}

function IconSpark({ size = 16 }: { size?: number }) {
  return <AppIcon name="sparkle" size={size} />
}

function IconArrow({ size = 15 }: { size?: number }) {
  return <AppIcon name="arrow-right" size={size} />
}

function IconFilter({ size = 15 }: { size?: number }) {
  return <AppIcon name="filter" size={size} />
}

function IconEdit({ size = 15 }: { size?: number }) {
  return <AppIcon name="edit" size={size} />
}

function IconCheck({ size = 15 }: { size?: number }) {
  return <AppIcon name="tick" size={size} />
}

function IconSearch({ size = 16 }: { size?: number }) {
  return <AppIcon name="search" size={size} />
}

function pctChange(current: number, previous: number) {
  if (previous === 0) {
    if (current === 0) return 0
    return 100
  }
  return Math.round(((current - previous) / previous) * 100)
}

// A lead's status is one quiet dot and a few words: teal when it went well, black when it needs a call, red when it was a dead end
const STATUS_CONFIG: Record<string, { label: string; tone: StatusTone }> = {
  booked: { label: 'Booked in', tone: 'success' },
  pending: { label: 'To call back', tone: 'warn' },
  maybe: { label: 'Maybe', tone: 'neutral' },
  incomplete: { label: 'Missing details', tone: 'neutral' },
  wrong_number: { label: 'Wrong number', tone: 'danger' },
  converted: { label: 'Job created', tone: 'brand' },
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_CONFIG[status] || { label: status, tone: 'muted' as StatusTone }
  return <Status label={s.label} tone={s.tone} size={13} />
}

// What the enquiry is for, as plain grey words (it is a label, not a status)
function JobTypeBadge({ type }: { type: string }) {
  return (
    <span style={{ fontSize: '13px', fontWeight: 600, color: TEXT3, textTransform: 'capitalize', whiteSpace: 'nowrap' }}>
      {type?.replace('_', ' ')}
    </span>
  )
}

interface LeadDrawerProps {
  lead: any
  onClose: () => void
  onUpdate: (updated: any) => void
  onConvert: (lead: any) => void
  onDelete: (lead: any) => void
  converting: boolean
  isMobile: boolean
}

function LeadDrawer({ lead, onClose, onUpdate, onConvert, onDelete, converting, isMobile }: LeadDrawerProps) {
  const [customerName, setCustomerName] = useState(lead.customer_name || '')
  const [phoneNumber, setPhoneNumber] = useState(lead.phone_number || '')
  const [address, setAddress] = useState(lead.address || '')
  const [suburb, setSuburb] = useState(lead.suburb || '')
  const [jobType, setJobType] = useState(lead.job_type || '')
  const [issueSummary, setIssueSummary] = useState(lead.issue_summary || '')
  const [status, setStatus] = useState(lead.status)
  // Converting or dragging the card changes the lead while this is open: follow it, so Save cannot put the old status back
  useEffect(() => { setStatus(lead.status) }, [lead.status])
  const [preferredDate, setPreferredDate] = useState(lead.preferred_date || '')
  const [preferredTime, setPreferredTime] = useState(lead.preferred_start_time || '')
  const [followUpNote, setFollowUpNote] = useState(lead.follow_up_note || '')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')

  async function save() {
    if (!customerName.trim()) {
      setSaveError('Add the customer’s name before saving.')
      return
    }
    setSaving(true)
    setSaveError('')
    const updates: any = {
      customer_name: customerName.trim(),
      phone_number: phoneNumber.trim() || null,
      address: address.trim() || null,
      suburb: suburb.trim() || null,
      job_type: jobType.trim() || null,
      issue_summary: issueSummary.trim() || null,
      status,
      preferred_date: preferredDate || null,
      preferred_start_time: preferredTime || null,
      follow_up_note: followUpNote || null,
    }
    const { error } = await supabase.from('leads').update(updates).eq('id', lead.id)

    if (!error) {
      onUpdate({ ...lead, ...updates })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } else {
      setSaveError(`Couldn’t save changes: ${error.message}`)
    }
    setSaving(false)
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    borderRadius: '10px',
    border: `1px solid ${BORDER}`,
    background: WHITE,
    fontSize: '13px',
    fontWeight: 500,
    color: TEXT,
    fontFamily: FONT,
    outline: 'none',
    boxSizing: 'border-box',
  }

  const labelStyle: React.CSSProperties = {
    ...TYPE.label,
    marginBottom: '7px',
    display: 'block',
  }

  const drawerWidth = isMobile ? '100vw' : '460px'

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(11,18,32,0.35)',
          zIndex: 200,
        }}
      />

      <div
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: drawerWidth,
          background: WHITE,
          zIndex: 201,
          display: 'flex',
          flexDirection: 'column',
          borderLeft: `1px solid ${BORDER}`,
          overflow: 'hidden',
          fontFamily: FONT,
        }}
      >
        <DrawerHeader
          isMobile={isMobile}
          onClose={onClose}
          closeLabel="Back to leads"
          eyebrow={lead.source === 'receptionist_text' ? 'Text to your receptionist' : lead.source === 'receptionist_call' ? 'Call to your receptionist' : 'Inbound call'}
          title={lead.customer_name}
          detail={lead.phone_number}
          meta={
            <>
              <StatusBadge status={status} />
              {lead.urgent && (
                <>
                  <span aria-hidden="true" style={{ color: '#CBD5E1', fontWeight: 700 }}>·</span>
                  <Status label="Urgent" tone="danger" size={13} />
                </>
              )}
              {lead.job_type && (
                <>
                  <span aria-hidden="true" style={{ color: '#CBD5E1', fontWeight: 700 }}>·</span>
                  <JobTypeBadge type={lead.job_type} />
                </>
              )}
            </>
          }
        />

        <div className="drawer-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'grid', gridAutoRows: 'max-content', alignContent: 'start', gap: '12px', background: BG }}>
          <div
            style={{
              background: WHITE,
              border: `1px solid ${BORDER}`,
              borderRadius: '14px',
              overflow: 'hidden',
              boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
            }}
          >
            <div style={{ padding: '14px 16px', borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: 4, height: 34, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
              <div style={{ fontSize: '14px', fontWeight: 900, color: TEXT }}>{lead.source === 'receptionist_text' ? 'What they asked' : 'Call summary'}</div>
            </div>
            <div style={{ padding: '14px 16px', ...TYPE.body, fontSize: '13px', lineHeight: 1.7 }}>
              {lead.issue_summary || 'No summary recorded.'}
            </div>
          </div>

          <div
            style={{
              background: WHITE,
              border: `1px solid ${BORDER}`,
              borderRadius: '14px',
              overflow: 'hidden',
              boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
            }}
          >
            <div style={{ padding: '14px 16px', borderBottom: `1px solid ${BORDER}`, display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: 4, height: 34, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
              <div style={{ fontSize: '14px', fontWeight: 900, color: TEXT }}>Lead details</div>
            </div>

            <div style={{ padding: '14px 16px', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle} htmlFor="lead-customer-name">Contact name *</label>
                <input id="lead-customer-name" autoComplete="name" value={customerName} onChange={e => setCustomerName(e.target.value)} style={inputStyle} placeholder="Customer name" />
              </div>
              <div>
                <label style={labelStyle} htmlFor="lead-phone-number">Phone</label>
                <input id="lead-phone-number" type="tel" autoComplete="tel" value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} style={inputStyle} placeholder="Phone number" />
              </div>
              <div>
                <label style={labelStyle} htmlFor="lead-job-type">Job type</label>
                <Select id="lead-job-type" value={jobType} onChange={e => setJobType(e.target.value)} style={inputStyle}>
                  <option value="">Not set</option>
                  {jobType && !['installation', 'service', 'repair', 'quote', 'site_visit', 'other'].includes(jobType) && <option value={jobType}>{jobType.replaceAll('_', ' ')}</option>}
                  <option value="installation">Installation</option>
                  <option value="service">Service</option>
                  <option value="repair">Repair</option>
                  <option value="quote">Quote</option>
                  <option value="site_visit">Site visit</option>
                  <option value="other">Other</option>
                </Select>
              </div>
              <div>
                <label style={labelStyle} htmlFor="lead-address">Street address</label>
                <input id="lead-address" autoComplete="street-address" value={address} onChange={e => setAddress(e.target.value)} style={inputStyle} placeholder="Street address" />
              </div>
              <div>
                <label style={labelStyle} htmlFor="lead-suburb">Suburb</label>
                <input id="lead-suburb" autoComplete="address-level2" value={suburb} onChange={e => setSuburb(e.target.value)} style={inputStyle} placeholder="Suburb" />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={labelStyle} htmlFor="lead-issue-summary">Enquiry details</label>
                <textarea id="lead-issue-summary" value={issueSummary} onChange={e => setIssueSummary(e.target.value)} placeholder="What does the customer need?" rows={3} style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }} />
              </div>
              {lead.created_at && (
                <div style={{ gridColumn: '1 / -1', fontSize: '12px', color: TEXT3 }}>
                  Received {new Date(lead.created_at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              background: WHITE,
              border: `1px solid ${BORDER}`,
              borderRadius: '14px',
              overflow: 'hidden',
              boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
            }}
          >
            <div
              style={{
                padding: '14px 16px',
                borderBottom: `1px solid ${BORDER}`,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <div style={{ width: 4, height: 34, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
              <span style={{ fontSize: '14px', fontWeight: 900, color: TEXT }}>Update this lead</span>
            </div>

            <div style={{ padding: '16px', display: 'grid', gap: '16px' }}>
              <div>
                <label style={labelStyle}>Status</label>
                <div className="jb-chips wrap" role="radiogroup" aria-label="Lead status">
                  {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
                    <button key={key} type="button" role="radio" aria-checked={status === key} className="jb-chip" onClick={() => setStatus(key)}>
                      {cfg.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={labelStyle}>Booking date</label>
                  <input type="date" className="jb-date" value={preferredDate} onChange={e => setPreferredDate(e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Booking time</label>
                  <input type="time" className="jb-date" value={preferredTime} onChange={e => setPreferredTime(e.target.value)} style={inputStyle} />
                </div>
              </div>

              <div>
                <label style={labelStyle}>Follow-up note</label>
                <textarea
                  value={followUpNote}
                  onChange={e => setFollowUpNote(e.target.value)}
                  placeholder="Add a note for yourself or your team..."
                  rows={4}
                  style={{
                    ...inputStyle,
                    resize: 'vertical',
                    lineHeight: 1.6,
                  }}
                />
              </div>
              {saveError && <div role="alert" style={{ color: RED, background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '10px 12px', fontSize: 12, lineHeight: 1.5 }}>{saveError}</div>}
            </div>
          </div>

          {lead.follow_up_note && lead.follow_up_note !== followUpNote && (
            <div
              style={{
                background: WHITE,
                border: `1px solid ${BORDER}`,
                borderRadius: '14px',
                overflow: 'hidden',
                boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
              }}
            >
              <div style={{ padding: '14px 16px', borderBottom: `1px solid ${BORDER}` }}>
                <div style={{ fontSize: '14px', fontWeight: 800, color: TEXT }}>Previous note</div>
              </div>
              <div style={{ padding: '14px 16px', ...TYPE.body, fontSize: '12px', lineHeight: 1.7, color: TEXT3 }}>
                {lead.follow_up_note}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            padding: '14px 16px 16px',
            borderTop: `1px solid ${BORDER}`,
            background: WHITE,
            flexShrink: 0,
            display: 'grid',
            gap: '8px',
          }}
        >
          <button
            onClick={save}
            disabled={saving}
            style={{
              height: '44px',
              borderRadius: '12px',
              border: 'none',
              background: saved ? TEAL_DARK : TEAL,
              color: WHITE,
              fontSize: '13px',
              fontWeight: 800,
              cursor: 'pointer',
              fontFamily: FONT,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saved ? (
              <>
                <IconCheck size={16} /> Saved
              </>
            ) : saving ? (
              'Saving...'
            ) : (
              'Save changes'
            )}
          </button>

          {status === 'booked' && lead.status !== 'converted' && (
            <button
              onClick={() => onConvert(lead)}
              disabled={converting}
              style={{
                height: '44px',
                borderRadius: '12px',
                border: `1px solid ${TEAL_DARK}`,
                background: TEAL_LIGHT,
                color: TEAL_DARK,
                fontSize: '13px',
                fontWeight: 800,
                cursor: 'pointer',
                fontFamily: FONT,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                opacity: converting ? 0.6 : 1,
              }}
            >
              {converting ? 'Converting...' : 'Convert to job'}
              <IconArrow size={14} />
            </button>
          )}

          {lead.status === 'converted' && (
            <div
              style={{
                height: '44px',
                borderRadius: '12px',
                border: `1px solid ${BORDER}`,
                background: '#F8FAFC',
                color: TEXT3,
                fontSize: '13px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '7px',
              }}
            >
              <IconCheck size={14} /> Already converted to job
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: isMobile && lead.phone_number ? '1fr 1fr' : '1fr', gap: '8px' }}>
          {lead.phone_number && (
            <a
              href={`tel:${lead.phone_number}`}
              style={{
                height: '44px',
                minWidth: 0,
                borderRadius: '12px',
                border: `1px solid ${BORDER}`,
                background: WHITE,
                color: TEXT2,
                fontSize: '13px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                textDecoration: 'none',
              }}
            >
              <IconPhone size={15} /> Call {lead.customer_name?.split(' ')[0]}
            </a>
          )}

          <button
            type="button"
            onClick={() => onDelete(lead)}
            style={{
              height: '44px',
                minWidth: 0,
              borderRadius: '12px',
              border: '1px solid #FECACA',
              background: WHITE,
              color: RED,
              fontSize: '13px',
              fontWeight: 800,
              cursor: 'pointer',
              fontFamily: FONT,
            }}
          >
            Delete lead
          </button>
          </div>
        </div>
      </div>
    </>
  )
}

export default function LeadsPage() {
  const router = useRouter()
  const isMobile = useIsMobile()
  const [leads, setLeads] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [converting, setConverting] = useState<string | null>(null)
  const [businessId, setBusinessId] = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState('all')
  const [selectedLead, setSelectedLead] = useState<any | null>(null)
  const [showAddLead, setShowAddLead] = useState(false)
  const [movingId, setMovingId] = useState<string | null>(null)
  const [convertTarget, setConvertTarget] = useState<any>(null)
  const [deleteTarget, setDeleteTarget] = useState<any>(null)
  const [deleting, setDeleting] = useState(false)
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null)

  // Keep the device's copy in step with what is on screen (including edits made here)

  const uid = useRef('')

  useCachedStart<any>('leads', cached => {
    setLeads(cached.leads)
    setLoading(false)
  })

  useEffect(() => {

    if (!loading && uid.current) writeCache('leads', uid.current, { leads })

  }, [loading, leads])


  const live = useLiveTick(['leads'])
  useLinkParam('open', leads, id => {
    const found = leads.find(l => l.id === id)
    if (found) setSelectedLead(found)
    return !!found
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

      const cached = readCache<any>('leads', session.user.id)

      if (cached) {

        setLeads(cached.leads)

        setLoading(false)

      }

      const { data: userData } = await getUserRow(session.user.id)

      if (!userData) {
        setLoading(false)
        return
      }

      setBusinessId(userData.business_id)

      const { data, error } = await supabase
        .from('leads')
        .select('*')
        .order('created_at', { ascending: false })

      if (!error) setLeads(data || [])
      setLoading(false)
    }

    load()
  }, [router, live])

  const filtered = useMemo(() => {
    return leads.filter(l => {
      const matchSearch = search
        ? `${l.customer_name || ''} ${l.phone_number || ''} ${l.suburb || ''} ${l.job_type || ''}`
            .toLowerCase()
            .includes(search.toLowerCase())
        : true
      const matchStatus = filterStatus === 'all' ? true : l.status === filterStatus
      return matchSearch && matchStatus
    })
  }, [leads, search, filterStatus])

  const statusTabs = [
    { value: 'all', label: 'All leads', count: leads.length },
    ...['pending', 'maybe', 'booked', 'converted', 'incomplete', 'wrong_number'].map(k => ({
      value: k,
      label: STATUS_CONFIG[k].label,
      count: leads.filter(l => l.status === k).length,
    })),
  ]

  const handleUpdate = useCallback((updated: any) => {
    setLeads(prev => prev.map(l => (l.id === updated.id ? updated : l)))
    setSelectedLead(updated)
  }, [])

  // Pipeline columns, in the order a lead normally moves through them
  const pipelineStages: PipelineStage[] = [
    // Only once there is something to put in it: people who asked a question but did not ask for anything yet
    ...(leads.some(l => l.status === 'maybe' || l.source?.startsWith('receptionist'))
      ? [{ key: 'maybe', hint: 'Asked a question', label: STATUS_CONFIG.maybe.label, color: STATUS_DOT[STATUS_CONFIG.maybe.tone] }]
      : []),
    { key: 'pending', hint: 'Call them back', label: STATUS_CONFIG.pending.label, color: STATUS_DOT[STATUS_CONFIG.pending.tone] },
    { key: 'booked', hint: 'Visit or quote booked', label: STATUS_CONFIG.booked.label, color: STATUS_DOT[STATUS_CONFIG.booked.tone] },
    { key: 'converted', hint: 'Now a customer', label: STATUS_CONFIG.converted.label, color: STATUS_DOT[STATUS_CONFIG.converted.tone] },
    {
      key: 'incomplete',
      alsoHolds: ['wrong_number'],
      label: 'Didn’t go ahead',
      hint: 'No answer or wrong number',
      color: STATUS_DOT.muted,
    },
  ]
  const statusLabels: Record<string, string> = Object.fromEntries(Object.entries(STATUS_CONFIG).map(([k, v]) => [k, v.label]))

  // Search applies to the pipeline too; status is shown by column instead of tabs
  const pipelineLeads = useMemo(() => {
    if (!search) return leads
    const q = search.toLowerCase()
    return leads.filter(l =>
      `${l.customer_name || ''} ${l.phone_number || ''} ${l.suburb || ''} ${l.job_type || ''}`.toLowerCase().includes(q)
    )
  }, [leads, search])

  async function moveLead(lead: any, status: string) {
    if (status === lead.status) return

    // Converting creates the customer and job, so confirm first
    if (status === 'converted') {
      setConvertTarget(lead)
      return
    }

    const previous = lead.status
    setMovingId(lead.id)
    setLeads(prev => prev.map(l => (l.id === lead.id ? { ...l, status } : l)))
    const { error } = await supabase.from('leads').update({ status }).eq('id', lead.id)
    if (error) {
      setLeads(prev => prev.map(l => (l.id === lead.id ? { ...l, status: previous } : l)))
      setToast({ text: `Couldn’t move the lead: ${error.message}`, error: true })
    }
    setMovingId(null)
  }

  async function deleteLead(lead: any) {
    setDeleting(true)
    const { error } = await supabase.from('leads').delete().eq('id', lead.id)
    setDeleting(false)
    setDeleteTarget(null)
    if (error) {
      setToast({ text: `Couldn’t delete the lead: ${error.message}`, error: true })
      return
    }
    setLeads(prev => prev.filter(l => l.id !== lead.id))
    setSelectedLead(null)
    setToast({ text: 'Lead deleted.' })
  }

  async function convertToJob(lead: any) {
    if (!businessId) return
    setConverting(lead.id)

    try {
      const { data: customer, error: custErr } = await supabase
        .from('customers')
        .insert([
          {
            business_id: businessId,
            first_name: lead.customer_name?.split(' ')[0] || lead.customer_name,
            last_name: lead.customer_name?.split(' ').slice(1).join(' ') || '',
            phone: lead.phone_number,
            address: lead.address,
            suburb: lead.suburb,
          },
        ])
        .select()
        .single()

      if (custErr) throw custErr

      const { data: job, error: jobErr } = await supabase.from('jobs').insert([
        {
          business_id: businessId,
          customer_id: customer.id,
          equipment_type: 'other',
          brand: 'TBC',
          install_date: lead.preferred_date || toYMD(new Date()),
          notes: [[lead.job_type, lead.issue_summary].filter(Boolean).join(' - '), lead.preferred_date ? `${lead.status === 'booked' ? 'Booked' : 'Asked for'}: ${lead.preferred_date}${lead.preferred_start_time ? ` at ${String(lead.preferred_start_time).slice(0, 5)}` : ''}` : ''].filter(Boolean).join('. ') || null,
        },
      ]).select('id').single()

      if (jobErr) {
        // Take the customer out again, or trying again would make a second copy of them
        await supabase.from('customers').delete().eq('id', customer.id)
        throw jobErr
      }

      // A booked enquiry stays on the calendar: it becomes a real visit at the same time
      let visitMissed = false
      // The receptionist may have put it on the calendar already: join that visit to the new customer and job
      let alreadyThere = false
      if (lead.visit_id) {
        const { data: linked } = await supabase.from('job_visits').update({ customer_id: customer.id, job_id: job.id }).eq('id', lead.visit_id).neq('status', 'cancelled').select('id')
        alreadyThere = !!linked?.length
      }
      const booked = !alreadyThere && lead.status === 'booked' && lead.preferred_date
      if (booked) {
        const start = new Date(`${String(lead.preferred_date).slice(0, 10)}T${String(lead.preferred_start_time || '09:00').slice(0, 5)}:00`)
        const type = String(lead.job_type || '').toLowerCase()
        const words = type.replace(/_/g, ' ').trim()
        const { error: visitErr } = await supabase.from('job_visits').insert({
          business_id: businessId,
          customer_id: customer.id,
          job_id: job.id,
          title: (words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Booked visit').slice(0, 120),
          kind: type === 'installation' ? 'install' : ['service', 'repair', 'quote'].includes(type) ? type : 'other',
          start_at: start.toISOString(),
          end_at: new Date(start.getTime() + 3600000).toISOString(),
          status: 'scheduled',
          notes: lead.issue_summary ? String(lead.issue_summary).slice(0, 2000) : null,
        })
        visitMissed = !!visitErr
      }

      // The customer and job exist by now, so a failure here must not look like the whole thing failed
      // (trying again would make a second customer). Say exactly what is left to do instead.
      const { error: markErr } = await supabase.from('leads').update({ status: 'converted' }).eq('id', lead.id)
      if (markErr) {
        setToast({ text: 'The customer and job were created, but the lead could not be marked as converted. Please change its status by hand.', error: true })
        setConverting(null)
        return
      }

      const updated = { ...lead, status: 'converted' }
      setLeads(prev => prev.map(l => (l.id === lead.id ? updated : l)))
      setSelectedLead(updated)
      if (visitMissed) setToast({ text: 'The customer and job were created, but the visit could not be added. Please add it on the Calendar.', error: true })
      else if (booked || alreadyThere) setToast({ text: 'Customer and job created, and the visit is on the Calendar.' })
    } catch (err) {
      console.error('Convert error:', err)
      setToast({ text: 'Failed to convert the lead. Please try again.', error: true })
    }

    setConverting(null)
  }

  const todayStr = new Date().toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const now = new Date()
  const startCurrent30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)
  const startPrev30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60)

  function inRange(dateStr?: string | null, start?: Date, end?: Date) {
    if (!dateStr) return false
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return false
    return d >= start! && d < end!
  }

  const totalLeads = leads.length
  const bookedCount = leads.filter(l => l.status === 'booked').length
  const convertedCount = leads.filter(l => l.status === 'converted').length
  const pendingCount = leads.filter(l => l.status === 'pending').length

  const currentLeads = leads.filter(l => inRange(l.created_at, startCurrent30, now)).length
  const prevLeads = leads.filter(l => inRange(l.created_at, startPrev30, startCurrent30)).length

  const currentBooked = leads.filter(
    l => l.status === 'booked' && inRange(l.created_at, startCurrent30, now)
  ).length
  const prevBooked = leads.filter(
    l => l.status === 'booked' && inRange(l.created_at, startPrev30, startCurrent30)
  ).length

  const currentConverted = leads.filter(
    l => l.status === 'converted' && inRange(l.created_at, startCurrent30, now)
  ).length
  const prevConverted = leads.filter(
    l => l.status === 'converted' && inRange(l.created_at, startPrev30, startCurrent30)
  ).length

  const leadsDelta = pctChange(currentLeads, prevLeads)
  const bookedDelta = pctChange(currentBooked, prevBooked)
  const convertedDelta = pctChange(currentConverted, prevConverted)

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
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    color: TEXT2,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  }

  const btnPrimary: React.CSSProperties = {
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
    gap: '6px',
    whiteSpace: 'nowrap',
  }

  const statChips = [
    {
      label: 'Leads',
      trend: monthlyTrend(leads, l => l.created_at),
      value: totalLeads,
      sub: `${leadsDelta >= 0 ? '+' : ''}${leadsDelta}% last 30 days`,
    },
    {
      label: 'Booked',
      trend: monthlyTrend(leads.filter(l => l.status === 'booked'), l => l.created_at),
      value: bookedCount,
      sub: `${bookedDelta >= 0 ? '+' : ''}${bookedDelta}% last 30 days`,
    },
    {
      label: 'To call back',
      value: pendingCount,
      sub: 'Need follow-up',
    },
    {
      label: 'Job created',
      value: convertedCount,
      sub: `${convertedDelta >= 0 ? '+' : ''}${convertedDelta}% last 30 days`,
    },
  ]

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="board" label="Loading leads" />
      </div>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        fontFamily: FONT,
        background: BG,
        minHeight: '100vh',
      }}
    >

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
          <h1 style={{ fontSize: isMobile ? '20px' : '22px', fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Leads</h1>
          <HeaderToolbar
            isMobile={isMobile}
            search={{ value: search, onChange: setSearch, placeholder: 'Search...' }}
            items={[
              // Phones keep just search + the main action so the panel fits beside the title
              ...(!isMobile ? [{ label: 'View customers', icon: <AppIcon name="customers" size={15} />, onClick: () => router.push('/dashboard/customers') }] : []),
              { label: 'Add lead', icon: <AppIcon name="add" size={15} />, tone: 'primary' as const, onClick: () => setShowAddLead(true), disabled: !businessId },
            ]}
          />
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

          <LeadPipeline
            leads={pipelineLeads}
            stages={pipelineStages}
            isMobile={isMobile}
            movingId={movingId ?? converting}
            statusLabels={statusLabels}
            onOpen={lead => setSelectedLead(lead)}
            onMove={moveLead}
          />
        </div>
      </div>

      {showAddLead && businessId && (
        <AddLeadModal
          businessId={businessId}
          isMobile={isMobile}
          onClose={() => setShowAddLead(false)}
          onCreated={lead => {
            setLeads(prev => [lead, ...prev])
            setShowAddLead(false)
          }}
        />
      )}

      {selectedLead && (
        <LeadDrawer
          lead={selectedLead}
          onClose={() => setSelectedLead(null)}
          onUpdate={handleUpdate}
          onConvert={convertToJob}
          onDelete={lead => setDeleteTarget(lead)}
          converting={converting === selectedLead.id}
          isMobile={isMobile}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          title={`Delete ${deleteTarget.customer_name || 'this lead'}?`}
          message={
            deleteTarget.status === 'converted'
              ? 'This removes the lead only. The customer and job already made from it stay.'
              : 'This permanently deletes the lead. This cannot be undone.'
          }
          busy={deleting}
          busyLabel="Deleting..."
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => deleteLead(deleteTarget)}
        />
      )}
      {convertTarget && (
        <ConfirmDialog
          title={`Convert ${convertTarget.customer_name || 'this lead'}?`}
          message="This creates a customer and a job from this lead."
          confirmLabel="Convert"
          busyLabel="Converting..."
          tone="primary"
          busy={converting === convertTarget.id}
          onCancel={() => setConvertTarget(null)}
          onConfirm={async () => {
            const lead = convertTarget
            await convertToJob(lead)
            setConvertTarget(null)
          }}
        />
      )}
      {toast && <Toast message={toast.text} tone={toast.error ? 'error' : 'dark'} onClose={() => setToast(null)} />}
    </div>
  )
}
