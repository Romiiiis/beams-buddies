'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { Sidebar } from '@/components/Sidebar'
import { PageSkeleton } from '@/components/Skeleton'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { Select } from '@/components/Select'
import { senderFrom } from '@/lib/automation-email'
import { renderPromoEmail, hasPromoOfferPlaceholder, type PromoEmailContent } from '@/lib/promo-email'
import { buildPromo, DEFAULT_PROMO_INPUTS, PROMO_KINDS, PROMO_SYSTEMS, type PromoInputs, type PromoKind, type PromoSystem } from '@/lib/promo-presets'
import { BTN, FIELD, FIELD_TEXTAREA, LABEL, LINE, TEXT, TEXT2, TEXT3, TEAL, TEAL_LIGHT, WHITE, FONT, useIsPhone } from '@/components/forms'

const BG = '#FAFAFA'
const STORE = 'jobyra-promotions-v1'

// The words a person can change after the email has filled itself in
type Edits = Partial<Pick<PromoEmailContent, 'subject' | 'headline' | 'intro' | 'offerDetails' | 'primaryButtonText' | 'closingHeadline' | 'closing'>>
const EDIT_FIELDS: { key: keyof Edits; label: string; long?: boolean }[] = [
  { key: 'subject', label: 'Subject line' },
  { key: 'headline', label: 'Main heading' },
  { key: 'intro', label: 'Opening message', long: true },
  { key: 'offerDetails', label: 'Offer wording' },
  { key: 'primaryButtonText', label: 'Button' },
  { key: 'closingHeadline', label: 'Closing heading' },
  { key: 'closing', label: 'Closing message', long: true },
]

type Saved = { inputs: PromoInputs; edits: Record<string, Edits> }

export default function PromotionsPage() {
  const router = useRouter()
  const isMobile = useIsPhone()
  const [loading, setLoading] = useState(true)
  const [business, setBusiness] = useState<any>(null)
  const [inputs, setInputs] = useState<PromoInputs>(DEFAULT_PROMO_INPUTS)
  const [edits, setEdits] = useState<Record<string, Edits>>({})
  const [showEdit, setShowEdit] = useState(false)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/login'); return }
      // Same account-only access as the promotional email template on Marketing
      if (String(session.user.email || '').trim().toLowerCase() !== 'ramizarib@hotmail.com') { router.replace('/dashboard/marketing'); return }
      const { data: u } = await getUserRow(session.user.id)
      if (u?.business_id) {
        const { data: b } = await supabase.from('businesses').select('name, phone, email, logo_url').eq('id', u.business_id).single()
        setBusiness(b)
      }
      try {
        const raw = window.localStorage.getItem(STORE)
        if (raw) {
          const s = JSON.parse(raw) as Saved
          if (s?.inputs) setInputs({ ...DEFAULT_PROMO_INPUTS, ...s.inputs })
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
  const kindEdits = edits[inputs.kind] || {}
  const auto = useMemo(() => buildPromo(inputs), [inputs])
  const content: PromoEmailContent = useMemo(() => ({ ...auto, ...Object.fromEntries(Object.entries(kindEdits).filter(([, v]) => v !== undefined && v !== '')) }), [auto, kindEdits])
  const doc = useMemo(() => renderPromoEmail(content, sender, ''), [content, sender])
  const unfinished = hasPromoOfferPlaceholder(content)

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

  if (loading) {
    return (
      <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
        <Sidebar active="/dashboard/marketing" />
        <PageSkeleton variant="report" label="Loading promotions" />
      </div>
    )
  }

  const card: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden' }
  const cardHead: React.CSSProperties = { padding: '14px 18px', borderBottom: `1px solid ${LINE}`, fontSize: 14, fontWeight: 800, color: TEXT, letterSpacing: '-0.01em' }

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
      <Sidebar active="/dashboard/marketing" />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: BG }}>
        <div style={{ borderBottom: `1px solid ${LINE}`, padding: isMobile ? '14px 14px 12px' : '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <h1 style={{ fontSize: isMobile ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Promotions</h1>
          <HeaderToolbar isMobile={isMobile} items={[{ label: 'Marketing', onClick: () => router.push('/dashboard/marketing') }]} />
        </div>

        <div className="page-content" style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 12 : '20px 24px', paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : 48 }}>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,1fr) minmax(0,1.1fr)', gap: 16, alignItems: 'start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={card}>
                <div style={cardHead}>1. What is this promotion for?</div>
                <div style={{ padding: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {PROMO_KINDS.map(k => {
                    const on = inputs.kind === k.id
                    return (
                      <button key={k.id} type="button" onClick={() => set('kind', k.id as PromoKind)} aria-pressed={on}
                        style={{ textAlign: 'left', padding: '12px 14px', borderRadius: 12, border: `1px solid ${on ? TEAL : LINE}`, background: on ? TEAL_LIGHT : WHITE, cursor: 'pointer', fontFamily: FONT }}>
                        <div style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>{k.label}</div>
                        <div style={{ fontSize: 12, color: TEXT3, marginTop: 2, lineHeight: 1.4 }}>{k.blurb}</div>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div style={card}>
                <div style={cardHead}>2. Fill in the details</div>
                <div style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={LABEL} htmlFor="promo-system">System</label>
                    <Select id="promo-system" value={inputs.system} onChange={e => set('system', e.target.value as PromoSystem)}>
                      {PROMO_SYSTEMS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </Select>
                  </div>
                  <div>
                    <label style={LABEL} htmlFor="promo-offer">Offer</label>
                    <input id="promo-offer" style={FIELD} value={inputs.offer} placeholder="15% OFF" maxLength={60} onChange={e => set('offer', e.target.value)} />
                  </div>
                  <div>
                    <label style={LABEL} htmlFor="promo-deadline">Ends</label>
                    <input id="promo-deadline" style={FIELD} value={inputs.deadline} placeholder="30 November" maxLength={40} onChange={e => set('deadline', e.target.value)} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={LABEL} htmlFor="promo-area">Areas you serve</label>
                    <input id="promo-area" style={FIELD} value={inputs.area} placeholder="Sydney and Wollongong" maxLength={80} onChange={e => set('area', e.target.value)} />
                  </div>
                  <div style={{ gridColumn: '1 / -1', fontSize: 12, color: TEXT3, lineHeight: 1.5 }}>
                    The heading, subject, images and wording change as you go. Leave the offer empty to keep a bracketed placeholder.
                  </div>
                </div>
              </div>

              <div style={card}>
                <button type="button" onClick={() => setShowEdit(v => !v)} aria-expanded={showEdit}
                  style={{ ...cardHead, width: '100%', border: 'none', borderBottom: showEdit ? `1px solid ${LINE}` : 'none', background: WHITE, textAlign: 'left', cursor: 'pointer', fontFamily: FONT, display: 'flex', justifyContent: 'space-between' }}>
                  <span>3. Change any wording {hasEdits ? '(edited)' : ''}</span>
                  <span style={{ color: TEXT3, fontWeight: 600 }}>{showEdit ? 'Hide' : 'Show'}</span>
                </button>
                {showEdit && (
                  <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {EDIT_FIELDS.map(f => (
                      <div key={f.key}>
                        <label style={LABEL} htmlFor={`edit-${f.key}`}>{f.label}</label>
                        {f.long
                          ? <textarea id={`edit-${f.key}`} style={{ ...FIELD_TEXTAREA, minHeight: 84 }} value={String(content[f.key] ?? '')} onChange={e => setEdit(f.key, e.target.value)} />
                          : <input id={`edit-${f.key}`} style={FIELD} value={String(content[f.key] ?? '')} onChange={e => setEdit(f.key, e.target.value)} />}
                      </div>
                    ))}
                    {hasEdits && <button type="button" onClick={resetEdits} style={{ ...BTN.secondary, alignSelf: 'flex-start' }}>Reset to automatic wording</button>}
                  </div>
                )}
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
                {unfinished && <div style={{ maxWidth: 640, margin: '0 auto 10px', fontSize: 12, color: '#92400E' }}>The offer or date still shows a [placeholder]. Fill both in before sending.</div>}
                <div style={{ width: '100%', maxWidth: 640, margin: '0 auto', overflow: 'hidden', background: WHITE, border: `1px solid ${LINE}` }}>
                  <iframe title="Promotion preview" srcDoc={doc} sandbox="" scrolling="yes" style={{ width: '100%', height: isMobile ? 650 : 780, border: 'none', display: 'block', background: WHITE }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
