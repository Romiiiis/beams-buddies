'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { PageSkeleton } from '@/components/Skeleton'
import { getIndustry } from '@/lib/industry-config'
import { ReceptionistNumber, ReceptionistPlatform, useReceptionistNumbers } from './Receptionist'

// Jobuls owner only. Change a customer's plan and add-ons, and see exactly what that gives them.
// The database checks that the signed-in user is a platform admin (supabase/migrations/20261218b and
// 20261219), so this page showing is not what protects it: anyone else who opens it just sees a message.

const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const TEAL_LIGHT = '#EBFAF7'
const TEXT = '#0B1220'
const TEXT2 = '#1F2937'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const BG = '#FAFAFA'
const WHITE = '#FFFFFF'
const AMBER = '#B91C1C'
const AMBER_BG = '#FEF2F2'
const RED = '#B91C1C'
const RED_BG = '#FEF2F2'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

const PLANS = [
  { id: 'starter', label: 'Starter', blurb: 'Quote, book, do the work and get paid.' },
  { id: 'pro', label: 'Pro', blurb: 'Save time on reminders, follow-ups and bookkeeping.' },
  { id: 'business', label: 'Business', blurb: 'See how every crew and job type is performing.' },
] as const
const BANDS = [
  { id: 'solo', label: 'Just me', users: 'up to 1 user' },
  { id: 'team_2_5', label: '2-5 people', users: 'up to 5 users' },
  { id: 'team_6_10', label: '6-10 people', users: 'up to 10 users' },
  { id: 'team_11_15', label: '11-15 people', users: 'up to 15 users' },
  { id: 'team_16_plus', label: '16+ people', users: 'no fixed limit' },
] as const
const INTERVALS = [{ id: 'monthly', label: 'Monthly' }, { id: 'annual', label: 'Annual' }] as const
const STATUSES = [
  { id: 'active', label: 'Active', blurb: 'Everything the plan includes is on.' },
  { id: 'past_due', label: 'Past due', blurb: 'A grace period. Everything stays on while you chase payment.' },
  { id: 'cancelled', label: 'Cancelled', blurb: 'Every feature turns off. Their data is kept.' },
] as const
const ADDONS = [
  { id: 'marketing_emails', label: 'Marketing add-on', unlocks: 'Promotions and the Marketing tab' },
  { id: 'ai_receptionist', label: 'AI receptionist', unlocks: 'Call and text answering, leads and bookings' },
  { id: 'ai_assistant', label: 'Voice assistant', unlocks: 'The Assistant page (included in Business)' },
  { id: 'sms_credits', label: 'Extra SMS credits', unlocks: 'Text top-ups beyond the plan allowance' },
] as const

// How the feature list is grouped on screen. Any feature not listed lands in "Other".
const GROUPS: { title: string; keys: string[] }[] = [
  { title: 'Core CRM', keys: ['customer_records', 'jobs_equipment', 'leads', 'qr_assets', 'job_templates'] },
  { title: 'Quotes, scheduling and the field', keys: ['quotes', 'scheduling', 'field_app', 'service_schedule'] },
  { title: 'Invoices and payments', keys: ['invoices', 'card_payments', 'overdue_reminders', 'accounting_sync'] },
  { title: 'Emails and messages', keys: ['document_emails', 'service_reminders', 'visit_messages', 'review_requests', 'custom_email_wording', 'sms_monthly'] },
  { title: 'Reporting and support', keys: ['reporting_basic', 'reporting_crew', 'email_support', 'priority_support'] },
  { title: 'Add-on features', keys: ['marketing_emails', 'ai_receptionist', 'ai_assistant'] },
]

const BAND_LIMIT: Record<string, number | null> = { solo: 1, team_2_5: 5, team_6_10: 10, team_11_15: 15, team_16_plus: null }

type Row = {
  id: string
  name: string
  owner_email: string | null
  plan: string
  team_band: string
  billing_interval: string
  plan_status: string
  addons: string[]
  created_at: string | null
}
type Req = { id: string; business_id: string; business_name: string; requester_email: string | null; plan: string; team_size: string; billing: string; created_at: string }
const BAND_OF_SIZE: Record<string, string> = { 'Just me': 'solo', '2-5 people': 'team_2_5', '6-10 people': 'team_6_10', '11-15 people': 'team_11_15', '16+ people': 'team_16_plus' }
// A request may hold the size as words ("6-10 people") or as its code ("team_6_10")
const bandOf = (size: string) => BAND_OF_SIZE[size] || BANDS.find(b => b.id === size)?.id || 'solo'
type Stats = { business_id: string; team_members: number; team_limit: number | null; customers: number; sms_used: number; sms_extra: number; overrides: number; industry: string | null }
type PlanFeature = { plan: string; feature_key: string; enabled: boolean; limit_value: number | null }
type AddonFeature = { addon: string; feature_key: string; enabled: boolean }
type Feature = { key: string; label: string; kind: string }
type Access = { on: boolean; via: 'plan' | 'addon' | null; addon?: string; limit: number | null }

const sameRow = (a: Row, b: Row) =>
  a.plan === b.plan && a.team_band === b.team_band && a.billing_interval === b.billing_interval && a.plan_status === b.plan_status &&
  [...a.addons].sort().join(',') === [...b.addons].sort().join(',')

function fmtDate(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
}

function Tick({ on }: { on: boolean }) {
  return on ? (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="8" cy="8" r="8" fill={TEAL_LIGHT} />
      <path d="M4.6 8.2l2.3 2.3 4.5-4.8" stroke={TEAL_DARK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="8" cy="8" r="8" fill="#F1F5F9" />
      <path d="M5.5 8h5" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

// A small flat text tag (no pill or background)
function Chip({ children, tone = 'plain' }: { children: React.ReactNode; tone?: 'plain' | 'teal' | 'amber' | 'red' | 'dark' }) {
  const fg = { plain: TEXT3, teal: TEAL_DARK, amber: RED, red: RED, dark: TEXT }[tone]
  return <span style={{ fontSize: 12.5, fontWeight: 700, color: fg, whiteSpace: 'nowrap' }}>{children}</span>
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 4, padding: 4, background: '#F1F5F9', borderRadius: 12 }}>
      {options.map(o => {
        const active = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.id)}
            style={{ flex: 1, minHeight: 40, padding: '0 10px', border: 'none', borderRadius: 9, background: active ? WHITE : 'transparent', color: active ? TEXT : TEXT3, fontFamily: FONT, fontSize: 14, fontWeight: 800, cursor: 'pointer', boxShadow: active ? `0 0 0 1px ${BORDER}` : 'none' }}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      style={{ width: 44, height: 26, borderRadius: 13, border: 'none', padding: 3, background: on ? TEAL : '#CBD5E1', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: on ? 'flex-end' : 'flex-start' }}
    >
      <span style={{ width: 20, height: 20, borderRadius: 10, background: WHITE, display: 'block' }} />
    </button>
  )
}

function Meter({ used, limit, label, note }: { used: number; limit: number | null; label: string; note?: string }) {
  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  const over = limit !== null && used > limit
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: TEXT2 }}>
        <span style={{ fontWeight: 700 }}>{label}</span>
        <span style={{ color: over ? RED : TEXT3, fontWeight: 600 }}>{used} of {limit === null ? 'no limit' : limit}</span>
      </div>
      {limit !== null && (
        <div style={{ height: 6, borderRadius: 3, background: '#E8EDF2', marginTop: 6, overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: over ? RED : TEAL }} />
        </div>
      )}
      {note && <div style={{ fontSize: 12, color: TEXT3, marginTop: 4 }}>{note}</div>}
    </div>
  )
}

export default function AdminPage() {
  const [state, setState] = useState<'loading' | 'denied' | 'ready'>('loading')
  const [rows, setRows] = useState<Row[]>([])
  const [saved, setSaved] = useState<Record<string, Row>>({})
  const [stats, setStats] = useState<Record<string, Stats>>({})
  const [features, setFeatures] = useState<Feature[]>([])
  const [planFeatures, setPlanFeatures] = useState<PlanFeature[]>([])
  const [addonFeatures, setAddonFeatures] = useState<AddonFeature[]>([])
  const [error, setError] = useState('')
  const [requests, setRequests] = useState<Req[]>([])
  const [savingId, setSavingId] = useState('')
  const [savedAt, setSavedAt] = useState<Record<string, string>>({})
  const [confirmId, setConfirmId] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState('')
  const [planFilter, setPlanFilter] = useState<'all' | 'starter' | 'pro' | 'business'>('all')
  const [numbers, setNumber] = useReceptionistNumbers()

  const load = useCallback(async () => {
    const { data: isAdmin } = await supabase.rpc('is_platform_admin')
    if (!isAdmin) { setState('denied'); return }
    const [list, st, feat, pf, af, rq] = await Promise.all([
      supabase.rpc('admin_list_businesses'),
      supabase.rpc('admin_business_stats'),
      supabase.from('features').select('key, label, kind'),
      supabase.from('plan_features').select('plan, feature_key, enabled, limit_value'),
      supabase.from('addon_features').select('addon, feature_key, enabled'),
      supabase.rpc('admin_list_plan_requests'),
    ])
    setRequests((rq.data as Req[]) || [])
    if (list.error) setError(list.error.message)
    const data = ((list.data as Row[]) || []).map(r => ({ ...r, addons: r.addons || [] }))
    setRows(data)
    setSaved(Object.fromEntries(data.map(r => [r.id, r])))
    setStats(Object.fromEntries(((st.data as Stats[]) || []).map(s => [s.business_id, s])))
    setFeatures((feat.data as Feature[]) || [])
    setPlanFeatures((pf.data as PlanFeature[]) || [])
    setAddonFeatures((af.data as AddonFeature[]) || [])
    setOpen(Object.fromEntries(data.map(r => [r.id, data.length <= 3])))
    setState('ready')
  }, [])

  useEffect(() => { load() }, [load])

  // What a business gets for a given set of choices: from the plan, or from an add-on, or not at all.
  const accessFor = useCallback((r: Row): Record<string, Access> => {
    const out: Record<string, Access> = {}
    for (const f of features) {
      if (r.plan_status === 'cancelled') { out[f.key] = { on: false, via: null, limit: 0 }; continue }
      const pf = planFeatures.find(p => p.plan === r.plan && p.feature_key === f.key)
      if (pf?.enabled) { out[f.key] = { on: true, via: 'plan', limit: pf.limit_value }; continue }
      const viaAddon = r.addons.find(a => addonFeatures.some(x => x.addon === a && x.feature_key === f.key && x.enabled))
      out[f.key] = viaAddon ? { on: true, via: 'addon', addon: viaAddon, limit: pf?.limit_value ?? null } : { on: false, via: null, limit: pf?.limit_value ?? null }
    }
    return out
  }, [features, planFeatures, addonFeatures])

  const labelOf = useCallback((key: string) => features.find(f => f.key === key)?.label || key, [features])

  function patch(id: string, change: Partial<Row>) {
    setConfirmId('')
    setSavedAt(prev => { const n = { ...prev }; delete n[id]; return n })
    setRows(prev => prev.map(r => (r.id === id ? { ...r, ...change } : r)))
  }

  // A request pre-fills that customer's choices and opens their card, so you see what changes before saving
  function openRequest(q: Req) {
    patch(q.business_id, { plan: q.plan, team_band: bandOf(q.team_size), billing_interval: q.billing, plan_status: 'active' })
    setOpen(prev => ({ ...prev, [q.business_id]: true }))
    setSearch(''); setPlanFilter('all')
    setTimeout(() => document.getElementById(`biz-${q.business_id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }
  async function closeRequest(id: string) {
    const { error: e } = await supabase.rpc('admin_close_plan_request', { p_request: id })
    if (e) { setError(e.message); return }
    setRequests(prev => prev.filter(x => x.id !== id))
  }

  function discard(id: string) {
    setConfirmId('')
    setRows(prev => prev.map(r => (r.id === id ? saved[id] : r)))
  }

  async function save(r: Row, lostCount: number) {
    // Taking features away needs a second click, so a slip of the finger cannot cut a customer off
    if (lostCount > 0 && confirmId !== r.id) { setConfirmId(r.id); return }
    setSavingId(r.id)
    setError('')
    const before = saved[r.id]
    const { error: planErr } = await supabase.rpc('admin_set_plan', {
      p_business: r.id, p_plan: r.plan, p_band: r.team_band, p_interval: r.billing_interval, p_status: r.plan_status,
    })
    if (planErr) { setError(planErr.message); setSavingId(''); return }
    for (const a of ADDONS) {
      const now = r.addons.includes(a.id)
      if (now === before.addons.includes(a.id)) continue
      const { error: addonErr } = await supabase.rpc('admin_set_addon', { p_business: r.id, p_addon: a.id, p_on: now })
      if (addonErr) { setError(addonErr.message); setSavingId(''); return }
    }
    // A saved plan that matches a waiting request settles it
    for (const q of requests.filter(x => x.business_id === r.id && x.plan === r.plan && bandOf(x.team_size) === r.team_band)) await closeRequest(q.id)
    setSaved(prev => ({ ...prev, [r.id]: { ...r, addons: [...r.addons] } }))
    setSavedAt(prev => ({ ...prev, [r.id]: new Date().toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) }))
    setConfirmId('')
    setSavingId('')
  }

  const totals = useMemo(() => {
    const byPlan = { starter: 0, pro: 0, business: 0 } as Record<string, number>
    let addons = 0
    let attention = 0
    for (const r of saved ? Object.values(saved) : []) {
      byPlan[r.plan] = (byPlan[r.plan] || 0) + 1
      addons += r.addons.length
      if (r.plan_status !== 'active') attention++
    }
    return { count: Object.keys(saved).length, byPlan, addons, attention }
  }, [saved])

  const shown = rows.filter(r => {
    if (planFilter !== 'all' && saved[r.id]?.plan !== planFilter) return false
    const q = search.trim().toLowerCase()
    return !q || r.name.toLowerCase().includes(q) || (r.owner_email || '').toLowerCase().includes(q)
  })

  const card: React.CSSProperties = { background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16 }
  const sectionTitle: React.CSSProperties = { fontSize: 12, fontWeight: 800, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 10px' }
  const selectStyle: React.CSSProperties = { height: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: TEXT, fontSize: 16, fontFamily: FONT, width: '100%' }

  if (state === 'loading') {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="list" label="Loading customers" />
      </div>
    )
  }

  return (
    <div style={{ background: BG, minHeight: '100vh', fontFamily: FONT }}>
      <div style={{ maxWidth: 1120, margin: '0 auto', padding: '28px 18px 96px' }}>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>Plans and add-ons</h1>

        {state === 'denied' ? (
          <p style={{ color: TEXT3, fontSize: 15, marginTop: 12 }}>This page is only for the Jobuls owner.</p>
        ) : (
          <>
            <p style={{ color: TEXT3, fontSize: 14, margin: '6px 0 20px', lineHeight: 1.55, maxWidth: 640 }}>
              Choose what each customer has and see exactly what that gives them before you save. A saved change takes effect straight away, for sends, menus and pages.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 20 }}>
              {[
                { label: 'Customers', value: String(totals.count), note: 'businesses on Jobuls' },
                { label: 'Plans', value: `${totals.byPlan.starter || 0} / ${totals.byPlan.pro || 0} / ${totals.byPlan.business || 0}`, note: 'Starter / Pro / Business' },
                { label: 'Add-ons on', value: String(totals.addons), note: 'across all customers' },
                { label: 'Needs attention', value: String(totals.attention), note: 'past due or cancelled' },
              ].map(s => (
                <div key={s.label} style={{ ...card, padding: '14px 16px' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: TEXT3 }}>{s.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em', marginTop: 2 }}>{s.value}</div>
                  <div style={{ fontSize: 12, color: TEXT3, marginTop: 2 }}>{s.note}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 16 }}>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by name or email"
                aria-label="Search customers"
                style={{ ...selectStyle, width: 'auto', flex: '1 1 220px', maxWidth: 360 }}
              />
              <div style={{ minWidth: 280 }}>
                <Segmented label="Filter by plan" value={planFilter} options={[{ id: 'all', label: 'All' }, ...PLANS.map(p => ({ id: p.id, label: p.label }))] as readonly { id: 'all' | 'starter' | 'pro' | 'business'; label: string }[]} onChange={v => setPlanFilter(v)} />
              </div>
            </div>

            {numbers && <ReceptionistPlatform />}

            {requests.length > 0 && (
              <div style={{ ...card, padding: 16, marginBottom: 20 }}>
                <h2 style={{ ...sectionTitle, margin: '0 0 6px' }}>Plan requests</h2>
                <div>
                  {requests.map((q, i) => (
                    <div key={q.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '12px 0', borderTop: i ? `1px solid ${BORDER}` : 'none' }}>
                      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 800, color: TEXT }}>{q.business_name} wants {PLANS.find(p => p.id === q.plan)?.label}</div>
                        <div style={{ fontSize: 13, color: TEXT3, marginTop: 2 }}>
                          {BANDS.find(b => b.id === q.team_size)?.label || q.team_size} · {q.billing === 'annual' ? 'Annual' : 'Monthly'} · {new Date(q.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}{q.requester_email ? ` · ${q.requester_email}` : ''}
                        </div>
                      </div>
                      <button type="button" onClick={() => openRequest(q)} style={{ height: 40, padding: '0 16px', borderRadius: 10, border: 'none', background: TEXT, color: WHITE, fontFamily: FONT, fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>Set up</button>
                      <button type="button" onClick={() => closeRequest(q.id)} style={{ height: 40, padding: '0 14px', borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: TEXT, fontFamily: FONT, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Dismiss</button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && <div role="alert" style={{ padding: '10px 14px', borderRadius: 10, background: RED_BG, color: RED, fontSize: 13, fontWeight: 600, marginBottom: 14 }}>{error}</div>}

            {shown.length === 0 && <div style={{ ...card, padding: 28, textAlign: 'center', color: TEXT3, fontSize: 14 }}>No customers match.</div>}

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
              {shown.map(r => {
                const base = saved[r.id] || r
                const dirty = !sameRow(r, base)
                const st = stats[r.id]
                const access = accessFor(r)
                const before = accessFor(base)
                const gained = features.filter(f => access[f.key]?.on && !before[f.key]?.on).map(f => f.label)
                const lost = features.filter(f => !access[f.key]?.on && before[f.key]?.on).map(f => f.label)
                const isOpen = !!open[r.id]
                const band = BANDS.find(b => b.id === r.team_band)
                const statusInfo = STATUSES.find(s => s.id === r.plan_status)
                const smsAllowance = access['sms_monthly']?.limit ?? 0
                const confirming = confirmId === r.id
                const grouped = GROUPS.map(g => ({ title: g.title, keys: g.keys.filter(k => features.some(f => f.key === k)) }))
                const known = new Set(GROUPS.flatMap(g => g.keys))
                const other = features.filter(f => !known.has(f.key)).map(f => f.key)
                if (other.length) grouped.push({ title: 'Other', keys: other })

                return (
                  <section key={r.id} id={`biz-${r.id}`} style={{ ...card, scrollMarginTop: 16 }} aria-label={r.name.trim() || 'Unnamed business'}>
                    <button
                      type="button"
                      onClick={() => setOpen(prev => ({ ...prev, [r.id]: !prev[r.id] }))}
                      aria-expanded={isOpen}
                      style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '16px 18px', background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: FONT }}
                    >
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 17, fontWeight: 800, color: TEXT, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name.trim() || 'Unnamed business'}</span>
                        <span style={{ display: 'block', fontSize: 13, color: TEXT3, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {r.owner_email || 'No owner email'}{base.created_at ? ` · Joined ${fmtDate(base.created_at)}` : ''}
                        </span>
                        <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2, marginTop: 8, fontSize: 13.5, color: TEXT2 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: base.plan_status === 'active' ? TEAL_DARK : RED }}>
                            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: base.plan_status === 'active' ? TEAL : RED }} />
                            {STATUSES.find(s => s.id === base.plan_status)?.label}
                          </span>
                          <span aria-hidden="true" style={{ color: '#CBD5E1' }}>|</span>
                          <span style={{ fontWeight: 800, color: TEXT }}>{PLANS.find(p => p.id === base.plan)?.label}</span>
                          <span aria-hidden="true" style={{ color: '#CBD5E1' }}>|</span>
                          <span>{[BANDS.find(b => b.id === base.team_band)?.label, st?.industry ? getIndustry(st.industry).label : '', base.billing_interval === 'annual' ? 'Annual' : 'Monthly'].filter(Boolean).join(' · ')}</span>
                          {dirty && <><span aria-hidden="true" style={{ color: '#CBD5E1' }}>|</span><span style={{ fontWeight: 800, color: RED }}>Unsaved changes</span></>}
                        </span>
                        {base.addons.length > 0 && <span style={{ display: 'block', fontSize: 13, color: TEXT3, marginTop: 3 }}>Add-ons: {base.addons.map(a => ADDONS.find(x => x.id === a)?.label || a).join(', ')}</span>}
                      </span>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={TEXT3} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', flexShrink: 0 }}>
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>

                    {isOpen && (
                      <div style={{ borderTop: `1px solid ${BORDER}`, padding: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 28 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 22, alignContent: 'start' }}>
                          <div>
                            <h2 style={sectionTitle}>Plan</h2>
                            <Segmented label="Plan" value={r.plan as 'starter' | 'pro' | 'business'} options={PLANS} onChange={v => patch(r.id, { plan: v })} />
                          </div>

                          <div>
                            <h2 style={sectionTitle}>Team size</h2>
                            <select aria-label="Team size" style={selectStyle} value={r.team_band} onChange={e => patch(r.id, { team_band: e.target.value })}>
                              {BANDS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
                            </select>
                            <div style={{ fontSize: 13, color: TEXT3, marginTop: 8 }}>This allows {band?.users}. Adding more active team members than that is blocked.</div>
                          </div>

                          <div>
                            <h2 style={sectionTitle}>Billing</h2>
                            <Segmented label="Billing" value={r.billing_interval as 'monthly' | 'annual'} options={INTERVALS} onChange={v => patch(r.id, { billing_interval: v })} />
                          </div>

                          <div>
                            <h2 style={sectionTitle}>Status</h2>
                            <Segmented label="Status" value={r.plan_status as 'active' | 'past_due' | 'cancelled'} options={STATUSES} onChange={v => patch(r.id, { plan_status: v })} />
                            <div style={{ fontSize: 13, color: r.plan_status === 'cancelled' ? RED : TEXT3, marginTop: 8, lineHeight: 1.5 }}>{statusInfo?.blurb}</div>
                          </div>

                          <div>
                            <h2 style={sectionTitle}>Add-ons</h2>
                            <div style={{ display: 'grid', gap: 10 }}>
                              {ADDONS.map(a => {
                                const on = r.addons.includes(a.id)
                                return (
                                  <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: `1px solid ${on ? TEAL : BORDER}`, borderRadius: 12, background: on ? '#F7FCFB' : WHITE }}>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>{a.label}</div>
                                    </div>
                                    <Switch on={on} label={a.label} onChange={() => patch(r.id, { addons: on ? r.addons.filter(x => x !== a.id) : [...r.addons, a.id] })} />
                                  </div>
                                )
                              })}
                            </div>
                          </div>

                          {numbers && (
                            <div>
                              <h2 style={sectionTitle}>Receptionist number</h2>
                              <ReceptionistNumber businessId={r.id} current={numbers[r.id] || ''} onSaved={setNumber} />
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 22, alignContent: 'start' }}>
                          <div>
                            <h2 style={sectionTitle}>Usage</h2>
                            {st ? (
                              <div style={{ display: 'grid', gap: 14 }}>
                                <Meter label="Team members" used={st.team_members} limit={BAND_LIMIT[r.team_band] ?? null} note="Active staff on the calendar" />
                                <Meter label="Texts this month" used={st.sms_used} limit={smsAllowance + st.sms_extra} note={smsAllowance + st.sms_extra === 0 ? 'No texts included on this plan' : `${smsAllowance} from the plan${st.sms_extra ? `, ${st.sms_extra} extra credits bought` : ''}`} />
                                <div style={{ fontSize: 13, color: TEXT2 }}><strong>{st.customers}</strong> customers saved{st.overrides ? ` · ${st.overrides} custom exception${st.overrides === 1 ? '' : 's'} apply and are not shown below` : ''}</div>
                              </div>
                            ) : (
                              <div style={{ fontSize: 13, color: TEXT3 }}>Usage is not available yet.</div>
                            )}
                          </div>

                          <div>
                            <h2 style={sectionTitle}>What {r.name.trim() || 'this business'} gets</h2>
                            <div style={{ display: 'grid', gap: 16 }}>
                              {grouped.filter(g => g.keys.length).map(g => (
                                <div key={g.title}>
                                  <div style={{ fontSize: 13, fontWeight: 800, color: TEXT, marginBottom: 6 }}>{g.title}</div>
                                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                                    {g.keys.map(k => {
                                      const a = access[k]
                                      const isLimit = features.find(f => f.key === k)?.kind === 'limit'
                                      const changed = (a?.on ?? false) !== (before[k]?.on ?? false)
                                      return (
                                        <li key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: a?.on ? TEXT2 : '#94A3B8' }}>
                                          <Tick on={!!a?.on} />
                                          <span style={{ flex: 1, minWidth: 0 }}>
                                            {labelOf(k)}{isLimit && a?.on ? `: ${a.limit ?? 'no limit'} a month` : ''}
                                          </span>
                                          {a?.via === 'addon' && <Chip tone="teal">Add-on</Chip>}
                                          {changed && <Chip tone={a?.on ? 'teal' : 'red'}>{a?.on ? 'New' : 'Removed'}</Chip>}
                                        </li>
                                      )
                                    })}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div style={{ gridColumn: '1 / -1', borderTop: `1px solid ${BORDER}`, paddingTop: 16, display: 'grid', gap: 10 }}>
                          {dirty && (
                            <div style={{ fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
                              {gained.length > 0 && <div><strong style={{ color: TEAL_DARK }}>Gains {gained.length}:</strong> {gained.join(', ')}</div>}
                              {lost.length > 0 && <div><strong style={{ color: RED }}>Loses {lost.length}:</strong> {lost.join(', ')}</div>}
                              {gained.length === 0 && lost.length === 0 && <div>No change to what they can use.</div>}
                            </div>
                          )}
                          {confirming && <div role="alert" style={{ padding: '10px 14px', borderRadius: 10, background: AMBER_BG, color: AMBER, fontSize: 13, fontWeight: 700 }}>This switches off {lost.length} feature{lost.length === 1 ? '' : 's'} for this customer straight away. Press confirm to go ahead.</div>}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={() => save(r, lost.length)}
                              disabled={!dirty || savingId === r.id}
                              style={{ height: 44, padding: '0 22px', borderRadius: 10, border: 'none', background: !dirty ? '#CBD5E1' : confirming ? RED : TEAL, color: WHITE, fontSize: 15, fontWeight: 800, fontFamily: FONT, cursor: !dirty ? 'not-allowed' : 'pointer' }}
                            >
                              {savingId === r.id ? 'Saving...' : confirming ? 'Confirm and save' : 'Save changes'}
                            </button>
                            {dirty && (
                              <button type="button" onClick={() => discard(r.id)} style={{ height: 44, padding: '0 18px', borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: TEXT2, fontSize: 15, fontWeight: 700, fontFamily: FONT, cursor: 'pointer' }}>
                                Discard
                              </button>
                            )}
                            {!dirty && savedAt[r.id] && <span style={{ fontSize: 13, fontWeight: 700, color: TEAL_DARK }}>Saved at {savedAt[r.id]}</span>}
                          </div>
                        </div>
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
