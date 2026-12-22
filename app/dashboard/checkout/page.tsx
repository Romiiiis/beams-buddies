'use client'

import React, { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { ADDONS, CUSTOM_SIZE, PLAN_INFO, SIZES, addonMonthly, isPlanId, planMonthly, planWas, type AddonId, type PlanId } from '@/lib/plan-pricing'
import { Select } from '@/components/Select'
import { BTN, FONT, LABEL, LINE, RED, TEAL, TEAL_DARK, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'

// Checkout for a plan chosen on the Plans page: change the plan, team size or billing, add extras, then pay with Stripe.
// When Stripe sends the customer back, the payment is confirmed and the plan switches on straight away.

const BG = '#FAFAFA'
const money = (n: number) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

const Tick = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={TEAL} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="9.5" strokeWidth={1.8} /><path d="m8 12.5 2.6 2.6 5-5.6" /></svg>
)

function Checkout() {
  const router = useRouter()
  const params = useSearchParams()
  const isPhone = useIsPhone()
  const { refresh } = useBusinessData()
  const paidSession = params.get('paid')
  const planParam = params.get('plan') || ''
  const sizeParam = Number(params.get('size'))
  const valid = isPlanId(planParam) && Number.isInteger(sizeParam) && sizeParam >= 0 && sizeParam < CUSTOM_SIZE

  const [plan, setPlan] = useState<PlanId>(isPlanId(planParam) ? planParam : 'pro')
  const [size, setSize] = useState(valid ? sizeParam : 0)
  const [annual, setAnnual] = useState(params.get('billing') === 'annual')
  const [addons, setAddons] = useState<AddonId[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ready, setReady] = useState(false)
  const [result, setResult] = useState<'checking' | 'paid' | 'waiting' | 'failed' | null>(null)
  useEffect(() => setReady(true), [])

  // Back from Stripe: confirm the payment and switch the plan on
  useEffect(() => {
    if (!paidSession) return
    let cancelled = false
    setResult('checking')
    ;(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const res = await fetch('/api/billing/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ session: paidSession }) })
        const out = await res.json().catch(() => ({}))
        if (cancelled) return
        if (res.ok && out.paid) { await refresh(); setResult('paid') }
        else if (res.ok) setResult('waiting')
        else { setErr(out.message || 'We could not confirm that payment.'); setResult('failed') }
      } catch { if (!cancelled) { setErr('We could not confirm that payment.'); setResult('failed') } }
    })()
    return () => { cancelled = true }
  }, [paidSession, refresh])

  useEffect(() => { if (ready && !paidSession && !valid) router.replace('/dashboard/plans') }, [ready, paidSession, valid, router])

  if (!ready) return <div style={{ flex: 1, minHeight: '100vh', background: BG }} aria-busy="true" />

  const header = (title: string, back = true) => (
    <div style={{ borderBottom: `1px solid ${LINE}`, padding: isPhone ? '14px 14px 12px' : '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>{title}</h1>
      {back && <Link href="/dashboard/plans" style={{ fontSize: 14, fontWeight: 700, color: TEXT2, textDecoration: 'none', border: `1px solid ${LINE}`, background: WHITE, borderRadius: 10, padding: '8px 14px' }}>Back to plans</Link>}
    </div>
  )

  if (paidSession) {
    const box: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, padding: isPhone ? 20 : 28, display: 'grid', gap: 16, maxWidth: 560 }
    return (
      <div style={{ fontFamily: FONT, background: BG, minHeight: '100vh', flex: 1, minWidth: 0 }}>
        {header('Payment', false)}
        <div style={{ padding: isPhone ? 12 : '20px 24px' }}>
          <div style={box} role="status">
            {result === 'checking' || result === null ? <div style={{ fontSize: 17, fontWeight: 800, color: TEXT }}>Confirming your payment...</div> : null}
            {result === 'paid' && (<>
              <div style={{ fontSize: 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>Your plan is on</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => router.push('/dashboard')} style={{ ...BTN.primary, minWidth: 190 }}>Go to your dashboard</button>
                <button type="button" onClick={() => router.push('/dashboard/get-started')} style={BTN.secondary}>Finish set-up</button>
              </div>
            </>)}
            {result === 'waiting' && (<>
              <div style={{ fontSize: 18, fontWeight: 800, color: TEXT }}>We have not received the payment yet</div>
              <div style={{ fontSize: 14, color: TEXT2, lineHeight: 1.55 }}>If you were charged, give it a minute and check again.</div>
              <button type="button" onClick={() => window.location.reload()} style={{ ...BTN.primary, minWidth: 190 }}>Check again</button>
            </>)}
            {result === 'failed' && (<>
              <div role="alert" style={{ fontSize: 15, fontWeight: 700, color: RED }}>{err}</div>
              <button type="button" onClick={() => window.location.reload()} style={{ ...BTN.primary, minWidth: 190 }}>Try again</button>
            </>)}
          </div>
        </div>
      </div>
    )
  }

  if (!valid) return <div style={{ flex: 1, minHeight: '100vh', background: BG }} aria-busy="true" />

  const info = PLAN_INFO.find(p => p.id === plan)!
  const planPrice = planMonthly(plan, size, annual)
  const was = planWas(plan, size, annual)
  // The Business plan already includes the voice assistant, so it is not offered as an add-on there
  const offered = ADDONS.filter(a => !(a.id === 'ai_assistant' && plan === 'business'))
  const chosen = offered.filter(a => !a.soon && addons.includes(a.id))
  const monthlyTotal = planPrice + chosen.reduce((t, a) => t + addonMonthly(a.id, plan, annual), 0)
  const dueNow = annual ? monthlyTotal * 12 : monthlyTotal
  const gst = Math.round((dueNow / 11) * 100) / 100
  const toggle = (id: AddonId) => setAddons(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))

  async function pay() {
    setBusy(true); setErr('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/billing/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ plan, size, billing: annual ? 'annual' : 'monthly', addons }) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok || !out.url) { setErr(out.message || 'Checkout could not start. Please try again.'); setBusy(false); return }
      window.location.href = out.url
    } catch { setErr('Checkout could not start. Please try again.'); setBusy(false) }
  }

  const card: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16 }
  const seg = (active: boolean): React.CSSProperties => ({ flex: 1, height: 38, border: 'none', borderRadius: 10, background: active ? WHITE : 'transparent', color: active ? TEXT : TEXT3, fontFamily: FONT, fontSize: 13.5, fontWeight: 800, cursor: 'pointer' })

  return (
    <div style={{ fontFamily: FONT, background: BG, minHeight: '100vh', flex: 1, minWidth: 0 }}>
      {header('Checkout')}
      <div style={{ padding: isPhone ? 12 : '20px 24px', paddingBottom: isPhone ? 'calc(90px + env(safe-area-inset-bottom))' : 48, maxWidth: 1120, display: 'grid', gridTemplateColumns: isPhone ? '1fr' : 'minmax(0, 1fr) 380px', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ minWidth: 190, flex: isPhone ? '1 1 100%' : '0 0 230px' }}>
              <label style={LABEL} htmlFor="co-size">Team size</label>
              <Select id="co-size" value={String(size)} onChange={e => setSize(Number(e.target.value))} style={{ width: '100%' }} options={SIZES.slice(0, CUSTOM_SIZE).map((s, i) => ({ value: String(i), label: s.label }))} />
            </div>
            <div style={{ flex: isPhone ? '1 1 100%' : '0 0 290px' }}>
              <div style={LABEL}>Billing</div>
              <div role="group" aria-label="Billing" style={{ display: 'flex', gap: 4, padding: 4, background: '#EEF1F5', borderRadius: 14 }}>
                <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)} style={seg(!annual)}>Monthly</button>
                <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)} style={seg(annual)}>Annual · save 15%</button>
              </div>
            </div>
          </div>

          <div role="radiogroup" aria-label="Plan" style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            {PLAN_INFO.map(p => {
              const on = plan === p.id
              const w = planWas(p.id, size, annual)
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(p.id)}
                  style={{ textAlign: 'left', cursor: 'pointer', fontFamily: FONT, background: WHITE, borderRadius: 14, padding: on ? '15px 17px' : '16px 18px', border: on ? `2px solid ${TEAL}` : `1px solid ${LINE}`, display: 'grid', gap: 8 }}>
                  <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 10, border: `2px solid ${on ? TEAL : '#CBD5E1'}`, display: 'grid', placeItems: 'center' }}>{on && <span style={{ width: 10, height: 10, borderRadius: 5, background: TEAL }} />}</span>
                  <span style={{ fontSize: 16, fontWeight: 900, color: TEXT, letterSpacing: '-0.02em' }}>{p.name}</span>
                  <span style={{ color: TEXT }}>
                    {w ? <s style={{ fontSize: 13.5, color: TEXT3, marginRight: 6 }}>${w}</s> : null}
                    <span style={{ fontSize: 24, fontWeight: 900, letterSpacing: '-0.03em' }}>${planMonthly(p.id, size, annual)}</span><span style={{ fontSize: 13, color: TEXT3 }}> /mo</span>
                  </span>
                  <span style={{ fontSize: 13, color: TEXT3 }}>{SIZES[size].users} {size === 0 ? 'user' : 'users'}</span>
                </button>
              )
            })}
          </div>

          <section style={{ ...card, overflow: 'hidden' }} aria-label="Plan add-ons">
            <div style={{ padding: isPhone ? '16px 16px 6px' : '18px 22px 8px', fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>Plan add-ons</div>
            {offered.map(a => {
              const on = !a.soon && addons.includes(a.id)
              return (
                <div key={a.id} onClick={a.soon ? undefined : () => toggle(a.id)} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: isPhone ? '14px 16px' : '16px 22px', borderTop: `1px solid ${LINE}`, cursor: a.soon ? 'default' : 'pointer', background: on ? '#F7FCFB' : WHITE }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: TEXT }}>{a.name}</span>
                    <span style={{ display: 'block', fontSize: 13.5, color: TEXT3, lineHeight: 1.5, marginTop: 2 }}>{a.blurb}</span>
                  </span>
                  {a.soon ? <span style={{ fontSize: 13.5, fontWeight: 700, color: TEXT3, whiteSpace: 'nowrap' }}>Coming soon</span> : (
                    <>
                      <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, whiteSpace: 'nowrap' }}>{money(addonMonthly(a.id, plan, annual))}<span style={{ fontSize: 12.5, fontWeight: 600, color: TEXT3 }}>/mo</span></span>
                      <button type="button" role="switch" aria-checked={on} aria-label={`${a.name} add-on`}
                        style={{ position: 'relative', flexShrink: 0, width: 56, height: 32, borderRadius: 16, border: 'none', padding: 0, cursor: 'pointer', background: on ? TEAL : '#E2E8F0', boxShadow: on ? 'inset 0 1px 2px rgba(0,0,0,.18)' : 'inset 0 1px 2px rgba(15,23,42,.12)', transition: 'background .18s ease' }}>
                        {on
                          ? <span aria-hidden="true" style={{ position: 'absolute', left: 9, top: 9, width: 14, height: 14, borderRadius: 7, border: '2.5px solid #fff', boxSizing: 'border-box' }} />
                          : <span aria-hidden="true" style={{ position: 'absolute', right: 10, top: 15, width: 12, height: 3, borderRadius: 1.5, background: '#94A3B8' }} />}
                        <span aria-hidden="true" style={{ position: 'absolute', top: 3, left: on ? 27 : 3, width: 26, height: 26, borderRadius: 13, background: '#fff', boxShadow: '0 1px 3px rgba(15,23,42,.28), 0 0 0 1px rgba(15,23,42,.04)', transition: 'left .18s ease' }} />
                      </button>
                    </>
                  )}
                </div>
              )
            })}
          </section>
        </div>

        <aside style={{ ...card, padding: isPhone ? 18 : 24, display: 'grid', gap: 16, position: isPhone ? 'static' : 'sticky', top: 16 }} aria-label="Order summary">
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>{info.name} plan</div>
            <div style={{ fontSize: 13.5, color: TEXT3, marginTop: 3 }}>{SIZES[size].label} · {annual ? 'Billed annually' : 'Billed monthly'}</div>
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: TEXT, marginBottom: 10 }}>{info.lead}</div>
            <div style={{ display: 'grid', gap: 9 }}>
              {info.details.map(d => <div key={d} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, color: TEXT2, lineHeight: 1.35 }}><Tick /><span>{d}</span></div>)}
            </div>
          </div>
          <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 14, display: 'grid', gap: 9, fontSize: 14, color: TEXT2 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><span>{info.name}</span><span>{was ? <s style={{ color: TEXT3, marginRight: 6 }}>{money(was)}</s> : null}{money(planPrice)}/mo</span></div>
            {chosen.map(a => <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><span>{a.name}</span><span>{money(addonMonthly(a.id, plan, annual))}/mo</span></div>)}
            {annual && <div style={{ display: 'flex', justifyContent: 'space-between', color: TEAL_DARK, fontWeight: 700 }}><span>Billed for 12 months</span><span>× 12</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: `1px solid ${LINE}`, paddingTop: 12, marginTop: 2 }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: TEXT }}>Total today</span>
              <span style={{ fontSize: 26, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>{money(dueNow)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: TEXT3 }}><span>Includes GST of {money(gst)}</span><span>AUD</span></div>
          </div>
          {err && <div role="alert" style={{ fontSize: 13.5, fontWeight: 600, color: RED }}>{err}</div>}
          <button type="button" onClick={pay} disabled={busy} style={{ ...BTN.primary, width: '100%', height: 50, fontSize: 16, ...(busy ? { opacity: 0.6, cursor: 'default' } : {}) }}>{busy ? 'Opening checkout...' : `Pay now · ${money(dueNow)}`}</button>
          <div style={{ fontSize: 12, color: TEXT3, lineHeight: 1.55, textAlign: 'center' }}>You will be taken to a secure payment page on Stripe to finish. Your card details are never entered or stored in Jobuls.</div>
        </aside>
      </div>
    </div>
  )
}

export default function CheckoutPage() {
  return <Suspense fallback={<div style={{ flex: 1, minHeight: '100vh', background: BG }} aria-busy="true" />}><Checkout /></Suspense>
}
