'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { PageSkeleton } from '@/components/Skeleton'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { Select } from '@/components/Select'
import { AppIcon } from '@/components/AppIcon'
import { senderFrom } from '@/lib/automation-email'
import { renderPromoCampaign, hasCampaignPlaceholder, type PromoCampaign } from '@/lib/promo-campaign'
import { buildPromo, CUSTOM_PROMO_REQUIRED, offerText, promoNeedsConfirm, DEFAULT_PROMO_INPUTS, promoKindsFor, promoHasSystems, PROMO_SYSTEMS, type PromoInputs, type PromoKind, type PromoSystem } from '@/lib/promo-presets'
import { useBusinessData } from '@/lib/business-context'
import { LockedCard } from '@/components/LockedCard'
import { BTN, ConfirmDialog, FIELD, FIELD_TEXTAREA, LABEL, LINE, TEXT, TEXT2, TEXT3, TEAL, TEAL_LIGHT, WHITE, FONT, useIsPhone } from '@/components/forms'

const BG = '#FAFAFA'
const STORE = 'jobyra-promotions-v1'
const linkBtn: React.CSSProperties = { border: 'none', background: 'none', padding: 0, color: '#1F857C', fontWeight: 700, cursor: 'pointer', fontFamily: FONT, fontSize: 12 }
const CONFIRM_FIELD: React.CSSProperties = { borderColor: TEXT }
const DATE_FIELD: React.CSSProperties = { ...FIELD, minWidth: 0, maxWidth: '100%', display: 'block', boxSizing: 'border-box' }
const WARN = '#DC2626'
const CONFIRM_TAG: React.CSSProperties = { color: TEXT, fontWeight: 900 }

// The words a person can change after the email has filled itself in
// The words a person can change after the email has filled itself in. List fields are one item per line.
type Edits = Partial<Record<'subject' | 'badge' | 'offerLine' | 'headline' | 'intro' | 'buttonText' | 'whyHeading' | 'whyIntro' | 'includedHeading' | 'includedIntro' | 'footerTagline' | 'benefitsText' | 'includedText' | 'trustText' | 'brandColor' | 'navyColor', string>>
const EDIT_FIELDS: { key: keyof Edits; label: string; long?: boolean; hint?: string }[] = [
  { key: 'subject', label: 'Subject line' },
  { key: 'badge', label: 'Offer label' },
  { key: 'offerLine', label: 'Offer description' },
  { key: 'headline', label: 'Main heading', long: true, hint: 'Press enter to start a new line' },
  { key: 'intro', label: 'Opening message', long: true },
  { key: 'buttonText', label: 'Button' },
  { key: 'whyHeading', label: 'Benefits heading' },
  { key: 'whyIntro', label: 'Benefits message', long: true },
  { key: 'benefitsText', label: 'Three benefits', long: true, hint: 'One per line, as Title | description' },
  { key: 'includedHeading', label: 'Included heading' },
  { key: 'includedIntro', label: 'Included message', long: true },
  { key: 'includedText', label: 'What is included', long: true, hint: 'One item per line' },
  { key: 'trustText', label: 'Trust badges', long: true, hint: 'One per line' },
  { key: 'footerTagline', label: 'Footer line' },
]

type Saved = { inputs: PromoInputs; edits: Record<string, Edits> }

export default function PromotionsPage() {
  const { entitlements, business: ctxBusiness } = useBusinessData()
  // The industry chosen in Settings decides which promotion types and wording this business gets
  const industry = ctxBusiness?.industry ?? null
  const kinds = useMemo(() => promoKindsFor(industry), [industry])
  const router = useRouter()
  const isMobile = useIsPhone()
  const [loading, setLoading] = useState(true)
  const [business, setBusiness] = useState<any>(null)
  const [inputs, setInputs] = useState<PromoInputs>(DEFAULT_PROMO_INPUTS)
  const [edits, setEdits] = useState<Record<string, Edits>>({})
  const [showEdit, setShowEdit] = useState(false)
  const [copied, setCopied] = useState('')
  const [customers, setCustomers] = useState<{ id: string; name: string; email: string; unsub: boolean }[]>([])
  const [audience, setAudience] = useState<'all' | 'selected'>('all')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [counts, setCounts] = useState<{ eligible: number; skipped: { noEmail: number; unsubscribed: number; duplicate: number }; over_limit: boolean; limit: number } | null>(null)
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState<'' | 'test' | 'send'>('')
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/login'); return }
      const { data: u } = await getUserRow(session.user.id)
      if (u?.business_id) {
        const { data: b } = await supabase.from('businesses').select('name, phone, email, logo_url').eq('id', u.business_id).single()
        setBusiness(b)
      }
      if (u?.business_id) {
        let res: any = await supabase.from('customers').select('id, first_name, last_name, email, marketing_unsubscribed_at').eq('business_id', u.business_id).order('first_name').limit(5000)
        // Before the unsubscribe update is applied the column does not exist; the list still loads
        if (res.error) res = await supabase.from('customers').select('id, first_name, last_name, email').eq('business_id', u.business_id).order('first_name').limit(5000)
        setCustomers((res.data || []).map((c: any) => ({ id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(' ') || 'No name', email: String(c.email || '').trim(), unsub: !!c.marketing_unsubscribed_at })))
      }
      try {
        const raw = window.localStorage.getItem(STORE)
        if (raw) {
          const s = JSON.parse(raw) as Saved
          if (s?.inputs) {
            const iso = /^\d{4}-\d{2}-\d{2}$/
            setInputs({ ...DEFAULT_PROMO_INPUTS, ...s.inputs, offerType: s.inputs.offerType === 'percent' ? 'percent' : 'dollar', start: iso.test(s.inputs.start || '') ? s.inputs.start : '', deadline: iso.test(s.inputs.deadline || '') ? s.inputs.deadline : '' })
          }
          if (s?.edits) setEdits(s.edits)
        }
      } catch { /* the page works without saved drafts */ }
      setLoading(false)
    }
    load()
  }, [router])

  useEffect(() => {
    if (loading) return
    try { window.localStorage.setItem(STORE, JSON.stringify({ inputs, edits } satisfies Saved)) } catch { /* ignore */ }
  }, [inputs, edits, loading])

  const sender = useMemo(() => senderFrom(business), [business])
  // Changing an input refills the email; anything the person has typed over stays as they wrote it
  const kindEdits = useMemo(() => edits[inputs.kind] || {}, [edits, inputs.kind])
  const auto = useMemo(() => buildPromo(inputs, sender.name || 'our team', industry), [inputs, sender.name, industry])
  useEffect(() => { if (inputs.kind === 'custom') setShowEdit(true) }, [inputs.kind])
  // A saved draft may use a type this trade does not offer, so move it to the first one that does
  useEffect(() => {
    if (!kinds.some(k => k.id === inputs.kind)) setInputs(p => ({ ...p, kind: kinds[0].id }))
  }, [kinds, inputs.kind])
  const content: PromoCampaign = useMemo(() => {
    const e = kindEdits
    const out: PromoCampaign = { ...auto }
    for (const k of ['subject', 'badge', 'offerLine', 'headline', 'intro', 'buttonText', 'whyHeading', 'whyIntro', 'includedHeading', 'includedIntro', 'footerTagline'] as const) {
      if (e[k]) out[k] = e[k] as string
    }
    if (e.brandColor && /^#[0-9a-f]{6}$/i.test(e.brandColor)) out.brandColor = e.brandColor
    if (e.navyColor && /^#[0-9a-f]{6}$/i.test(e.navyColor)) out.navyColor = e.navyColor
    const lines = (t: string) => t.split('\n').map(x => x.trim()).filter(Boolean)
    if (e.includedText !== undefined) out.included = lines(e.includedText).slice(0, 6)
    if (e.benefitsText !== undefined) out.benefits = lines(e.benefitsText).slice(0, 3).map((l, i) => { const [t, ...r] = l.split('|'); return { icon: auto.benefits[i]?.icon || 'check', title: t.trim(), text: r.join('|').trim() } })
    if (e.trustText !== undefined) out.trust = lines(e.trustText).slice(0, 3).map((l, i) => ({ icon: auto.trust[i]?.icon || 'check', label: l }))
    return out
  }, [auto, kindEdits])
  const doc = useMemo(() => renderPromoCampaign(content, sender, { assetOrigin: '', unsubscribeUrl: '#' }), [content, sender])
  const customMissing = inputs.kind === 'custom' ? CUSTOM_PROMO_REQUIRED.filter(k => !String(content[k] || '').trim()) : []
  const unfinished = hasCampaignPlaceholder(content) || customMissing.length > 0
  const need = promoNeedsConfirm(inputs)
  const kindInfo = kinds.find(k => k.id === inputs.kind) || kinds[0]
  const isCustom = inputs.kind === 'custom'

  const set = <K extends keyof PromoInputs>(k: K, v: PromoInputs[K]) => setInputs(p => ({ ...p, [k]: v }))
  const setEdit = (k: keyof Edits, v: string) => setEdits(p => ({ ...p, [inputs.kind]: { ...p[inputs.kind], [k]: v } }))
  const resetEdits = () => setEdits(p => { const n = { ...p }; delete n[inputs.kind]; return n })
  const hasEdits = Object.values(kindEdits).some(v => v)

  async function copy(what: 'html' | 'subject') {
    try {
      await navigator.clipboard.writeText(what === 'html' ? doc : content.subject)
      setCopied(what); setTimeout(() => setCopied(''), 1800)
    } catch { /* clipboard blocked */ }
  }

  const pickedIds = useMemo(() => Array.from(picked), [picked])
  const audienceKey = audience === 'all' ? 'all' : pickedIds.join(',')
  const hasEmail = (c: { email: string }) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(c.email)
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return customers.filter(c => !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)).slice(0, 200)
  }, [customers, search])

  async function call(body: Record<string, unknown>) {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { router.push('/login'); return null }
    const res = await fetch('/api/promotions/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ ...body, kind: inputs.kind, promo_content: content, audience: audience === 'all' ? { type: 'all' } : { type: 'selected', ids: pickedIds } }),
    })
    return { ok: res.ok, data: await res.json().catch(() => ({})) as any }
  }

  // Keep the "who will get this" count fresh as the choice changes
  useEffect(() => {
    if (loading || (audience === 'selected' && picked.size === 0)) { setCounts(null); return }
    let stale = false
    const t = setTimeout(async () => {
      const r = await call({ mode: 'count' })
      if (!stale && r?.ok) setCounts(r.data)
      if (!stale && r && !r.ok) setCounts(null)
    }, 300)
    return () => { stale = true; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, audienceKey])

  async function sendTest() {
    setBusy('test'); setSendMsg(null)
    const r = await call({ mode: 'test' })
    setBusy('')
    if (r) setSendMsg({ ok: r.ok, text: r.ok ? `Test sent to ${r.data.to}.` : r.data.message || 'The test could not be sent.' })
  }

  async function sendAll() {
    if (!counts) return
    setBusy('send'); setSendMsg(null)
    const r = await call({ mode: 'send', expected: counts.eligible })
    setBusy(''); setConfirming(false)
    if (r) setSendMsg({ ok: r.ok, text: r.ok ? `Sent to ${r.data.sent} ${r.data.sent === 1 ? 'customer' : 'customers'}.` : r.data.message || 'Could not send.' })
  }

  const canSend = !unfinished && !!counts && counts.eligible > 0 && !counts.over_limit

  // Marketing add-on: an add-on, switched on from the admin page
  if (!entitlements.has('marketing_emails')) {
    return (
      <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
        <div style={{ flex: 1, minWidth: 0 }}><LockedCard feature="marketing_emails" title="Marketing" /></div>
      </div>
    )
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
        <PageSkeleton variant="report" label="Loading promotions" />
      </div>
    )
  }

  const card: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden' }
  const cardHead: React.CSSProperties = { padding: '16px 18px', borderBottom: `1px solid ${LINE}`, fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em' }

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: BG }}>
        <div style={{ background: BG, borderBottom: `1px solid ${LINE}`, padding: isMobile ? '14px 14px 12px' : '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <h1 style={{ fontSize: isMobile ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Promotions</h1>
          <HeaderToolbar isMobile={isMobile} items={[{ label: 'Marketing', icon: <AppIcon name="message" size={15} />, onClick: () => router.push('/dashboard/marketing') }]} />
        </div>

        <div className="page-content" style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 12 : '20px 24px', paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : 48 }}>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,1fr) minmax(0,1.1fr)', gap: 16, alignItems: 'start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={card}>
                <div style={cardHead}>1. Promotion type</div>
                <div style={{ padding: 16 }}>
                  <label style={LABEL} htmlFor="promo-kind">What is this promotion for?</label>
                  <Select id="promo-kind" style={{ width: '100%', height: 42 }} value={inputs.kind} onChange={e => set('kind', e.target.value as PromoKind)}>
                    {kinds.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
                  </Select>
                  <div style={{ marginTop: 8, fontSize: 12, color: TEXT3 }}>{kindInfo.blurb}</div>
                </div>
              </div>

              <div style={card}>
                <div style={cardHead}>2. Confirm the details</div>
                <div style={{ padding: 16, display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 14 }}>
                  <div style={{ fontSize: 12, color: TEXT3, lineHeight: 1.5 }}>
                    {isCustom ? <>Add the discount and end date here, then write the email in step 3. The two boxes marked <b style={{ color: TEXT }}>Confirm</b> need your answer.</> : <>Everything in the email is already written for a {kindInfo.label.toLowerCase()} promotion. Only the two boxes marked <b style={{ color: TEXT }}>Confirm</b> need your answer. The rest is optional.</>}
                  </div>
                  <div>
                    <label style={LABEL} htmlFor="promo-offer-type">Discount type <span style={CONFIRM_TAG}>{need.offer ? '· Confirm' : ''}</span></label>
                    <Select id="promo-offer-type" style={{ width: '100%', height: 42 }} value={inputs.offerType} onChange={e => set('offerType', e.target.value as PromoInputs['offerType'])}>
                      <option value="percent">Percentage off (10% OFF)</option>
                      <option value="dollar">Dollar amount off ($10 OFF)</option>
                    </Select>
                  </div>
                  <div>
                    {(
                      <>
                        <label style={LABEL} htmlFor="promo-amount">{inputs.offerType === 'percent' ? 'Percentage' : 'Dollar amount'}</label>
                        <div style={{ position: 'relative' }}>
                          {inputs.offerType === 'dollar' && <span style={{ position: 'absolute', left: 14, top: 0, height: 42, display: 'flex', alignItems: 'center', fontSize: 14, color: TEXT3 }}>$</span>}
                          <input id="promo-amount" inputMode="decimal" style={{ ...FIELD, ...(need.offer ? CONFIRM_FIELD : {}), paddingLeft: inputs.offerType === 'dollar' ? 28 : 14, paddingRight: inputs.offerType === 'percent' ? 32 : 14 }} value={inputs.offerAmount} placeholder="10" maxLength={6}
                            onChange={e => { const v = e.target.value.replace(/[^\d.]/g, ''); set('offerAmount', inputs.offerType === 'percent' && Number(v) > 100 ? '100' : v) }} />
                          {inputs.offerType === 'percent' && <span style={{ position: 'absolute', right: 14, top: 0, height: 42, display: 'flex', alignItems: 'center', fontSize: 14, color: TEXT3 }}>%</span>}
                        </div>
                        <div style={{ marginTop: 6, fontSize: 12, color: TEXT3 }}>Shows in the email as <b style={{ color: TEXT }}>{offerText(inputs) || (inputs.offerType === 'percent' ? '10% OFF' : '$10 OFF')}</b></div>
                      </>
                    )}
                  </div>
                  <div>
                    <label style={LABEL} htmlFor="promo-start">Starts (optional)</label>
                    <input id="promo-start" type="date" className="jb-date" style={DATE_FIELD} value={inputs.start} max={inputs.deadline || undefined} onChange={e => set('start', e.target.value)} />
                  </div>
                  <div>
                    <label style={LABEL} htmlFor="promo-deadline">Ends <span style={CONFIRM_TAG}>{need.deadline ? '· Confirm' : ''}</span></label>
                    <input id="promo-deadline" type="date" className="jb-date" style={{ ...DATE_FIELD, ...(need.deadline ? CONFIRM_FIELD : {}) }} value={inputs.deadline} min={inputs.start || undefined} onChange={e => set('deadline', e.target.value)} />
                  </div>
                  {promoHasSystems(industry) && <div>
                    <label style={LABEL} htmlFor="promo-system">System (optional)</label>
                    <Select id="promo-system" style={{ width: '100%', height: 42 }} value={inputs.system} onChange={e => set('system', e.target.value as PromoSystem)}>
                      {PROMO_SYSTEMS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </Select>
                  </div>}
                  <div>
                    <label style={LABEL} htmlFor="promo-area">Areas you serve (optional)</label>
                    <input id="promo-area" style={FIELD} value={inputs.area} placeholder="Sydney and Wollongong" maxLength={80} onChange={e => set('area', e.target.value)} />
                  </div>
                  <div>
                    <label style={LABEL} htmlFor="promo-times">Times available (optional)</label>
                    <input id="promo-times" style={FIELD} value={inputs.times} placeholder={kindInfo.timesHint} maxLength={80} onChange={e => set('times', e.target.value)} />
                  </div>
                </div>
              </div>

              <div style={card}>
                <button type="button" onClick={() => setShowEdit(v => !v)} aria-expanded={showEdit}
                  style={{ ...cardHead, width: '100%', border: 'none', borderBottom: showEdit ? `1px solid ${LINE}` : 'none', background: WHITE, textAlign: 'left', cursor: 'pointer', fontFamily: FONT, display: 'flex', justifyContent: 'space-between' }}>
                  <span>{isCustom ? '3. Write your email' : `3. Change any wording ${hasEdits ? '(edited)' : ''}`}</span>
                  <span style={{ color: TEXT3, fontWeight: 600 }}>{showEdit ? 'Hide' : 'Show'}</span>
                </button>
                {showEdit && (
                  <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                      {([['brandColor', 'Brand colour', '#0085C4'], ['navyColor', 'Text colour', '#081429']] as const).map(([k, label, def]) => (
                        <div key={k}>
                          <label style={LABEL} htmlFor={`edit-${k}`}>{label}</label>
                          <input id={`edit-${k}`} type="color" value={content[k] || def} onChange={e => setEdit(k, e.target.value)} style={{ width: 64, height: 42, padding: 4, border: `1px solid ${LINE}`, borderRadius: 12, background: WHITE, cursor: 'pointer' }} />
                        </div>
                      ))}
                    </div>
                    {EDIT_FIELDS.map(f => {
                      const value = f.key === 'benefitsText' ? content.benefits.map(b => `${b.title} | ${b.text}`).join('\n')
                        : f.key === 'includedText' ? content.included.join('\n')
                        : f.key === 'trustText' ? content.trust.map(t => t.label).join('\n')
                        : String(content[f.key as keyof PromoCampaign] ?? '')
                      return (
                        <div key={f.key}>
                          {(() => {
                            const req = isCustom && (CUSTOM_PROMO_REQUIRED as readonly string[]).includes(f.key)
                            const empty = req && !value.trim()
                            return (
                              <>
                                <label style={LABEL} htmlFor={`edit-${f.key}`}>{f.label} {req ? <span style={CONFIRM_TAG}>{empty ? '· Required' : ''}</span> : isCustom ? <span style={{ color: TEXT3, fontWeight: 600 }}>(optional)</span> : null}</label>
                                {f.long
                                  ? <textarea id={`edit-${f.key}`} style={{ ...FIELD_TEXTAREA, minHeight: f.hint ? 96 : 84, ...(empty ? CONFIRM_FIELD : {}) }} value={value} onChange={e => setEdit(f.key, e.target.value)} />
                                  : <input id={`edit-${f.key}`} style={{ ...FIELD, ...(empty ? CONFIRM_FIELD : {}) }} value={value} onChange={e => setEdit(f.key, e.target.value)} />}
                              </>
                            )
                          })()}
                          {f.hint && <div style={{ marginTop: 4, fontSize: 11, color: TEXT3 }}>{f.hint}</div>}
                        </div>
                      )
                    })}
                    {hasEdits && <button type="button" onClick={resetEdits} style={{ ...BTN.secondary, alignSelf: 'flex-start' }}>Reset to automatic wording</button>}
                  </div>
                )}
              </div>

              <div style={card}>
                <div style={cardHead}>4. Send to customers</div>
                <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['all', 'selected'] as const).map(a => (
                      <button key={a} type="button" aria-pressed={audience === a} onClick={() => setAudience(a)}
                        style={{ ...BTN.secondary, flex: 1, borderColor: audience === a ? TEAL : undefined, background: audience === a ? TEAL_LIGHT : WHITE }}>
                        {a === 'all' ? 'All customers' : 'Choose customers'}
                      </button>
                    ))}
                  </div>

                  {audience === 'selected' && (
                    <div>
                      <input style={FIELD} value={search} placeholder="Search by name or email" onChange={e => setSearch(e.target.value)} aria-label="Search customers" />
                      <div style={{ display: 'flex', gap: 12, margin: '8px 2px', fontSize: 12 }}>
                        <button type="button" style={linkBtn} onClick={() => setPicked(p => { const n = new Set(p); shown.filter(c => hasEmail(c) && !c.unsub).forEach(c => n.add(c.id)); return n })}>Select shown</button>
                        <button type="button" style={linkBtn} onClick={() => setPicked(new Set())}>Clear</button>
                        <span style={{ marginLeft: 'auto', color: TEXT3 }}>{picked.size} selected</span>
                      </div>
                      <div style={{ maxHeight: 280, overflowY: 'auto', border: `1px solid ${LINE}`, borderRadius: 12 }}>
                        {shown.length === 0 && <div style={{ padding: 14, fontSize: 13, color: TEXT3 }}>No customers match.</div>}
                        {shown.map(c => {
                          const blocked = !hasEmail(c) || c.unsub
                          return (
                            <label key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', borderTop: `1px solid ${LINE}`, opacity: blocked ? 0.5 : 1, cursor: blocked ? 'not-allowed' : 'pointer' }}>
                              <input type="checkbox" disabled={blocked} checked={picked.has(c.id)} onChange={() => setPicked(p => { const n = new Set(p); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n })} />
                              <span style={{ minWidth: 0 }}>
                                <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                                <span style={{ display: 'block', fontSize: 12, color: TEXT3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.unsub ? 'Unsubscribed' : c.email || 'No email saved'}</span>
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <div style={{ fontSize: 13, color: TEXT2, lineHeight: 1.6 }}>
                    {audience === 'selected' && picked.size === 0 ? 'Choose who should get this.'
                      : !counts ? 'Counting...'
                      : <>This will go to <b>{counts.eligible}</b> {counts.eligible === 1 ? 'customer' : 'customers'}.
                        {(counts.skipped.noEmail + counts.skipped.unsubscribed + counts.skipped.duplicate) > 0 && <span style={{ color: TEXT3 }}> Skipped: {counts.skipped.noEmail} with no email, {counts.skipped.unsubscribed} unsubscribed{counts.skipped.duplicate ? `, ${counts.skipped.duplicate} duplicate emails` : ''}.</span>}
                        {counts.over_limit && <span style={{ color: '#B91C1C' }}> That is over the limit of {counts.limit} at a time. Choose customers instead.</span>}</>}
                  </div>
                  <div style={{ fontSize: 12, color: TEXT3, lineHeight: 1.5 }}>Every email includes an unsubscribe link. Customers who unsubscribe get no more promotions, service reminders or review requests.</div>

                  {unfinished && <div style={{ fontSize: 12, color: WARN }}>{customMissing.length ? 'Fill in the subject line, main heading and button text in step 3 before sending.' : 'Confirm the discount and end date above before sending.'}</div>}
                  {sendMsg && <div role="status" style={{ fontSize: 13, color: sendMsg.ok ? '#166534' : '#B91C1C' }}>{sendMsg.text}</div>}

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" disabled={!!busy || unfinished} onClick={sendTest} style={{ ...BTN.secondary, ...((busy || unfinished) ? BTN.disabled : {}) }}>{busy === 'test' ? 'Sending...' : 'Send me a test'}</button>
                    <button type="button" disabled={!canSend || !!busy} onClick={() => setConfirming(true)} style={{ ...BTN.primary, ...((!canSend || busy) ? BTN.disabled : {}) }}>Send to {counts ? counts.eligible : '...'}</button>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ ...card, position: isMobile ? 'static' : 'sticky', top: 0 }}>
              <div style={{ ...cardHead, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span>Preview</span>
                <span style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => copy('subject')} style={{ ...BTN.secondary, height: 34, fontSize: 13 }}>{copied === 'subject' ? 'Copied' : 'Copy subject'}</button>
                  <button type="button" onClick={() => copy('html')} style={{ ...BTN.primary, height: 34, fontSize: 13 }}>{copied === 'html' ? 'Copied' : 'Copy email'}</button>
                </span>
              </div>
              <div style={{ padding: isMobile ? 12 : 18 }}>
                <div style={{ maxWidth: 640, margin: '0 auto 10px', fontSize: 12, color: TEXT3 }}>
                  Subject: <b style={{ color: TEXT2 }}>{content.subject}</b>
                </div>
                {unfinished && <div style={{ maxWidth: 640, margin: '0 auto 10px', fontSize: 12, color: WARN }}>{customMissing.length ? 'Fill in the subject line, main heading and button text before sending.' : 'The offer or date still shows a [placeholder]. Fill both in before sending.'}</div>}
                <div style={{ width: '100%', maxWidth: 640, margin: '0 auto', overflow: 'hidden', background: WHITE, border: `1px solid ${LINE}` }}>
                  <iframe title="Promotion preview" srcDoc={doc} sandbox="" scrolling="yes" style={{ width: '100%', height: isMobile ? 650 : 780, border: 'none', display: 'block', background: WHITE }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {confirming && counts && (
        <ConfirmDialog title="Send this promotion?" tone="primary" confirmLabel={`Send to ${counts.eligible}`} busyLabel="Sending..." busy={busy === 'send'}
          message={<>This will email <b>{counts.eligible}</b> {counts.eligible === 1 ? 'customer' : 'customers'} with the subject "{content.subject}". It cannot be undone.</>}
          onConfirm={sendAll} onCancel={() => setConfirming(false)} />
      )}
    </div>
  )
}
