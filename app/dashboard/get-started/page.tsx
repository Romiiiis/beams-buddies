'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { useBusinessData } from '@/lib/business-context'
import { Select } from '@/components/Select'
import { SetupRing } from '@/components/SetupRing'
import { refreshSetupProgress } from '@/lib/setup-progress'
import { typedNumber } from '@/lib/format'
import { BTN, FIELD, FIELD_TEXTAREA, FONT, LABEL, LINE, RED, TEAL, TEAL_DARK, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'

// A guided set-up for a new business: one screen at a time, each saved as you go, so nobody has to find their way
// around Settings. The same details Settings holds; anything can be skipped and finished later.

const BG = '#FAFAFA'
const LOGO_BUCKET = 'business-logos'
const STEPS = ['Your business', 'Your logo', 'Getting paid', 'Reviews', 'First customer', 'All set'] as const

type Biz = { name: string; phone: string; email: string; abn: string; address: string; website: string; logo_url: string }
type Pay = { payment_mode: string; bank_name: string; account_name: string; bsb: string; account_number: string; payid: string; payment_terms: string; invoice_notes: string }
type Cust = { first_name: string; last_name: string; email: string; phone: string }

export default function GetStartedPage() {
  const router = useRouter()
  const isPhone = useIsPhone()
  const { refresh } = useBusinessData()
  const [loading, setLoading] = useState(true)
  const [bizId, setBizId] = useState('')
  const [step, setStep] = useState(0)
  const [done, setDone] = useState<boolean[]>([false, false, false, false, false, false])
  const [biz, setBiz] = useState<Biz>({ name: '', phone: '', email: '', abn: '', address: '', website: '', logo_url: '' })
  const [pay, setPay] = useState<Pay>({ payment_mode: 'bank', bank_name: '', account_name: '', bsb: '', account_number: '', payid: '', payment_terms: '14', invoice_notes: '' })
  const [review, setReview] = useState('')
  const [cust, setCust] = useState<Cust>({ first_name: '', last_name: '', email: '', phone: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { router.replace('/login'); return }
    const { data: u } = await getUserRow(session.user.id)
    if (!u) { setLoading(false); return }
    setBizId(u.business_id)
    const [b, s, c] = await Promise.all([
      supabase.from('businesses').select('name, phone, email, abn, address, website, logo_url').eq('id', u.business_id).maybeSingle(),
      supabase.from('business_settings').select('payment_mode, bank_name, account_name, bsb, account_number, payid, payment_terms, invoice_notes, google_review_url').eq('business_id', u.business_id).maybeSingle(),
      supabase.from('customers').select('id', { count: 'exact', head: true }),
    ])
    const bd = (b.data || {}) as Partial<Biz>
    const sd = (s.data || {}) as Partial<Pay> & { google_review_url?: string | null }
    const nb: Biz = { name: bd.name || '', phone: bd.phone || '', email: bd.email || '', abn: bd.abn || '', address: bd.address || '', website: bd.website || '', logo_url: bd.logo_url || '' }
    setBiz(nb)
    setPay({ payment_mode: sd.payment_mode || 'bank', bank_name: sd.bank_name || '', account_name: sd.account_name || '', bsb: sd.bsb || '', account_number: sd.account_number || '', payid: sd.payid || '', payment_terms: String(sd.payment_terms ?? '14'), invoice_notes: sd.invoice_notes || '' })
    setReview(sd.google_review_url || '')
    const d = [
      !!(nb.name && nb.phone && nb.address),
      !!nb.logo_url,
      !!((sd.bsb && sd.account_number) || sd.payment_mode === 'card' || sd.payment_mode === 'off'),
      !!sd.google_review_url,
      (c.count || 0) > 0,
      false,
    ]
    setDone(d)
    const first = d.findIndex((x, i) => i < 5 && !x)
    setStep(first === -1 ? 5 : first)
    setLoading(false)
  }, [router])
  useEffect(() => { load() }, [load])

  const mark = (i: number) => { setDone(prev => prev.map((x, k) => (k === i ? true : x))); refreshSetupProgress() }
  const next = () => { setErr(''); setStep(s => Math.min(5, s + 1)); if (typeof window !== 'undefined') window.scrollTo({ top: 0 }) }
  const back = () => { setErr(''); setStep(s => Math.max(0, s - 1)) }

  async function saveBusiness() {
    if (!biz.name.trim()) { setErr('Add your business name.'); return }
    if (biz.abn.trim() && biz.abn.replace(/\s/g, '').replace(/\D/g, '').length !== 11) { setErr('An ABN has 11 digits.'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.from('businesses').update({ name: biz.name.trim(), phone: biz.phone.trim(), email: biz.email.trim(), abn: biz.abn.trim() || null, address: biz.address.trim() || null, website: biz.website.trim() || null }).eq('id', bizId)
    setBusy(false)
    if (error) { setErr('Could not save. Please try again.'); return }
    if (biz.name.trim() && biz.phone.trim() && biz.address.trim()) mark(0)
    refresh(); next()
  }

  async function uploadLogo(file: File) {
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) { setErr('Use a PNG, JPG or WebP image.'); return }
    if (file.size > 5 * 1024 * 1024) { setErr('That image is over 5 MB. Please use a smaller one.'); return }
    setBusy(true); setErr('')
    const ext = file.type.includes('png') ? 'png' : file.type.includes('webp') ? 'webp' : 'jpg'
    const path = `${bizId}/logo-${Date.now()}.${ext}`
    const up = await supabase.storage.from(LOGO_BUCKET).upload(path, file, { cacheControl: '3600', contentType: file.type })
    if (up.error) { setBusy(false); setErr('The logo could not be uploaded. Please try again.'); return }
    const url = supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl
    const { error } = await supabase.from('businesses').update({ logo_url: url, logo_original_url: url }).eq('id', bizId)
    setBusy(false)
    if (error) { setErr('The logo could not be saved. Please try again.'); return }
    setBiz(b => ({ ...b, logo_url: url })); mark(1); refresh()
  }

  async function savePay() {
    const needBank = pay.payment_mode === 'bank' || pay.payment_mode === 'both'
    const bsb = pay.bsb.replace(/\D/g, '')
    const acc = pay.account_number.replace(/\D/g, '')
    if (needBank && (pay.bsb || pay.account_number)) {
      if (bsb.length !== 6) { setErr('A BSB has 6 digits.'); return }
      if (acc.length < 6 || acc.length > 10) { setErr('An account number has 6 to 10 digits.'); return }
    }
    setBusy(true); setErr('')
    const { error } = await supabase.from('business_settings').upsert({
      business_id: bizId, payment_mode: pay.payment_mode, bank_name: pay.bank_name.trim() || null, account_name: pay.account_name.trim() || null,
      bsb: bsb ? `${bsb.slice(0, 3)}-${bsb.slice(3)}` : null, account_number: acc || null, payid: pay.payid.trim() || null,
      payment_terms: typedNumber(pay.payment_terms, 14), invoice_notes: pay.invoice_notes.trim() || null, updated_at: new Date().toISOString(),
    }, { onConflict: 'business_id' })
    setBusy(false)
    if (error) { setErr('Could not save. Please try again.'); return }
    if ((bsb && acc) || pay.payment_mode === 'card' || pay.payment_mode === 'off') mark(2)
    next()
  }

  async function saveReview() {
    const url = review.trim()
    if (url && !/^https:\/\//i.test(url)) { setErr('The link should start with https://'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.from('business_settings').upsert({ business_id: bizId, google_review_url: url || null, updated_at: new Date().toISOString() }, { onConflict: 'business_id' })
    setBusy(false)
    if (error) { setErr('Could not save. Please try again.'); return }
    if (url) mark(3)
    next()
  }

  async function saveCustomer() {
    if (!cust.first_name.trim() || !cust.last_name.trim()) { setErr('Add their first and last name.'); return }
    if (cust.email.trim() && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(cust.email.trim())) { setErr('That email does not look right.'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.from('customers').insert({ business_id: bizId, first_name: cust.first_name.trim(), last_name: cust.last_name.trim(), email: cust.email.trim() || null, phone: cust.phone.trim() || null })
    setBusy(false)
    if (error) { setErr('Could not save. Please try again.'); return }
    mark(4); setCust({ first_name: '', last_name: '', email: '', phone: '' }); next()
  }

  const total = 5
  const doneCount = done.slice(0, 5).filter(Boolean).length
  const pct = Math.round((doneCount / total) * 100)
  const field = (label: string, node: React.ReactNode, hint?: string) => (
    <div><div style={LABEL}>{label}</div>{node}{hint && <div style={{ marginTop: 5, fontSize: 12, color: TEXT3, lineHeight: 1.5 }}>{hint}</div>}</div>
  )
  const actions = (onSave: () => void, label = 'Save and continue', skippable = true) => (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
      <button type="button" onClick={onSave} disabled={busy} style={{ ...BTN.primary, minWidth: 190, ...(busy ? BTN.disabled : {}) }}>{busy ? 'Saving...' : label}</button>
      {step > 0 && <button type="button" onClick={back} disabled={busy} style={BTN.secondary}>Back</button>}
      {skippable && <button type="button" onClick={next} disabled={busy} style={{ border: 'none', background: 'none', color: TEXT3, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: FONT, textDecoration: 'underline', padding: '0 6px' }}>Skip for now</button>}
    </div>
  )

  if (loading) return <div style={{ flex: 1, minHeight: '100vh', background: BG }} aria-busy="true" />

  return (
    <div style={{ fontFamily: FONT, background: BG, minHeight: '100vh', flex: 1, minWidth: 0 }}>
      <div style={{ borderBottom: `1px solid ${LINE}`, padding: isPhone ? '14px 14px 12px' : '16px 24px' }}>
        <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Get started</h1>
      </div>
      <div style={{ padding: isPhone ? 12 : '20px 24px', paddingBottom: isPhone ? 'calc(90px + env(safe-area-inset-bottom))' : 48, display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '260px minmax(0, 640px)', gap: 20, alignItems: 'start' }}>
        {/* Progress */}
        <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: isPhone ? 14 : 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexDirection: isPhone ? 'row' : 'column', marginBottom: isPhone ? 0 : 16 }}>
            <SetupRing percent={pct} size={isPhone ? 64 : 112} stroke={isPhone ? 7 : 10} label={<span style={{ fontSize: isPhone ? 15 : 26, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>{pct}%</span>} />
            <div style={{ textAlign: isPhone ? 'left' : 'center' }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>{doneCount} of {total} done</div>
              {isPhone && <div style={{ marginTop: 3, fontSize: 13, color: TEXT3 }}>{step < 5 ? `Step ${step + 1} of 5` : 'Finished'} · <b style={{ color: TEXT }}>{STEPS[step]}</b></div>}
            </div>
          </div>
          {!isPhone && (
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
              {STEPS.map((s, i) => (
                <li key={s}>
                  <button type="button" onClick={() => { setErr(''); setStep(i) }} aria-current={step === i ? 'step' : undefined}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', border: 'none', borderRadius: 10, background: step === i ? '#F0FAF8' : 'transparent', cursor: 'pointer', fontFamily: FONT, textAlign: 'left', fontSize: 14, fontWeight: step === i ? 800 : 600, color: step === i ? TEXT : TEXT2 }}>
                    <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, display: 'grid', placeItems: 'center', background: done[i] ? TEAL : 'transparent', border: done[i] ? 'none' : `1.5px solid ${step === i ? TEAL : '#CBD5E1'}`, color: WHITE, fontSize: 11, fontWeight: 900 }}>
                      {done[i] ? <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg> : null}
                    </span>
                    {s}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* The step */}
        <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: isPhone ? 16 : 24, display: 'grid', gap: 16 }}>
          {step === 0 && (<>
            <div style={H}>Your business</div>
            {field('Business name', <input style={FIELD} value={biz.name} maxLength={120} onChange={e => setBiz({ ...biz, name: e.target.value })} autoComplete="organization" />)}
            {field('Phone', <input style={FIELD} value={biz.phone} maxLength={30} inputMode="tel" onChange={e => setBiz({ ...biz, phone: e.target.value })} autoComplete="tel" />)}
            {field('Business email', <input style={FIELD} type="email" value={biz.email} maxLength={200} onChange={e => setBiz({ ...biz, email: e.target.value })} autoComplete="email" />, 'Customers reply to this address.')}
            {field('ABN', <input style={FIELD} value={biz.abn} maxLength={14} inputMode="numeric" placeholder="00 000 000 000" onChange={e => setBiz({ ...biz, abn: e.target.value })} />, 'Shown on your tax invoices.')}
            {field('Address', <input style={FIELD} value={biz.address} maxLength={200} onChange={e => setBiz({ ...biz, address: e.target.value })} autoComplete="street-address" />)}
            {field('Website (optional)', <input style={FIELD} value={biz.website} maxLength={200} inputMode="url" onChange={e => setBiz({ ...biz, website: e.target.value })} />)}
            {err && <div role="alert" style={ERR}>{err}</div>}
            {actions(saveBusiness, 'Save and continue', false)}
          </>)}

          {step === 1 && (<>
            <div style={H}>Your logo</div>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ width: 120, height: 120, borderRadius: 16, border: `1px solid ${LINE}`, background: '#F8FAFC', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
                {biz.logo_url ? <img src={biz.logo_url} alt="Your logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <span style={{ fontSize: 12.5, color: TEXT3 }}>No logo yet</span>}
              </div>
              <label style={{ ...BTN.secondary, cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.5 : 1 }}>
                {busy ? 'Uploading...' : biz.logo_url ? 'Choose a different image' : 'Choose an image'}
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadLogo(f); e.target.value = '' }} />
              </label>
            </div>
            {err && <div role="alert" style={ERR}>{err}</div>}
            {actions(next, biz.logo_url ? 'Continue' : 'Continue without a logo', false)}
          </>)}

          {step === 2 && (<>
            <div style={H}>Getting paid</div>
            {field('How do you want to be paid?', <Select value={pay.payment_mode} onChange={e => setPay({ ...pay, payment_mode: e.target.value })} style={{ width: '100%' }} options={[{ value: 'bank', label: 'Bank transfer' }, { value: 'card', label: 'Card' }, { value: 'both', label: 'Bank transfer and card' }, { value: 'off', label: 'No payment details on invoices' }]} />, pay.payment_mode === 'card' || pay.payment_mode === 'both' ? 'Card payments are connected from Settings once you are set up.' : undefined)}
            {(pay.payment_mode === 'bank' || pay.payment_mode === 'both') && (<>
              {field('Account name', <input style={FIELD} value={pay.account_name} maxLength={120} onChange={e => setPay({ ...pay, account_name: e.target.value })} />)}
              {field('Bank', <input style={FIELD} value={pay.bank_name} maxLength={80} placeholder="For example: Commonwealth Bank" onChange={e => setPay({ ...pay, bank_name: e.target.value })} />)}
              <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 1.4fr', gap: 14 }}>
                {field('BSB', <input style={FIELD} value={pay.bsb} maxLength={7} inputMode="numeric" placeholder="000-000" onChange={e => setPay({ ...pay, bsb: e.target.value })} />)}
                {field('Account number', <input style={FIELD} value={pay.account_number} maxLength={12} inputMode="numeric" onChange={e => setPay({ ...pay, account_number: e.target.value })} />)}
              </div>
              {field('PayID (optional)', <input style={FIELD} value={pay.payid} maxLength={120} onChange={e => setPay({ ...pay, payid: e.target.value })} />)}
            </>)}
            {field('Payment terms', <Select value={pay.payment_terms} onChange={e => setPay({ ...pay, payment_terms: e.target.value })} style={{ width: '100%' }} options={[{ value: '0', label: 'Due on receipt' }, { value: '7', label: '7 days' }, { value: '14', label: '14 days' }, { value: '21', label: '21 days' }, { value: '30', label: '30 days' }]} />, 'How long customers have to pay an invoice.')}
            {field('Note on invoices (optional)', <textarea style={{ ...FIELD_TEXTAREA, minHeight: 80 }} value={pay.invoice_notes} maxLength={500} onChange={e => setPay({ ...pay, invoice_notes: e.target.value })} />, 'For example: Thank you for your business.')}
            {err && <div role="alert" style={ERR}>{err}</div>}
            {actions(savePay)}
          </>)}

          {step === 3 && (<>
            <div style={H}>Reviews</div>
            {field('Google review link (optional)', <input style={FIELD} value={review} maxLength={500} inputMode="url" placeholder="https://" onChange={e => setReview(e.target.value)} />, 'In Google Maps, open your business, choose Share and copy the link to ask for reviews.')}
            {err && <div role="alert" style={ERR}>{err}</div>}
            {actions(saveReview)}
          </>)}

          {step === 4 && (<>
            <div style={H}>Your first customer</div>
            <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : '1fr 1fr', gap: 14 }}>
              {field('First name', <input style={FIELD} value={cust.first_name} maxLength={80} onChange={e => setCust({ ...cust, first_name: e.target.value })} />)}
              {field('Last name', <input style={FIELD} value={cust.last_name} maxLength={80} onChange={e => setCust({ ...cust, last_name: e.target.value })} />)}
            </div>
            {field('Email (optional)', <input style={FIELD} type="email" value={cust.email} maxLength={200} onChange={e => setCust({ ...cust, email: e.target.value })} />)}
            {field('Phone (optional)', <input style={FIELD} value={cust.phone} maxLength={30} inputMode="tel" onChange={e => setCust({ ...cust, phone: e.target.value })} />)}
            {err && <div role="alert" style={ERR}>{err}</div>}
            {actions(saveCustomer, 'Add customer')}
          </>)}

          {step === 5 && (<>
            <div style={H}>{doneCount === total ? 'You are all set' : 'Nearly there'}</div>
            <div style={{ display: 'grid', gap: 0, border: `1px solid ${LINE}`, borderRadius: 12, overflow: 'hidden' }}>
              {STEPS.slice(0, 5).map((s, i) => (
                <button key={s} type="button" onClick={() => setStep(i)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 16px', border: 'none', borderTop: i ? `1px solid ${LINE}` : 'none', background: WHITE, cursor: 'pointer', fontFamily: FONT, fontSize: 14.5, fontWeight: 700, color: TEXT, textAlign: 'left' }}>
                  <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, display: 'grid', placeItems: 'center', background: done[i] ? TEAL : 'transparent', border: done[i] ? 'none' : '1.5px solid #CBD5E1' }}>
                    {done[i] && <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>}
                  </span>
                  <span style={{ flex: 1 }}>{s}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: done[i] ? TEAL_DARK : TEXT3 }}>{done[i] ? 'Done' : 'Add'}</span>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => router.push('/dashboard/quotes')} style={{ ...BTN.primary, minWidth: 190 }}>Create your first quote</button>
              <button type="button" onClick={() => router.push('/dashboard/inbox')} style={BTN.secondary}>Connect your email</button>
              <button type="button" onClick={() => router.push('/dashboard/plans')} style={BTN.secondary}>See plans</button>
            </div>
          </>)}
        </div>
      </div>
    </div>
  )
}

const H: React.CSSProperties = { fontSize: 20, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }
const ERR: React.CSSProperties = { fontSize: 13.5, fontWeight: 600, color: RED }
