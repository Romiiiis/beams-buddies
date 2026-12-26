'use client'

import { MarkServicedModal } from '@/components/MarkServicedModal'
import { useLinkParam, useLiveTick } from '@/lib/use-live'
import React, { useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { readCache, writeCache } from '@/lib/page-cache'
import { StatStrip } from '@/components/StatStrip'
import { monthlyTrend } from '@/lib/trend'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { ContactDrawer } from '@/components/ContactDrawer'
import { DataList, PersonCell, TitleCell, TextCell, StatusPill } from '@/components/DataList'
import { Status, type StatusTone } from '@/components/Status'
import { DrawerHeader } from '@/components/DrawerHeader'
import { useBusinessData } from '@/lib/business-context'
import { can } from '@/lib/team-access'
import { intervalOptions } from '@/lib/industry-automation'
import { getIndustry, getEquipmentLabel, formatCapacity } from '@/lib/industry-config'
import { daysUntilService, nextServiceDate, serviceBucket, formatDate, timingText, SERVICE_LABEL } from '@/lib/service'
import { Select } from '@/components/Select'
import { BTN, FIELD, FIELD_TEXTAREA, LABEL, Modal } from '@/components/forms'
// Loaded when a job is opened, not with the list
const JobCosts = dynamic(() => import('./JobCosts').then(m => m.JobCosts), { ssr: false, loading: () => <div style={{ minHeight: 120 }} /> })
const JobInvoices = dynamic(() => import('./JobInvoices').then(m => m.JobInvoices), { ssr: false, loading: () => <div style={{ minHeight: 120 }} /> })
import { customerAddress, type Site } from '@/lib/schedule'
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
  title: {
    fontSize: '13px',
    fontWeight: 700,
    color: TEXT2,
    lineHeight: 1.35,
  },
  valueSm: {
    fontSize: '16px',
    fontWeight: 900,
    color: TEXT,
    letterSpacing: '-0.04em' as const,
    lineHeight: 1,
  },
}

function pctChange(current: number, previous: number) {
  if (previous === 0) {
    if (current === 0) return 0
    return 100
  }
  return Math.round(((current - previous) / previous) * 100)
}

function JobDrawer({
  job,
  onClose,
  isMobile,
  onSaved,
}: {
  job: any
  onClose: () => void
  isMobile: boolean
  onSaved: (updatedJob: any) => void
}) {
  const router = useRouter()
  const { business, access } = useBusinessData()
  const industryConfig = getIndustry(business?.industry)
  const customer = job.customers
  const name = customer ? `${customer.first_name} ${customer.last_name}`.trim() : 'Unknown'
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [showContact, setShowContact] = useState(false)
  const [servicing, setServicing] = useState(false)
  const [invoiceTick, setInvoiceTick] = useState(0)
  const [siteOptions, setSiteOptions] = useState<Site[]>([])
  const [form, setForm] = useState({
    site_id: job.site_id || '',
    brand: job.brand || '',
    model: job.model || '',
    capacity_kw: job.capacity_kw ?? '',
    equipment_type: job.equipment_type || industryConfig.equipmentTypes[0]?.value || 'other',
    serial_number: job.serial_number || '',
    install_location: job.install_location || '',
    install_date: job.install_date ? String(job.install_date).slice(0, 10) : '',
    warranty_expiry: job.warranty_expiry ? String(job.warranty_expiry).slice(0, 10) : '',
    service_interval_months: job.service_interval_months || 12,
    reminder_lead_days: job.reminder_lead_days || 14,
    notes: job.notes || '',
  })

  const inputStyle: React.CSSProperties = FIELD

  const textareaStyle: React.CSSProperties = FIELD_TEXTAREA

  const fieldBox: React.CSSProperties = {
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '14px',
    overflow: 'hidden',
    padding: '16px',
    flexShrink: 0,
  }

  // The saved date unless the install date or interval is being changed
  const unchanged = form.install_date === String(job.install_date || '').slice(0, 10) && Number(form.service_interval_months) === Number(job.service_interval_months || 12)
  const shown = unchanged ? job : { install_date: form.install_date, service_interval_months: form.service_interval_months }
  const days = daysUntilService(shown)

  // The customer's other properties, fetched only when the job is opened for editing
  useEffect(() => {
    if (!editing || !job.customer_id) return
    let cancelled = false
    supabase
      .from('customer_sites')
      .select('id, customer_id, label, address, suburb, state, postcode')
      .eq('customer_id', job.customer_id)
      .order('created_at')
      .then(({ data }) => {
        if (!cancelled) setSiteOptions((data as Site[]) || [])
      })
    return () => {
      cancelled = true
    }
  }, [editing, job.customer_id])

  const isOverdue = days !== null && days < 0
  const isDueSoon = days !== null && days >= 0 && days <= 30
  const serviceTone: StatusTone = days === null ? 'muted' : isOverdue ? 'danger' : isDueSoon ? 'warn' : 'success'
  const serviceLabel = isOverdue ? `Overdue by ${Math.abs(days!)} days` : isDueSoon ? `Due in ${days} days` : days !== null ? `${days} days away` : '-'

  const nextDue = nextServiceDate(shown)
  const nextDueText = nextDue ? nextDue.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'

  async function saveJob() {
    setSaveError('')
    // Both are needed on every job (as on the Add job page)
    if (!form.brand.trim() || !form.install_date) {
      setSaveError(`Add the ${industryConfig.fields.brand.label.toLowerCase()} and the ${industryConfig.fields.installDate.label.toLowerCase()} before saving.`)
      return
    }
    setSaving(true)

    const payload = {
      brand: form.brand || null,
      model: form.model || null,
      capacity_kw: form.capacity_kw === '' ? null : parseFloat(String(form.capacity_kw)),
      equipment_type: form.equipment_type || null,
      serial_number: form.serial_number || null,
      install_location: form.install_location || null,
      install_date: form.install_date || null,
      warranty_expiry: form.warranty_expiry || null,
      service_interval_months: Number(form.service_interval_months || 12),
      reminder_lead_days: Number(form.reminder_lead_days || 14),
      notes: form.notes || null,
      site_id: form.site_id || null,
    }

    const { data: stored, error } = await supabase.from('jobs').update(payload).eq('id', job.id).select('next_service_date').single()

    if (!error) {
      const updated = { ...job, ...payload, next_service_date: stored?.next_service_date ?? job.next_service_date, customer_sites: form.site_id ? siteOptions.find(s => s.id === form.site_id) || null : null }
      onSaved(updated)
      setEditing(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } else {
      setSaveError('The changes could not be saved. Please try again.')
    }

    setSaving(false)
  }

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
          width: isMobile ? '100vw' : '520px',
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
          closeLabel="Back to jobs"
          eyebrow={getEquipmentLabel(form.equipment_type)}
          title={name}
          detail={customer?.phone}
          meta={
            <>
              <Status label={serviceLabel} tone={serviceTone} />
              {isMobile && getEquipmentLabel(form.equipment_type) && <span>· {getEquipmentLabel(form.equipment_type)}</span>}
              {saved && <Status label="Saved" tone="success" />}
            </>
          }
          actions={
            <button
              type="button"
              onClick={() => setShowContact(true)}
              style={{ height: isMobile ? '36px' : '34px', padding: '0 12px', borderRadius: isMobile ? '12px' : '10px', border: `1px solid ${BORDER}`, background: WHITE, color: TEXT2, fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: FONT, display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              Contact
            </button>
          }
        />

        <div className="drawer-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'grid', gridAutoRows: 'max-content', alignContent: 'start', gap: '12px', background: BG }}>
          <div style={fieldBox}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <div style={{ width: 4, height: 34, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
              <div style={{ fontSize: '14px', fontWeight: 900, color: TEXT }}>Customer</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {[
                { label: 'Name', value: name },
                { label: 'Phone', value: customer?.phone || '-' },
                { label: 'Suburb', value: customer?.suburb || '-' },
                { label: 'Address', value: customer?.address || '-' },
                ...(job.customer_sites ? [{ label: 'Property', value: `${job.customer_sites.label} · ${customerAddress(job.customer_sites)}` }] : []),
              ].map(({ label, value }) => (
                <div key={label} style={{ background: '#FCFCFD', border: `1px solid ${BORDER}`, borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ ...TYPE.label, marginBottom: '5px' }}>{label}</div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: TEXT }}>{value}</div>
                </div>
              ))}
            </div>
          </div>

          {!editing ? (
            <>
              <div style={fieldBox}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <div style={{ width: 4, height: 34, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
                  <div style={{ fontSize: '14px', fontWeight: 900, color: TEXT, textTransform: 'capitalize' }}>{industryConfig.terminology.equipment} details</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  {[
                    { label: industryConfig.fields.brand.label, value: form.brand || '-' },
                    { label: industryConfig.fields.model.label, value: form.model || '-' },
                    ...(industryConfig.fields.capacityKw.show
                      ? [{ label: industryConfig.fields.capacityKw.label, value: form.capacity_kw || '-' }]
                      : []),
                    { label: 'Serial number', value: form.serial_number || '-' },
                    { label: industryConfig.fields.installLocation.label, value: form.install_location || '-' },
                    { label: 'Type', value: getEquipmentLabel(form.equipment_type) || '-' },
                  ].map(({ label, value }) => (
                    <div key={label} style={{ background: '#FCFCFD', border: `1px solid ${BORDER}`, borderRadius: '10px', padding: '10px 12px' }}>
                      <div style={{ ...TYPE.label, marginBottom: '5px' }}>{label}</div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: TEXT }}>{value}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={fieldBox}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <div style={{ width: 4, height: 34, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
                  <div style={{ fontSize: '14px', fontWeight: 900, color: TEXT, flex: 1, minWidth: 0 }}>Service schedule</div>
                  <button
                    type="button"
                    onClick={() => setServicing(true)}
                    style={{ height: '34px', padding: '0 12px', borderRadius: '10px', border: `1px solid ${BORDER}`, background: WHITE, color: TEXT2, fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: FONT, whiteSpace: 'nowrap' }}
                  >
                    Mark serviced
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  {[
                    {
                      label: industryConfig.fields.installDate.label,
                      value: form.install_date
                        ? new Date(form.install_date).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })
                        : '-',
                    },
                    { label: 'Next service', value: nextDueText },
                    { label: 'Interval', value: form.service_interval_months ? `Every ${form.service_interval_months} months` : '-' },
                    { label: 'Reminder', value: form.reminder_lead_days ? `${form.reminder_lead_days} days before` : '-' },
                    {
                      label: 'Warranty expiry',
                      value: form.warranty_expiry
                        ? new Date(form.warranty_expiry).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })
                        : '-',
                    },
                  ].map(({ label, value }) => (
                    <div key={label} style={{ background: '#FCFCFD', border: `1px solid ${BORDER}`, borderRadius: '10px', padding: '10px 12px' }}>
                      <div style={{ ...TYPE.label, marginBottom: '5px' }}>{label}</div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: TEXT }}>{value}</div>
                    </div>
                  ))}
                </div>
              </div>

              {can(access, 'invoices') && <JobInvoices job={job} isMobile={isMobile} onChanged={() => setInvoiceTick(t => t + 1)} />}

              {can(access, 'reports') && <JobCosts job={job} isMobile={isMobile} refresh={invoiceTick} />}

              <div style={fieldBox}>
                <div style={{ ...TYPE.label, marginBottom: '10px' }}>Notes</div>
                <div style={{ fontSize: '13px', fontWeight: 500, color: TEXT2, lineHeight: 1.7 }}>
                  {form.notes || 'No notes yet.'}
                </div>
              </div>
            </>
          ) : (
            <>
              <div style={fieldBox}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                  <div style={{ width: 4, height: 34, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
                  <div style={{ fontSize: '14px', fontWeight: 900, color: TEXT }}>Edit job</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '8px' }}>
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>{industryConfig.fields.brand.label}</div>
                    <input style={inputStyle} value={form.brand} onChange={e => setForm(p => ({ ...p, brand: e.target.value }))} />
                  </div>
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>{industryConfig.fields.model.label}</div>
                    <input style={inputStyle} value={form.model} onChange={e => setForm(p => ({ ...p, model: e.target.value }))} />
                  </div>
                  {industryConfig.fields.capacityKw.show && (
                    <div>
                      <div style={{ ...TYPE.label, marginBottom: '6px' }}>{industryConfig.fields.capacityKw.label}</div>
                      <input style={inputStyle} value={form.capacity_kw} onChange={e => setForm(p => ({ ...p, capacity_kw: e.target.value }))} />
                    </div>
                  )}
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>Type</div>
                    <Select style={inputStyle} value={form.equipment_type} onChange={e => setForm(p => ({ ...p, equipment_type: e.target.value }))}>
                      {industryConfig.equipmentTypes.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                      {form.equipment_type && !industryConfig.equipmentTypes.some(opt => opt.value === form.equipment_type) && (
                        <option value={form.equipment_type}>{getEquipmentLabel(form.equipment_type)}</option>
                      )}
                    </Select>
                  </div>
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>Serial number</div>
                    <input style={inputStyle} value={form.serial_number} onChange={e => setForm(p => ({ ...p, serial_number: e.target.value }))} />
                  </div>
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>{industryConfig.fields.installLocation.label}</div>
                    <input style={inputStyle} value={form.install_location} onChange={e => setForm(p => ({ ...p, install_location: e.target.value }))} />
                  </div>
                  {siteOptions.length > 0 && (
                    <div>
                      <div style={{ ...TYPE.label, marginBottom: '6px' }}>Property</div>
                      <Select style={inputStyle} value={form.site_id} onChange={e => setForm(p => ({ ...p, site_id: e.target.value }))}>
                        <option value="">Main address</option>
                        {siteOptions.map(s => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </Select>
                    </div>
                  )}
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>{industryConfig.fields.installDate.label}</div>
                    <input type="date" className="jb-date" style={inputStyle} value={form.install_date} onChange={e => setForm(p => ({ ...p, install_date: e.target.value }))} />
                  </div>
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>Warranty expiry</div>
                    <input type="date" className="jb-date" style={inputStyle} value={form.warranty_expiry} onChange={e => setForm(p => ({ ...p, warranty_expiry: e.target.value }))} />
                  </div>
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>Service interval</div>
                    <Select style={inputStyle} value={form.service_interval_months} onChange={e => setForm(p => ({ ...p, service_interval_months: e.target.value }))}>
                      {intervalOptions(form.service_interval_months).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </Select>
                  </div>
                  <div>
                    <div style={{ ...TYPE.label, marginBottom: '6px' }}>Reminder lead</div>
                    <Select style={inputStyle} value={form.reminder_lead_days} onChange={e => setForm(p => ({ ...p, reminder_lead_days: e.target.value }))}>
                      <option value="14">14 days before</option>
                      <option value="28">28 days before</option>
                      <option value="42">42 days before</option>
                      <option value="56">56 days before</option>
                    </Select>
                  </div>
                </div>
              </div>

              <div style={fieldBox}>
                <div style={{ ...TYPE.label, marginBottom: '10px' }}>Job notes</div>
                <textarea
                  style={textareaStyle}
                  value={form.notes}
                  onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder="Add notes, service context, access instructions, parts needed..."
                />
              </div>
            </>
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
          {!editing ? (
            <>
              <button
                onClick={() => setEditing(true)}
                style={{
                  height: '44px',
                  borderRadius: '12px',
                  border: 'none',
                  background: TEAL,
                  color: WHITE,
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  fontFamily: FONT,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                Edit job
              </button>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile && customer?.phone ? '1fr 1fr' : '1fr', gap: '8px' }}>
              <button
                onClick={() => router.push('/dashboard/jobs/add')}
                style={{
                  height: '44px',
                  minWidth: 0,
                  padding: '0 10px',
                  borderRadius: '12px',
                  border: `1px solid ${BORDER}`,
                  background: WHITE,
                  color: TEXT2,
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontFamily: FONT,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                Add another job
              </button>

              {customer?.phone && (
                <a
                  href={`tel:${customer.phone}`}
                  style={{
                    height: '44px',
                  minWidth: 0,
                  padding: '0 10px',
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
                  Call {customer.first_name}
                </a>
              )}
              </div>
            </>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 2fr' : '1fr', gap: '8px' }}>
              {saveError && <div role="alert" style={{ gridColumn: '1 / -1', fontSize: '13px', fontWeight: 700, color: RED }}>{saveError}</div>}
              <button
                onClick={saveJob}
                disabled={saving}
                style={{
                  height: '44px',
                  borderRadius: '12px',
                  border: 'none',
                  background: TEAL,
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
                  order: isMobile ? 2 : 0,
                }}
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>

              <button
                onClick={() => { setEditing(false); setSaveError('') }}
                style={{
                  order: isMobile ? 1 : 0,
                  height: '44px',
                  borderRadius: '12px',
                  border: `1px solid ${BORDER}`,
                  background: WHITE,
                  color: TEXT2,
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontFamily: FONT,
                }}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {servicing && (
        <MarkServicedModal
          job={job}
          onClose={() => setServicing(false)}
          onSaved={next => {
            setServicing(false)
            onSaved({ ...job, next_service_date: next })
            setSaved(true)
            setTimeout(() => setSaved(false), 2500)
          }}
        />
      )}

      <ContactDrawer
        customer={customer || {}}
        jobType={job.equipment_type || job.brand}
        isOpen={showContact}
        onClose={() => setShowContact(false)}
        isMobile={isMobile}
      />
    </>
  )
}

function QrModal({
  job,
  onClose,
  onCreated,
}: {
  job: any
  onClose: () => void
  onCreated: (updated: any) => void
}) {
  const [dataUrl, setDataUrl] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const customer = job.customers
  const name = customer ? `${customer.first_name || ''} ${customer.last_name || ''}`.trim() : 'Unknown customer'
  const jobLine = `${job.brand || 'TBC'}${job.model ? ` ${job.model}` : ''}`
  const registerUrl = job.qr_code_token ? `${typeof window !== 'undefined' ? window.location.origin : ''}/register/${job.qr_code_token}` : ''

  useEffect(() => {
    let cancelled = false
    if (!registerUrl) {
      setDataUrl('')
      return
    }
    // The QR library is only fetched when a code is actually drawn
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(registerUrl, { width: 260, margin: 1 })).then(url => {
      if (!cancelled) setDataUrl(url)
    })
    return () => {
      cancelled = true
    }
  }, [registerUrl])

  async function createQr() {
    setCreating(true)
    setError('')
    const token = crypto.randomUUID()
    const { error: err } = await supabase.from('jobs').update({ qr_code_token: token }).eq('id', job.id)
    setCreating(false)
    if (err) {
      setError('Could not create the QR code. Please try again.')
      return
    }
    onCreated({ id: job.id, qr_code_token: token })
  }

  function saveQr() {
    if (!dataUrl) return
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `qr-${name.replace(/\s+/g, '-').toLowerCase()}.png`
    a.click()
  }

  function printQr() {
    if (!dataUrl) return
    const w = window.open('', '_blank', 'width=480,height=640')
    if (!w) return
    // Anyone holding the QR sticker can set the customer's name, and this window runs as the app, so every piece
    // of text is made harmless before it is written in
    const text = (s: string) => s.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)
    w.document.write(
      `<html><head><title>QR - ${text(name)}</title></head><body style="font-family:sans-serif;text-align:center;padding:40px"><h2 style="margin:0 0 4px">${text(name)}</h2><p style="margin:0 0 24px;color:#64748B">${text(jobLine)}</p><img src="${dataUrl}" style="width:320px;height:320px" /></body></html>`
    )
    w.document.close()
    w.focus()
    let printed = false
    const print = () => {
      if (printed) return
      printed = true
      w.print()
    }
    w.onload = print
    setTimeout(print, 400)
  }

  return (
    <Modal
      title="QR code"
      size="sm"
      busy={creating}
      onClose={onClose}
      footer={
        job.qr_code_token ? (
          <>
            <button type="button" onClick={saveQr} disabled={!dataUrl} style={{ ...BTN.secondary, ...(!dataUrl ? BTN.disabled : {}) }}>Save</button>
            <button type="button" onClick={printQr} disabled={!dataUrl} style={{ ...BTN.primary, ...(!dataUrl ? BTN.disabled : {}) }}>Print</button>
          </>
        ) : (
          <button type="button" onClick={createQr} disabled={creating} style={{ ...BTN.primary, ...(creating ? BTN.disabled : {}) }}>
            {creating ? 'Creating...' : 'Create QR code'}
          </button>
        )
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: TEXT2, textAlign: 'center', overflowWrap: 'anywhere' }}>{name} · {jobLine}</div>
        {job.qr_code_token ? (
          <>
            <div style={{ width: 260, height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${BORDER}`, borderRadius: 14, background: WHITE }}>
              {dataUrl ? <img src={dataUrl} alt={`QR code for ${name}`} style={{ width: 240, height: 240 }} /> : <span style={{ fontSize: 12, color: TEXT3 }}>Generating...</span>}
            </div>
            <div style={{ fontSize: 12, color: TEXT3, textAlign: 'center' }}>Customers scan this to register their equipment.</div>
          </>
        ) : (
          <>
            <div style={{ width: 260, maxWidth: '100%', height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', border: `1px dashed ${BORDER}`, borderRadius: 14, color: TEXT3, fontSize: 13, fontWeight: 600, padding: '0 24px' }}>
              This job doesn’t have a QR code yet.
            </div>
            {error && <div style={{ fontSize: 12, color: RED, fontWeight: 600 }}>{error}</div>}
          </>
        )}
      </div>
    </Modal>
  )
}

export default function JobsPage() {
  const router = useRouter()
  const isMobile = useIsMobile()
  const [jobs, setJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [statusTab, setStatusTab] = useState('all')
  const [selectedJob, setSelectedJob] = useState<any | null>(null)
  const [qrJobId, setQrJobId] = useState<string | null>(null)

  // Keep the device's copy in step with what is on screen (including edits made here)

  const uid = useRef('')

  useCachedStart<any>('jobs', cached => {
    setJobs(cached.jobs)
    setLoading(false)
  })

  useEffect(() => {

    if (!loading && uid.current) writeCache('jobs', uid.current, { jobs })

  }, [loading, jobs])


  const live = useLiveTick(['jobs', 'customers'])
  useLinkParam('tab', jobs, tab => {
    setStatusTab(tab)
    return true
  })
  useLinkParam('open', jobs, id => {
    const found = jobs.find(j => j.id === id)
    if (found) setSelectedJob(found)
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
      const cached = readCache<any>('jobs', session.user.id)
      if (cached) {
        setJobs(cached.jobs)
        setLoading(false)
      }
      const { data: userData } = await getUserRow(session.user.id)
      if (!userData) {
        setLoading(false)
        return
      }
      const { data, error } = await supabase
        .from('jobs')
        .select(`*, customers ( id, first_name, last_name, phone, email, suburb, address ), customer_sites ( label, address, suburb, state, postcode )`)
        .eq('business_id', userData.business_id)
        .order('install_date', { ascending: false })
      if (!error) setJobs(data || [])
      setLoading(false)
    }
    load()
  }, [router, live])

  useEffect(() => {
    setSelectedJob((current: any) => (current ? jobs.find(j => j.id === current.id) || current : current))
  }, [jobs])

  const { business } = useBusinessData()
  const industryConfig = getIndustry(business?.industry)
  const equipmentTypes = ['all', ...industryConfig.equipmentTypes.map(t => t.value)]

  const filtered = useMemo(() => {
    return jobs.filter(j => {
      const name = `${j.customers?.first_name || ''} ${j.customers?.last_name || ''}`.trim()
      const matchSearch = search
        ? `${name} ${j.brand || ''} ${j.model || ''} ${j.customers?.suburb || ''} ${j.customers?.phone || ''}`
            .toLowerCase()
            .includes(search.toLowerCase())
        : true
      const matchType = filterType === 'all' ? true : j.equipment_type === filterType
      const days = daysUntilService(j)
      const matchStatus =
        statusTab === 'all'
          ? true
          : statusTab === 'overdue'
          ? days !== null && days < 0
          : statusTab === 'due-soon'
          ? days !== null && days >= 0 && days <= 30
          : days !== null && days > 30
      return matchSearch && matchType && matchStatus
    })
  }, [jobs, search, filterType, statusTab])

  function serviceMeta(job: any) {
    const bucket = serviceBucket(job)
    const days = daysUntilService(job)
    const next = nextServiceDate(job) ? formatDate(nextServiceDate(job)) : null
    const isDueSoon = bucket === 'due_soon'
    const isOverdue = bucket === 'overdue'
    const serviceLabel = SERVICE_LABEL[bucket]
    return { days, next, bucket, isDueSoon, isOverdue, serviceLabel }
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

  const overdueCount = jobs.filter(j => {
    const d = daysUntilService(j)
    return d !== null && d < 0
  }).length

  const dueSoonCount = jobs.filter(j => {
    const d = daysUntilService(j)
    return d !== null && d >= 0 && d <= 30
  }).length

  const upToDateCount = jobs.filter(j => {
    const d = daysUntilService(j)
    return d !== null && d > 30
  }).length

  const statusTabs = [
    { value: 'all', label: 'All jobs', count: jobs.length },
    { value: 'overdue', label: 'Overdue', count: overdueCount },
    { value: 'due-soon', label: 'Due soon', count: dueSoonCount },
    { value: 'scheduled', label: 'On track', count: upToDateCount },
  ]

  const currentJobs = jobs.filter(j => inRange(j.install_date, startCurrent30, now)).length
  const prevJobs = jobs.filter(j => inRange(j.install_date, startPrev30, startCurrent30)).length

  const currentDue = jobs.filter(j => {
    const d = daysUntilService(j)
    return d !== null && d >= 0 && d <= 30 && inRange(j.install_date, startCurrent30, now)
  }).length
  const prevDue = jobs.filter(j => {
    const d = daysUntilService(j)
    return d !== null && d >= 0 && d <= 30 && inRange(j.install_date, startPrev30, startCurrent30)
  }).length

  const currentCustomers = new Set(
    jobs.filter(j => inRange(j.install_date, startCurrent30, now)).map(j => j.customer_id)
  ).size
  const prevCustomers = new Set(
    jobs.filter(j => inRange(j.install_date, startPrev30, startCurrent30)).map(j => j.customer_id)
  ).size

  const jobsDelta = pctChange(currentJobs, prevJobs)
  const dueDelta = pctChange(currentDue, prevDue)
  const customersDelta = pctChange(currentCustomers, prevCustomers)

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

  const btnPrimary: React.CSSProperties = {
    height: '34px',
    padding: '0 14px',
    border: 'none',
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    color: WHITE,
    background: TEAL,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '7px',
    whiteSpace: 'nowrap',
    transition: 'opacity 0.12s',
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

  const btnMobilePrimary: React.CSSProperties = {
    ...btnMobileSm,
    background: TEAL,
    border: `1px solid ${TEAL}`,
    color: WHITE,
  }

  const statChips = [
    {
      label: 'Total jobs',
      trend: monthlyTrend(jobs, j => j.created_at),
      value: jobs.length,
      sub: `${jobsDelta >= 0 ? '+' : ''}${jobsDelta}% last 30 days`,
      onClick: () => { setFilterType('all'); setStatusTab('all') },
    },
    {
      label: 'Due soon',
      value: dueSoonCount,
      sub: `${dueDelta >= 0 ? '+' : ''}${dueDelta}% last 30 days`,
      onClick: () => setStatusTab('due-soon'),
    },
    {
      label: 'Overdue',
      value: overdueCount,
      sub: overdueCount > 0 ? 'Needs attention' : 'All clear',
      onClick: () => setStatusTab('overdue'),
    },
    {
      label: 'Customers',
      value: new Set(jobs.map(j => j.customer_id)).size,
      sub: `${customersDelta >= 0 ? '+' : ''}${customersDelta}% last 30 days`,
      onClick: () => router.push('/dashboard/customers'),
    },
  ]

  function updateJobInList(updatedJob: any) {
    setJobs(prev => prev.map(j => (j.id === updatedJob.id ? { ...j, ...updatedJob } : j)))
    setSelectedJob((prev: any) => (prev && prev.id === updatedJob.id ? { ...prev, ...updatedJob } : prev))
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
          <h1 style={{ fontSize: isMobile ? '20px' : '22px', fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>
            Jobs
          </h1>
          {/* Labels only: this page is kept icon-free */}
          <HeaderToolbar
            isMobile={isMobile}
            search={{ value: search, onChange: setSearch, placeholder: 'Search...' }}
            items={[
              { label: 'QR codes', onClick: () => router.push('/dashboard/qrcodes') },
              { label: 'Add job', tone: 'primary', onClick: () => router.push('/dashboard/jobs/add') },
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

          <DataList<any>
            title="All jobs"
            isMobile={isMobile}
            rows={filtered}
            rowKey={job => job.id}
            loading={loading}
            loadingText="Loading jobs..."
            emptyText={jobs.length ? 'No jobs match this filter.' : 'No jobs yet. Add your first job or convert a lead to get started.'}
            onRowClick={job => setSelectedJob(job)}
            rowActions={() => [{ label: 'View / edit job', onClick: job => setSelectedJob(job) }]}
            tabs={statusTabs}
            activeTab={statusTab}
            onTabChange={setStatusTab}
            filters={
              <Select
                value={filterType}
                onChange={e => setFilterType(e.target.value)}
                style={{
                  height: '38px',
                  minWidth: '180px',
                  padding: '0 12px',
                  borderRadius: '12px',
                  border: `1px solid ${BORDER}`,
                  background: '#F8FAFC',
                  color: TEXT2,
                  fontSize: '12px',
                  fontWeight: 700,
                  fontFamily: FONT,
                  outline: 'none',
                }}
              >
                {equipmentTypes.map(t => (
                  <option key={t} value={t}>
                    {t === 'all' ? 'All types' : getEquipmentLabel(t)}
                  </option>
                ))}
              </Select>
            }
            renderMobile={job => {
              const c = job.customers
              const name = (c ? `${c.first_name} ${c.last_name}`.trim() : '') || 'Unknown customer'
              const m = serviceMeta(job)
              const t = timingText(job)
              const what = [`${job.brand || 'TBC'}${job.model ? ` ${job.model}` : ''}`, getEquipmentLabel(job.equipment_type) || ''].filter(Boolean).join(' · ')
              const timingColor = m.isOverdue ? '#B42318' : TEXT
              return (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, letterSpacing: '-0.02em', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                    <StatusPill label={m.serviceLabel} tone={m.isOverdue ? 'danger' : m.isDueSoon ? 'warn' : m.next ? 'success' : 'neutral'} />
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: TEXT2, marginTop: 6 }}>{what}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: TEXT3, marginTop: 2 }}>{[c?.suburb, job.install_location].filter(Boolean).join(' · ') || 'No location saved'}</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: timingColor, marginTop: 8 }}>
                    {t.headline}
                    {t.sub && <span style={{ fontWeight: 600, color: TEXT3 }}> · {t.sub}</span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginTop: 4 }}>
                    {c?.phone && (
                      <a href={`tel:${c.phone}`} onClick={e => e.stopPropagation()} style={{ fontSize: 13, fontWeight: 700, color: TEAL_DARK, textDecoration: 'none', minHeight: 36, display: 'inline-flex', alignItems: 'center' }}>
                        Call {c.phone}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation()
                        setQrJobId(job.id)
                      }}
                      style={{ border: 'none', background: 'transparent', padding: 0, minHeight: 36, display: 'inline-flex', alignItems: 'center', fontFamily: FONT, fontSize: 13, fontWeight: 700, color: job.qr_code_token ? TEAL_DARK : TEXT3, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 3 }}
                    >
                      {job.qr_code_token ? 'View QR' : 'Create QR'}
                    </button>
                  </div>
                </div>
              )
            }}
            columns={[
              {
                key: 'customer',
                label: 'Customer',
                width: 'minmax(0,1.3fr)',
                render: job => {
                  const c = job.customers
                  const name = c ? `${c.first_name} ${c.last_name}`.trim() : 'Unknown customer'
                  return <PersonCell name={name || 'Unknown customer'} sub={[c?.phone || 'No phone saved', c?.suburb].filter(Boolean).join(' · ')} />
                },
              },
              {
                key: 'job',
                label: 'Job',
                width: 'minmax(0,1.4fr)',
                render: job => (
                  <TitleCell
                    title={`${job.brand || 'TBC'}${job.model ? ` ${job.model}` : ''}${job.capacity_kw ? ` · ${formatCapacity(job.capacity_kw, business?.industry)}` : ''}`}
                    sub={[getEquipmentLabel(job.equipment_type) || 'Other', job.install_location].filter(Boolean).join(' · ')}
                  />
                ),
              },
              {
                key: 'qr',
                label: 'QR code',
                width: '110px',
                render: job => (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation()
                      setQrJobId(job.id)
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      color: job.qr_code_token ? TEAL_DARK : TEXT3,
                      fontFamily: FONT,
                      fontSize: '12px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      textUnderlineOffset: '3px',
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                      <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M20 20h.01M17 20v-3" />
                    </svg>
                    {job.qr_code_token ? 'View QR' : 'Create QR'}
                  </button>
                ),
              },
              {
                key: 'next',
                label: 'Next service',
                width: '130px',
                mobileLabel: 'Next',
                render: job => <TextCell>{serviceMeta(job).next || '-'}</TextCell>,
              },
              {
                key: 'status',
                label: 'Status',
                width: '120px',
                mobileHeader: true,
                render: job => {
                  const m = serviceMeta(job)
                  return <StatusPill label={m.serviceLabel} tone={m.isOverdue ? 'danger' : m.isDueSoon ? 'warn' : m.next ? 'success' : 'neutral'} />
                },
              },
            ]}
          />
        </div>
      </div>

      {qrJobId && jobs.find(j => j.id === qrJobId) && (
        <QrModal
          job={jobs.find(j => j.id === qrJobId)}
          onClose={() => setQrJobId(null)}
          onCreated={updateJobInList}
        />
      )}

      {selectedJob && (
        <JobDrawer
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          isMobile={isMobile}
          onSaved={updateJobInList}
        />
      )}
    </div>
  )
}
