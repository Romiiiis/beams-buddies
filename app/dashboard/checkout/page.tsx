'use client'

import React, { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { ADDONS, ANNUAL_DISCOUNT, CUSTOM_SIZE, PLAN_NAMES, SIZES, addonMonthly, isPlanId, planMonthly, planWas, type AddonId } from '@/lib/plan-pricing'
import { BTN, FONT, LINE, RED, TEAL, TEAL_DARK, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'

// Checkout for a plan chosen on the Plans page: add-ons first, then pay with Stripe. When Stripe sends the customer
// back, the payment is confirmed and the plan switches on straight away.

const BG = '#FAFAFA'
const money = (n: number) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

function Checkout() {
  const router = useRouter()
  const params = useSearchParams()
  const isPhone = useIsPhone()
  const { refresh } = useBusinessData()
  const plan = params.get('plan') || ''
  const size = Number(params.get('size'))
  const annual = params.get('billing') === 'annual'
  const paidSession = params.get('paid')
  const valid = isPlanId(plan) && Number.isInteger(size) && size >= 0 && size < CUSTOM_SIZE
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

  const wrap = (children: React.ReactNode, title = 'Checkout') => (
    <div style={{ fontFamily: FONT, background: BG, minHeight: '100vh', flex: 1, minWidth: 0 }}>
      <div style={{ borderBottom: `1px solid ${LINE}`, padding: isPhone ? '14px 14px 12px' : '16px 24px' }}>
        <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>{title}</h1>
      </div>
      <div style={{ padding: isPhone ? 12 : '20px 24px', paddingBottom: isPhone ? 'calc(90px + env(safe-area-inset-bottom))' : 48, maxWidth: 1000 }}>{children}</div>
    </div>
  )

  if (paidSession) {
    const box: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, padding: isPhone ? 20 : 28, display: 'grid', gap: 16, maxWidth: 560 }
    return wrap(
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
      </div>,
      'Payment'
    )
  }

  if (!valid) return wrap(null)
  const pid = plan as 'starter' | 'pro' | 'business'
  const planPrice = planMonthly(pid, size, annual)
  const chosen = ADDONS.filter(a => addons.includes(a.id))
  const monthlyTotal = planPrice + chosen.reduce((t, a) => t + addonMonthly(a.id, pid, annual), 0)
  const dueNow = annual ? monthlyTotal * 12 : monthlyTotal
  const toggle = (id: AddonId) => setAddons(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))

  async function pay() {
    setBusy(true); setErr('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/billing/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ plan: pid, size, billing: annual ? 'annual' : 'monthly', addons }) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok || !out.url) { setErr(out.message || 'Checkout could not start. Please try again.'); setBusy(false); return }
      window.location.href = out.url
    } catch { setErr('Checkout could not start. Please try again.'); setBusy(false) }
  }

  const card: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, padding: isPhone ? 16 : 22 }
  const h2: React.CSSProperties = { margin: 0, fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }
  return wrap(
    <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : 'minmax(0, 1fr) 340px', gap: 18, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 16 }}>
        <section style={{ ...card, display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }} aria-label="Your plan">
          <div>
            <h2 style={h2}>{PLAN_NAMES[pid]} plan</h2>
            <div style={{ fontSize: 13.5, color: TEXT3, marginTop: 4 }}>{SIZES[size].label} · {annual ? 'Billed annually' : 'Billed monthly'}</div>
          </div>
          <Link href="/dashboard/plans" style={{ fontSize: 14, fontWeight: 700, color: TEAL_DARK, textDecoration: 'underline' }}>Change plan</Link>
        </section>

        <section style={{ ...card, display: 'grid', gap: 4 }} aria-label="Plan add-ons">
          <h2 style={{ ...h2, marginBottom: 8 }}>Plan add-ons</h2>
          {ADDONS.map((a, i) => {
            const on = addons.includes(a.id)
            return (
              <label key={a.id} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '14px 0', borderTop: i ? `1px solid ${LINE}` : 'none', cursor: 'pointer' }}>
                <input type="checkbox" checked={on} onChange={() => toggle(a.id)} style={{ width: 22, height: 22, marginTop: 1, accentColor: TEAL, flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: TEXT }}>{a.name}</span>
                  <span style={{ display: 'block', fontSize: 13.5, color: TEXT3, lineHeight: 1.5, marginTop: 2 }}>{a.blurb}</span>
                </span>
                <span style={{ fontSize: 15, fontWeight: 800, color: TEXT, whiteSpace: 'nowrap' }}>{money(addonMonthly(a.id, pid, annual))}<span style={{ fontSize: 12.5, fontWeight: 600, color: TEXT3 }}>/mo</span></span>
              </label>
            )
          })}
        </section>
      </div>

      <section style={{ ...card, display: 'grid', gap: 12, position: isPhone ? 'static' : 'sticky', top: 16 }} aria-label="Order summary">
        <h2 style={h2}>Order summary</h2>
        <div style={{ display: 'grid', gap: 9, fontSize: 14, color: TEXT2 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><span>{PLAN_NAMES[pid]} · {SIZES[size].label}</span><span>{planWas(pid, size, annual) ? <s style={{ color: TEXT3, marginRight: 6 }}>{money(planWas(pid, size, annual) as number)}</s> : null}{money(planPrice)}/mo</span></div>
          {chosen.map(a => <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><span>{a.name}</span><span>{money(addonMonthly(a.id, pid, annual))}/mo</span></div>)}
          {annual && <div style={{ color: TEAL_DARK, fontWeight: 700 }}>Annual billing saves {Math.round((1 - ANNUAL_DISCOUNT) * 100)}%</div>}
        </div>
        <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>{annual ? 'Due today (per year)' : 'Due today'}</span>
          <span style={{ fontSize: 26, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>{money(dueNow)}</span>
        </div>
        <div style={{ fontSize: 12.5, color: TEXT3, lineHeight: 1.5 }}>AUD, GST included.{annual ? ` That is ${money(monthlyTotal)} a month.` : ''}</div>
        {err && <div role="alert" style={{ fontSize: 13.5, fontWeight: 600, color: RED }}>{err}</div>}
        <button type="button" onClick={pay} disabled={busy} style={{ ...BTN.primary, width: '100%', ...(busy ? { opacity: 0.6, cursor: 'default' } : {}) }}>{busy ? 'Opening checkout...' : 'Pay securely'}</button>
        <div style={{ fontSize: 12.5, color: TEXT3, textAlign: 'center' }}>Card details are entered on Stripe&apos;s secure page.</div>
      </section>
    </div>
  )
}

export default function CheckoutPage() {
  return <Suspense fallback={<div style={{ flex: 1, minHeight: '100vh', background: BG }} aria-busy="true" />}><Checkout /></Suspense>
}
