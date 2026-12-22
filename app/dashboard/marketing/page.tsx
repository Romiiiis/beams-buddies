'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { PageSkeleton } from '@/components/Skeleton'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { EMAIL_STYLE, senderFrom } from '@/lib/automation-email'
import { useBusinessData } from '@/lib/business-context'
import { LockedCard } from '@/components/LockedCard'
import { FEATURE_PLAN_HINT, lockedMessage, type FeatureKey } from '@/lib/entitlements'
import { unsubscribedEmails } from '@/lib/unsubscribed'
import { renderEmail, sampleContent, type EmailKind } from '@/lib/email-theme'
import { nextServiceDate, toYMD } from '@/lib/service'
import { automationProfile, emailSample } from '@/lib/industry-automation'
import { AUTOMATION_DAY_OPTIONS, AUTOMATION_DEFAULT_DAYS, AUTOMATION_WHEN, dayWord, overdueDue, quoteDue, reviewDue, serviceDue, visitDue, type AutomationKind } from '@/lib/automation-rules'
import { Select } from '@/components/Select'
import { applyCopy, COPY_LIMITS, type EmailCopy } from '@/lib/email-copy'
import { FIELD, FIELD_TEXTAREA } from '@/components/forms'
import { useIsMobile } from '@/lib/use-is-mobile'
import { CustomPanel, CustomSwitch, EMPTY_CUSTOM, customKey, rowToDraft, useCustomAutomations, type CustomDraft } from '@/components/CustomAutomations'
import { customWhen } from '@/lib/custom-automation'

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

type Automation = {
  id: string
  name: string
  channels: string
  blurb: string
  live: boolean
  href?: string
  action?: string
}

const AUTOMATIONS: Automation[] = [
  { id: 'service', name: 'Service reminder', channels: 'Email', blurb: 'Emails customers before their service is due, so they can book in.', live: true, href: '/dashboard/schedule', action: 'Open service schedule' },
  { id: 'visit', name: 'Visit reminder', channels: 'Email', blurb: 'Emails customers before a booked visit, with the day, time and address.', live: true, href: '/dashboard/calendar', action: 'Open calendar' },
  { id: 'overdue', name: 'Overdue invoice nudge', channels: 'Email', blurb: 'Emails the invoice again when it is late and still unpaid.', live: true, href: '/dashboard/invoices', action: 'Open invoices' },
  { id: 'quote', name: 'Quote follow-up', channels: 'Email', blurb: 'Checks in on quotes that have not had a reply.', live: true, href: '/dashboard/quotes', action: 'Open quotes' },
  { id: 'review', name: 'Review request', channels: 'Email', blurb: 'Asks customers for a Google review after an install.', live: true, href: '/dashboard/settings', action: 'Open settings' },
]

type RecentMessage = { key: string; id: string; source: 'reminder_emails' | 'automation_log' | 'visit_messages'; kind: string; to_email: string; subject: string; sent_at: string }

const card: React.CSSProperties = { background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: 'hidden' }
const cardTitle: React.CSSProperties = { fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em' }

function Pill({ children, tone }: { children: React.ReactNode; tone: 'live' | 'soon' | 'chan' }) {
  const t = tone === 'live' ? { bg: TEAL_LIGHT, fg: TEAL_DARK } : tone === 'soon' ? { bg: '#F1F5F9', fg: '#64748B' } : { bg: '#F3F4F6', fg: TEXT2 }
  return <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: t.bg, color: t.fg, whiteSpace: 'nowrap' }}>{children}</span>
}

function Switch({ on, label, onChange, locked }: { on: boolean; label: string; onChange: () => void; locked?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={e => { e.stopPropagation(); onChange() }}
      style={{ width: 44, height: 26, borderRadius: 13, border: 'none', padding: 3, background: on && !locked ? TEAL : '#CBD5E1', opacity: locked ? 0.55 : 1, cursor: locked ? 'not-allowed' : 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: on ? 'flex-end' : 'flex-start' }}
    >
      <span style={{ width: 20, height: 20, borderRadius: 10, background: WHITE, display: 'block' }} />
    </button>
  )
}

function fmtDate(iso: string) {
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function MarketingPage() {
  const router = useRouter()
  const isMobile = useIsMobile()
  const [loading, setLoading] = useState(true)
  const [jobs, setJobs] = useState<any[]>([])
  const [invoices, setInvoices] = useState<any[]>([])
  const [recent, setRecent] = useState<RecentMessage[]>([])
  const [openMsg, setOpenMsg] = useState<string | null>(null)
  const [bodies, setBodies] = useState<Record<string, string | null>>({})
  const [business, setBusiness] = useState<any>(null)
  const [settings, setSettings] = useState<any>(null)
  const [sel, setSel] = useState('service')
  const [mobileOpen, setMobileOpen] = useState<string | null>(null)
  const [cDraft, setCDraft] = useState<CustomDraft | null>(null)
  const [enabled, setEnabled] = useState<Record<string, boolean>>({})
  const { entitlements, business: ctxBusiness } = useBusinessData()
  // What the repeat visit is called depends on the trade: a service, a treatment, a clean, a safety check...
  const word = automationProfile(ctxBusiness?.industry).word
  const Word = word.charAt(0).toUpperCase() + word.slice(1)
  const automations = useMemo(() => AUTOMATIONS.map(a => (a.id === 'service' ? { ...a, name: `${Word} reminder`, blurb: `Emails customers before their ${word} is due, so they can book in.` } : a)), [word, Word])
  const whenAfter = (id: string) => (id === 'service' ? `days before a ${word} is due` : AUTOMATION_WHEN[id as AutomationKind].after)
  // Which plan feature each automation needs. Locked ones cannot be switched on (the server checks too).
  const needsFeature: Record<string, FeatureKey> = { service: 'service_reminders', visit: 'service_reminders', overdue: 'overdue_reminders', quote: 'document_emails', review: 'review_requests' }
  const isLocked = (kind: string) => !entitlements.has(needsFeature[kind])
  const [daysSel, setDaysSel] = useState<Record<string, number>>({})
  const [bizId, setBizId] = useState('')
  const custom = useCustomAutomations(bizId)
  const [quotes, setQuotes] = useState<any[]>([])
  const [autoLog, setAutoLog] = useState<any[]>([])
  const [saveError, setSaveError] = useState('')
  // The business's own wording: what is saved, what is being typed, and whether the editor is open
  const [copySaved, setCopySaved] = useState<Record<string, EmailCopy>>({})
  const [draft, setDraft] = useState<EmailCopy | null>(null)
  const [editing, setEditing] = useState(false)
  const [savingCopy, setSavingCopy] = useState(false)
  const [visits, setVisits] = useState<any[]>([])
  const [visitSent, setVisitSent] = useState<Set<string>>(new Set())
  const [optedOut, setOptedOut] = useState<Set<string>>(new Set())

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/login'); return }
      const { data: u } = await getUserRow(session.user.id)
      if (!u?.business_id) { setLoading(false); return }
      const bid = u.business_id
      setBizId(bid)
      const since = new Date(Date.now() - 30 * 86400000).toISOString()
      const nowIso = new Date().toISOString()
      const cust = 'customers(email)'
      // Only what the "Next" lines and the message list need: a few columns each, filtered in the database
      const [j, i, r, b, s, st, lg, rc, qs, vs, vr, vm, un] = await Promise.all([
        supabase.from('jobs').select(`id, install_date, next_service_date, service_interval_months, ${cust}`).eq('business_id', bid),
        supabase.from('invoices').select(`id, status, total, amount_paid, due_date, ${cust}`).eq('business_id', bid).in('status', ['sent', 'overdue']),
        supabase.from('reminder_emails').select('id, to_email, subject, sent_at').eq('business_id', bid).gte('sent_at', since).order('sent_at', { ascending: false }).limit(8),
        supabase.from('businesses').select('name, phone, email, logo_url, timezone').eq('id', bid).single(),
        supabase.from('business_settings').select('google_review_url').eq('business_id', bid).maybeSingle(),
        supabase.from('automation_settings').select('kind, enabled, days, subject, intro, closing').eq('business_id', bid),
        supabase.from('automation_log').select('kind, ref_id, cycle').eq('business_id', bid).order('sent_at', { ascending: false }).limit(1000),
        supabase.from('automation_log').select('id, kind, to_email, subject, sent_at').eq('business_id', bid).gte('sent_at', since).order('sent_at', { ascending: false }).limit(8),
        supabase.from('quotes').select(`id, status, created_at, ${cust}`).eq('business_id', bid).eq('status', 'sent'),
        supabase.from('job_visits').select(`id, status, start_at, ${cust}`).eq('business_id', bid).eq('status', 'scheduled').gt('start_at', nowIso).lt('start_at', new Date(Date.now() + 10 * 86400000).toISOString()),
        supabase.from('visit_reminders').select('visit_id, for_start').eq('business_id', bid).gte('for_start', new Date(Date.now() - 86400000).toISOString()),
        supabase.from('visit_messages').select('id, kind, to_email, subject, sent_at').eq('business_id', bid).gte('sent_at', since).order('sent_at', { ascending: false }).limit(8),
        unsubscribedEmails(supabase, bid),
      ])
      const merged: RecentMessage[] = [
        ...(r.data || []).map((m: any) => ({ ...m, key: `reminder_emails:${m.id}`, source: 'reminder_emails' as const, kind: 'service' })),
        ...(rc.data || []).map((m: any) => ({ ...m, key: `automation_log:${m.id}`, source: 'automation_log' as const })),
        ...(vm.data || []).map((m: any) => ({ ...m, key: `visit_messages:${m.id}`, source: 'visit_messages' as const, kind: m.kind === 'reminder' ? 'visit' : m.kind })),
      ]
      setRecent(merged.sort((x, y) => (x.sent_at < y.sent_at ? 1 : -1)).slice(0, 8))
      setVisits(vs.data || [])
      setOptedOut(un || new Set())
      setQuotes(qs.data || [])
      setVisitSent(new Set((vr.data || []).map((m: any) => `${m.visit_id}:${new Date(m.for_start).toISOString()}`)))
      setCopySaved(Object.fromEntries((st.data || []).map((x: any) => [x.kind, { subject: x.subject, intro: x.intro, closing: x.closing }])))
      setDaysSel(Object.fromEntries((st.data || []).filter((x: any) => x.days).map((x: any) => [x.kind, x.days])))
      setEnabled(Object.fromEntries((st.data || []).map((x: any) => [x.kind, !!x.enabled])))
      setAutoLog(lg.data || [])
      setJobs(j.data || [])
      setInvoices(i.data || [])
      setBusiness(b.data)
      setSettings(s.data)
      setLoading(false)
    }
    load()
  }, [router])

  const sender = useMemo(() => senderFrom(business), [business])

  // The preview uses an example customer with your real business name, logo and contact details
  const cur = automations.find(a => a.id === sel) || automations[0]
  const liveCopy = editing && draft ? draft : copySaved[cur.id]
  const trade = useMemo(() => emailSample(ctxBusiness?.industry), [ctxBusiness?.industry])
  const content = useMemo(() => applyCopy(sampleContent(cur.id as EmailKind, sender, undefined, trade), sender, liveCopy), [cur.id, sender, liveCopy, trade])
  const standard = useMemo(() => sampleContent(cur.id as EmailKind, sender, undefined, trade), [cur.id, sender, trade])
  const emailDoc = useMemo(() => renderEmail(EMAIL_STYLE, cur.id === 'service' || cur.id === 'review' ? { ...content, unsubscribeUrl: '#' } : content, sender), [cur.id, content, sender])
  const emailSubject = content.subject

  const daysOf = (kind: string) => daysSel[kind] ?? AUTOMATION_DEFAULT_DAYS[kind as AutomationKind]

  async function save(kind: string, on: boolean, days: number, undo: () => void) {
    if (!bizId) return
    setSaveError('')
    const { error } = await supabase.from('automation_settings').upsert({ business_id: bizId, kind, enabled: on, days, updated_at: new Date().toISOString() }, { onConflict: 'business_id,kind' })
    if (error) {
      undo()
      setSaveError(`Could not save that change: ${error.message}`)
    }
  }

  function openEditor() {
    const c = copySaved[cur.id] || {}
    setDraft({ subject: c.subject || '', intro: c.intro || '', closing: c.closing || '' })
    setEditing(true)
  }

  async function saveCopy(reset = false) {
    if (!bizId || !draft) return
    setSavingCopy(true)
    setSaveError('')
    const next: EmailCopy = reset ? { subject: null, intro: null, closing: null } : { subject: draft.subject?.trim() || null, intro: draft.intro?.trim() || null, closing: draft.closing?.trim() || null }
    const { error } = await supabase.from('automation_settings').upsert({ business_id: bizId, kind: cur.id, enabled: !!enabled[cur.id], days: daysOf(cur.id), ...next, updated_at: new Date().toISOString() }, { onConflict: 'business_id,kind' })
    setSavingCopy(false)
    if (error) {
      setSaveError(`Could not save the wording: ${error.message}`)
      return
    }
    setCopySaved(prev => ({ ...prev, [cur.id]: next }))
    setEditing(false)
  }

  function toggle(kind: string) {
    if (isLocked(kind)) { setSaveError(lockedMessage(needsFeature[kind])); return }
    const next = !enabled[kind]
    setEnabled(prev => ({ ...prev, [kind]: next }))
    save(kind, next, daysOf(kind), () => setEnabled(prev => ({ ...prev, [kind]: !next })))
  }

  function changeDays(kind: string, n: number) {
    const before = daysOf(kind)
    setDaysSel(prev => ({ ...prev, [kind]: n }))
    save(kind, !!enabled[kind], n, () => setDaysSel(prev => ({ ...prev, [kind]: before })))
  }

  // Customers who would get this email on the next run (has an email, not already sent)
  const alreadySent = useMemo(() => new Set(autoLog.map(l => `${l.kind}:${l.ref_id}:${l.cycle || ''}`)), [autoLog])
  function eligibleCount(kind: AutomationKind) {
    const d = daysOf(kind)
    const hasEmail = (c: any) => !!String(c?.email || '').trim()
    // Unsubscribed customers get no reminders or review requests, so they are not counted
    const wants = (c: any) => hasEmail(c) && !optedOut.has(String(c.email).trim().toLowerCase())
    if (kind === 'service') return jobs.filter(j => wants(j.customers) && serviceDue(j, d) && !alreadySent.has(`service:${j.id}:${nextServiceDate(j) ? toYMD(nextServiceDate(j)!) : ''}`)).length
    if (kind === 'overdue') return invoices.filter(i => hasEmail(i.customers) && overdueDue(i, d) && !alreadySent.has(`overdue:${i.id}:`)).length
    if (kind === 'quote') return quotes.filter(q => hasEmail(q.customers) && quoteDue(q, d) && !alreadySent.has(`quote:${q.id}:`)).length
    if (kind === 'visit') {
      const tz = business?.timezone || 'Australia/Sydney'
      const ymdIn = (d: Date) => {
        try {
          return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
        } catch {
          return toYMD(d)
        }
      }
      const asDay = (ymd: string) => {
        const [y, m, dd] = ymd.split('-').map(Number)
        return new Date(y, m - 1, dd)
      }
      const now = new Date()
      const today = asDay(ymdIn(now))
      return visits.filter(v => hasEmail(v.customers) && visitDue(v, d, today, now, iso => asDay(ymdIn(new Date(iso)))) && !visitSent.has(`${v.id}:${new Date(v.start_at).toISOString()}`) && !alreadySent.has(`visit:${v.id}:${new Date(v.start_at).toISOString()}`)).length
    }
    const url = String(settings?.google_review_url || '').trim()
    if (!/^https:\/\//i.test(url)) return 0
    return jobs.filter(j => wants(j.customers) && reviewDue(j, d) && !alreadySent.has(`review:${j.id}:`)).length
  }

  const KIND_LABEL: Record<string, string> = { custom: 'Custom automation', service: `${Word} reminder`, visit: 'Visit reminder', overdue: 'Overdue invoice', quote: 'Quote follow-up', review: 'Review request', on_the_way: 'On my way', moved: 'Visit moved' }

  /** Open or close a message; its wording is fetched the first time it is opened. */
  async function toggleMessage(m: RecentMessage) {
    if (openMsg === m.key) {
      setOpenMsg(null)
      return
    }
    setOpenMsg(m.key)
    if (m.key in bodies) return
    const { data } = await supabase.from(m.source).select('body_html').eq('id', m.id).single()
    setBodies(prev => ({ ...prev, [m.key]: (data as { body_html: string | null } | null)?.body_html ?? null }))
  }

  // The daily send runs at 22:00 UTC (see vercel.json), worded in this device's own time
  function nextRun() {
    const now = new Date()
    const run = new Date(now)
    run.setUTCHours(22, 0, 0, 0)
    if (run <= now) run.setUTCDate(run.getUTCDate() + 1)
    const time = run.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(/\s/g, '')
    return `${run.toDateString() === now.toDateString() ? 'Today' : 'Tomorrow'} around ${time}`
  }

  function nextLine(a: Automation) {
    const k = a.id as AutomationKind
    if (k === 'review' && !/^https:\/\//i.test(String(settings?.google_review_url || '').trim())) return { text: 'Add your Google review link in Settings first', tone: 'warn' as const }
    if (!enabled[a.id]) return { text: 'Off, nothing will be sent', tone: 'off' as const }
    const n = eligibleCount(k)
    return { text: n > 0 ? `${nextRun()} to ${n} customer${n === 1 ? '' : 's'}` : `${nextRun()}, no one is due right now`, tone: 'on' as const }
  }

  const customAllowed = entitlements.has('custom_email_wording')
  const isCustomSel = sel.startsWith('custom:')
  function openCustom(key: string) {
    setSel(key); setEditing(false); custom.setError('')
    const id = key.slice(7)
    const row = custom.rows.find(r => r.id === id)
    setCDraft(row ? rowToDraft(row) : { ...EMPTY_CUSTOM })
    setMobileOpen(m => (m === key ? null : key))
  }
  async function saveCustom() {
    if (!cDraft) return
    const id = await custom.save(cDraft)
    if (id) { setCDraft(null); setSel('service'); setMobileOpen(null) }
  }
  async function deleteCustom() {
    if (!cDraft?.id) return
    if (!window.confirm(`Delete "${cDraft.name}"? It will stop sending. Emails it already sent are not affected.`)) return
    if (!(await custom.remove(cDraft.id))) return
    setCDraft(null); setSel('service'); setMobileOpen(null)
  }
  const customPanel = (key: string) => cDraft && sel === key ? (
    <CustomPanel draft={cDraft} setDraft={setCDraft} onSave={saveCustom} onDelete={cDraft.id ? deleteCustom : undefined}
      onCancel={() => { setCDraft(null); setSel('service'); setMobileOpen(null) }} saving={custom.saving} error={custom.error} sender={sender} isMobile={isMobile} allowed={customAllowed} />
  ) : null

  // The panel for one automation: its on/off switch, when it sends, then a Preview / Wording switch
  function renderDetail(a: Automation, compact = false) {
    const nl = nextLine(a)
    const customWording = !!(copySaved[a.id]?.subject || copySaved[a.id]?.intro || copySaved[a.id]?.closing)
    const tabBtn = (active: boolean): React.CSSProperties => ({ flex: 1, height: 36, border: 'none', borderRadius: 10, background: active ? WHITE : 'transparent', color: active ? TEXT : TEXT3, fontFamily: FONT, fontSize: 13, fontWeight: 800, cursor: 'pointer', boxShadow: active ? '0 0 0 1px #E8EDF2' : 'none' })
    return (
      <div style={{ display: 'grid', gap: 14 }}>
        {compact ? (
          <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.5 }}>{a.blurb}</div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em' }}>{a.name}</div>
              <div style={{ fontSize: 13, color: TEXT3, marginTop: 3, lineHeight: 1.5 }}>{a.blurb}</div>
              {isLocked(a.id) && <div style={{ marginTop: 8, display: 'inline-block', fontSize: 11, fontWeight: 800, color: TEAL_DARK, background: TEAL_LIGHT, borderRadius: 999, padding: '3px 10px' }}>{FEATURE_PLAN_HINT[needsFeature[a.id]] ?? 'Upgrade'} feature</div>}
            </div>
            <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
              <Switch on={!!enabled[a.id]} locked={isLocked(a.id)} label={`${a.name} automation`} onChange={() => toggle(a.id)} />
              <span style={{ fontSize: 11, fontWeight: 800, color: enabled[a.id] ? TEAL_DARK : TEXT3 }}>{enabled[a.id] ? 'ON' : 'OFF'}</span>
            </div>
          </div>
        )}

        <div style={{ border: `1px solid ${BORDER}`, borderRadius: 12, background: WHITE, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '11px 14px', fontSize: 13, color: TEXT2 }}>
            <span style={{ width: 44, color: TEXT3, fontWeight: 600 }}>Send</span>
            <Select
              value={daysOf(a.id)}
              onChange={e => changeDays(a.id, Number(e.target.value))}
              aria-label={`${a.name}: days`}
              style={{ height: 34, padding: '0 28px 0 10px', borderRadius: 10, border: `1px solid ${BORDER}`, background: '#F8FAFC', color: TEXT, fontSize: 13, fontWeight: 700, fontFamily: FONT, cursor: 'pointer' }}
            >
              {Array.from(new Set([...AUTOMATION_DAY_OPTIONS[a.id as AutomationKind], daysOf(a.id)])).sort((x, y) => x - y).map(n => <option key={n} value={n}>{dayWord(n)}</option>)}
            </Select>
            <span>{whenAfter(a.id).replace(/^days /, '')}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '11px 14px', borderTop: `1px solid ${BORDER}`, fontSize: 13, background: '#FBFCFD' }}>
            <span style={{ width: 44, color: TEXT3, fontWeight: 600, flexShrink: 0 }}>Next</span>
            <span style={{ fontWeight: 700, color: nl.tone === 'on' ? TEAL_DARK : nl.tone === 'warn' ? '#DC2626' : TEXT3 }}>{nl.text}</span>
          </div>
        </div>

        <div role="tablist" aria-label="Email view" style={{ display: 'flex', gap: 4, padding: 4, background: '#EEF1F5', borderRadius: 14 }}>
          <button type="button" role="tab" aria-selected={!editing} onClick={() => setEditing(false)} style={tabBtn(!editing)}>Preview</button>
          <button type="button" role="tab" aria-selected={editing} onClick={() => { if (!editing) openEditor() }} style={tabBtn(editing)}>Wording{customWording ? ' · edited' : ''}</button>
        </div>

        {editing ? (
          <div style={{ border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14, display: 'grid', gap: 12, background: '#FBFCFD' }}>
            <div style={{ fontSize: 12, color: TEXT3, lineHeight: 1.5 }}>
              Leave a box empty to keep the standard wording. You can use <b>{'{first}'}</b> (customer's first name), <b>{'{business}'}</b> and <b>{'{phone}'}</b>. A blank line starts a new paragraph. The details table and button stay as they are.
            </div>
            <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700, color: TEXT2 }}>
              Subject
              <input style={FIELD} maxLength={COPY_LIMITS.subject} value={draft?.subject || ''} placeholder={standard.subject} onChange={e => setDraft(d => ({ ...d, subject: e.target.value }))} />
            </label>
            <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700, color: TEXT2 }}>
              Opening message
              <textarea style={{ ...FIELD_TEXTAREA, minHeight: 90 }} maxLength={COPY_LIMITS.intro} value={draft?.intro || ''} placeholder={standard.paragraphs.join('\n\n')} onChange={e => setDraft(d => ({ ...d, intro: e.target.value }))} />
            </label>
            <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700, color: TEXT2 }}>
              Closing message
              <textarea style={{ ...FIELD_TEXTAREA, minHeight: 90 }} maxLength={COPY_LIMITS.closing} value={draft?.closing || ''} placeholder={standard.closing.join('\n\n')} onChange={e => setDraft(d => ({ ...d, closing: e.target.value }))} />
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" disabled={savingCopy} onClick={() => saveCopy()} style={{ flex: 1, minWidth: 120, height: 40, borderRadius: 10, border: 'none', background: TEAL, color: WHITE, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: FONT, opacity: savingCopy ? 0.7 : 1 }}>{savingCopy ? 'Saving...' : 'Save wording'}</button>
              <button type="button" disabled={savingCopy} onClick={() => setEditing(false)} style={{ height: 40, padding: '0 16px', borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: TEXT2, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: FONT }}>Cancel</button>
              <button type="button" disabled={savingCopy} onClick={() => saveCopy(true)} style={{ height: 40, padding: '0 16px', borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: TEXT3, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: FONT }}>Use standard wording</button>
            </div>
          </div>
        ) : (
          <div style={{ border: `1px solid ${BORDER}`, borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ padding: '8px 12px', fontSize: 12, color: TEXT2, borderBottom: `1px solid ${BORDER}`, overflowWrap: 'anywhere' }}><span style={{ color: TEXT3 }}>Subject </span><b>{emailSubject}</b></div>
            <iframe title="Email preview" srcDoc={emailDoc} sandbox="" style={{ width: '100%', height: isMobile ? 460 : 620, border: 'none', display: 'block', background: '#F4F6F8' }} />
          </div>
        )}

        {a.href && (
          <button type="button" onClick={() => router.push(a.href!)} style={{ height: 40, borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: TEXT2, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: FONT }}>
            {a.action}
          </button>
        )}
      </div>
    )
  }

  // Marketing needs the marketing emails add-on, or a plan that includes reminder automations
  if (!(entitlements.has('marketing_emails') || entitlements.has('service_reminders') || entitlements.has('overdue_reminders') || entitlements.has('review_requests'))) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <div style={{ flex: 1, minWidth: 0 }}><LockedCard feature="marketing_emails" title="Marketing" /></div>
      </div>
    )
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="report" label="Loading marketing" />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: BG }}>
        <div style={{ background: BG, borderBottom: `1px solid ${BORDER}`, padding: isMobile ? '14px 14px 12px' : '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <h1 style={{ fontSize: isMobile ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Marketing</h1>
          <HeaderToolbar
            isMobile={isMobile}
            items={[
              { label: 'Invoices', onClick: () => router.push('/dashboard/invoices') },
              { label: 'Send reminders', tone: 'primary', onClick: () => router.push('/dashboard/schedule') },
            ]}
          />
        </div>

        <div
          className="page-content"
          style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 12 : '20px 24px', display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : 48 }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr)' : 'minmax(0,380px) minmax(0,1fr)', gap: 16, alignItems: 'start' }}>
            <div style={card}>
              <div style={{ padding: '16px 18px', borderBottom: `1px solid ${BORDER}` }}>
                <div style={cardTitle}>Automations</div>
                <div style={{ marginTop: 3, fontSize: 12, color: TEXT3 }}>{isMobile ? 'Tap one to see how it works.' : 'Pick one to see when it sends and what it says.'}</div>
              </div>
              {automations.map((a, idx) => {
                const active = sel === a.id && (!isMobile || mobileOpen === a.id)
                const on = !!enabled[a.id]
                return (
                  <div key={a.id} style={{ borderTop: idx === 0 ? 'none' : `1px solid ${BORDER}` }}>
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isMobile ? mobileOpen === a.id : undefined}
                      onClick={() => { setSel(a.id); setEditing(false); setMobileOpen(m => (m === a.id ? null : a.id)) }}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(a.id); setEditing(false); setMobileOpen(m => (m === a.id ? null : a.id)) } }}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', background: active ? '#F7FCFB' : WHITE, boxShadow: sel === a.id && !isMobile ? `inset 3px 0 0 ${TEAL}` : 'none', cursor: 'pointer', fontFamily: FONT }}
                    >
                      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: on ? TEAL : '#CBD5E1', flexShrink: 0 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, letterSpacing: '-0.01em' }}>{a.name}</div>
                        <div style={{ fontSize: 12, color: TEXT3, marginTop: 2, lineHeight: 1.4 }}>
                          {isLocked(a.id) ? `${FEATURE_PLAN_HINT[needsFeature[a.id]] ?? 'Upgrade'} feature` : on ? `On · ${dayWord(daysOf(a.id))} ${whenAfter(a.id).replace(/^days /, '')}` : 'Off'}
                        </div>
                      </div>
                      <Switch on={on} locked={isLocked(a.id)} label={`${a.name} automation`} onChange={() => toggle(a.id)} />
                      {isMobile && (
                        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={TEXT3} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: mobileOpen === a.id ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s', flexShrink: 0 }}>
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      )}
                    </div>
                    {isMobile && mobileOpen === a.id && <div style={{ padding: '2px 14px 18px', background: '#F7FCFB' }}>{renderDetail(a, true)}</div>}
                  </div>
                )
              })}
              <div aria-hidden="true" style={{ height: 14, background: '#F4F6F8', borderTop: `1px solid ${BORDER}`, borderBottom: `1px solid ${BORDER}` }} />
              {custom.rows.map(r => {
                const key = customKey(r.id)
                const active = sel === key && (!isMobile || mobileOpen === key)
                return (
                  <div key={r.id} style={{ borderTop: `1px solid ${BORDER}` }}>
                    <div role="button" tabIndex={0} aria-expanded={isMobile ? mobileOpen === key : undefined}
                      onClick={() => openCustom(key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCustom(key) } }}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', background: active ? '#F7FCFB' : WHITE, boxShadow: sel === key && !isMobile ? `inset 3px 0 0 ${TEAL}` : 'none', cursor: 'pointer', fontFamily: FONT }}>
                      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: r.enabled ? TEAL : '#CBD5E1', flexShrink: 0 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, letterSpacing: '-0.01em', overflowWrap: 'anywhere' }}>{r.name}</div>
                        <div style={{ fontSize: 12, color: TEXT3, marginTop: 2, lineHeight: 1.4 }}>{r.enabled ? 'On · ' : 'Off · '}{customWhen(r.trigger, r.days)}</div>
                      </div>
                      <CustomSwitch on={r.enabled} onChange={() => custom.toggle(r)} label={`${r.name} on or off`} disabled={!customAllowed} />
                    </div>
                    {isMobile && mobileOpen === key && <div style={{ padding: '2px 14px 18px', background: '#F7FCFB' }}>{customPanel(key)}</div>}
                  </div>
                )
              })}
              <div style={{ borderTop: `1px solid ${BORDER}` }}>
                <div role="button" tabIndex={0} aria-disabled={!customAllowed} aria-expanded={isMobile ? mobileOpen === 'custom:new' : undefined}
                  onClick={() => { if (customAllowed) openCustom('custom:new') }} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && customAllowed) { e.preventDefault(); openCustom('custom:new') } }}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px', background: sel === 'custom:new' && (!isMobile || mobileOpen === 'custom:new') ? '#F7FCFB' : WHITE, boxShadow: sel === 'custom:new' && !isMobile ? `inset 3px 0 0 ${TEAL}` : 'none', cursor: customAllowed ? 'pointer' : 'not-allowed', fontFamily: FONT }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, flexShrink: 0, color: TEAL_DARK, fontWeight: 900, fontSize: 18, lineHeight: '8px', display: 'inline-block', textAlign: 'center' }}>+</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: customAllowed ? TEAL_DARK : TEXT3 }}>Add custom automation</div>
                    {!customAllowed && <div style={{ fontSize: 12, color: TEXT3, marginTop: 2 }}>{lockedMessage('custom_email_wording')}</div>}
                  </div>
                </div>
                {isMobile && mobileOpen === 'custom:new' && <div style={{ padding: '2px 14px 18px', background: '#F7FCFB' }}>{customPanel('custom:new')}</div>}
              </div>
              {saveError && <div style={{ padding: '12px 18px', fontSize: 12, fontWeight: 600, color: '#B91C1C', background: '#FEF2F2', borderTop: `1px solid ${BORDER}` }}>{saveError}</div>}
            </div>

            {!isMobile && (
              <div style={{ ...card, padding: 20 }}>
                {isCustomSel ? customPanel(sel) : renderDetail(cur)}
              </div>
            )}
          </div>

          {entitlements.has('marketing_emails') && <div style={card}>
            <div style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={cardTitle}>Promotions</div>
                <div style={{ marginTop: 4, fontSize: 12, lineHeight: 1.5, color: TEXT3 }}>Service, installation, quote and repair campaigns that fill themselves in.</div>
              </div>
              <button type="button" onClick={() => router.push('/dashboard/promotions')} style={{ height: 38, padding: '0 16px', borderRadius: 10, border: 'none', background: TEAL, color: WHITE, fontFamily: FONT, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Open promotions</button>
            </div>
          </div>}

          <div style={card}>
            <div style={{ padding: '16px 18px', borderBottom: `1px solid ${BORDER}` }}>
              <div style={cardTitle}>Recent messages</div>
            </div>
            {recent.length === 0 ? (
              <div style={{ padding: '22px 18px', fontSize: 13, color: TEXT3 }}>Nothing sent in the last 30 days. Switch an automation on, or send a reminder from the service schedule.</div>
            ) : (
              recent.map((m, idx) => {
                const open = openMsg === m.key
                const loaded = m.key in bodies
                const body = bodies[m.key]
                return (
                  <div key={m.key} style={{ borderTop: idx === 0 ? 'none' : `1px solid ${BORDER}`, background: open ? '#F7FCFB' : WHITE }}>
                    <button
                      type="button"
                      onClick={() => toggleMessage(m)}
                      aria-expanded={open}
                      style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 18px', background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: FONT }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: TEXT, overflowWrap: 'anywhere' }}>{m.subject}</div>
                        <div style={{ fontSize: 12, color: TEXT3, marginTop: 2, overflowWrap: 'anywhere' }}>{KIND_LABEL[m.kind] || 'Email'} · {m.to_email}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                        <span style={{ fontSize: 12, color: TEXT3, whiteSpace: 'nowrap' }}>{fmtDate(m.sent_at)}</span>
                        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={TEXT3} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
                          <path d="m6 9 6 6 6-6" />
                        </svg>
                      </div>
                    </button>
                    {open && (
                      <div style={{ padding: '0 18px 18px' }}>
                        <div style={{ fontSize: 12, color: TEXT3, marginBottom: 10, lineHeight: 1.6 }}>
                          Sent to <b style={{ color: TEXT2 }}>{m.to_email}</b> on {new Date(m.sent_at).toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}
                        </div>
                        {!loaded ? (
                          <div style={{ fontSize: 13, color: TEXT3 }}>Loading...</div>
                        ) : body ? (
                          <div style={{ border: `1px solid ${BORDER}`, borderRadius: 12, overflow: 'hidden' }}>
                            <iframe title="Message" srcDoc={body} sandbox="" loading="lazy" style={{ width: '100%', height: isMobile ? 480 : 560, border: 'none', display: 'block', background: '#F4F6F8' }} />
                          </div>
                        ) : (
                          <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.5, border: `1px solid ${BORDER}`, borderRadius: 12, padding: '12px 14px', background: WHITE }}>
                            The wording of this message was not kept. Jobyra started keeping copies recently, and it clears copies after 90 days.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
