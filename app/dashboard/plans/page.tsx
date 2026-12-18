'use client'

import React, { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { useBusinessData } from '@/lib/business-context'
import { trialState } from '@/lib/trial'
import { Select } from '@/components/Select'
import { BTN, FONT, LABEL, LINE, TEAL, TEAL_DARK, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'

// The pricing page from the website, inside the CRM: pick a team size and billing, point at a plan to see everything it
// includes, then choose it. Prices and wording match the website's pricing page.

const SITE = (process.env.NEXT_PUBLIC_MARKETING_URL || 'https://jobrae-preview-live.vercel.app').replace(/\/$/, '')
const BG = '#FAFAFA'

const SIZES = [
  { label: 'Just me', users: '1 user' },
  { label: '2-5 people', users: 'Up to 5 users' },
  { label: '6-10 people', users: 'Up to 10 users' },
  { label: '11-15 people', users: 'Up to 15 users' },
  { label: '16+ people', users: '16 or more users' },
]

type PlanId = 'starter' | 'pro' | 'business'
const PLANS: { id: PlanId; name: string; audience: string; prices: number[]; lead: string; details: string[] }[] = [
  { id: 'starter', name: 'Starter', audience: 'Quote, book, do the work and get paid.', prices: [49, 89, 149, 199], lead: 'Includes:', details: ['Customer and site records', 'Quotes with online approval', 'Calendar and team scheduling', 'Field app with checklists and photos', 'Invoices and card payment links', 'Booking, quote and invoice emails', 'Email support'] },
  { id: 'pro', name: 'Pro', audience: 'Save time on reminders, follow-ups and bookkeeping.', prices: [79, 129, 219, 289], lead: 'All Starter features, plus:', details: ['QR asset records', 'Service reminders by email and SMS', 'On-my-way and visit-moved texts', 'Overdue invoice reminders', 'Review requests after a job', 'Xero and MYOB sync', '100 SMS credits a month'] },
  { id: 'business', name: 'Business', audience: 'See how every crew and job type is performing.', prices: [129, 229, 339, 429], lead: 'All Pro features, plus:', details: ['Reporting by crew and job type', 'Custom job templates', 'Your own wording on every email', '300 SMS credits a month', 'Lower add-on prices', 'Priority support'] },
]

export default function PlansPage() {
  const isPhone = useIsPhone()
  const { plan: currentPlan, trialEndsAt } = useBusinessData()
  const trial = trialState(trialEndsAt)
  const [size, setSize] = useState(0)
  const [annual, setAnnual] = useState(false)
  const [viewing, setViewing] = useState<PlanId>('pro')
  const [chosen, setChosen] = useState<PlanId | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const custom = size === SIZES.length - 1
  // Wait for the browser so the layout is chosen from the real screen width, not the server's guess
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  // A plan already asked for shows as such, so the same request is not sent twice
  useEffect(() => {
    ;(async () => {
      const { data } = await supabase.from('plan_requests').select('plan').order('created_at', { ascending: false }).limit(1)
      const p = (data as { plan: PlanId }[] | null)?.[0]?.plan
      if (p) setChosen(p)
    })()
  }, [])

  const priceOf = (p: (typeof PLANS)[number]) => (custom ? 0 : annual ? Math.round(p.prices[size] * 0.85) : p.prices[size])
  const shown = PLANS.find(p => p.id === viewing) || PLANS[1]
  const owned = trial.onTrial ? null : (currentPlan as PlanId)

  async function choose() {
    setBusy(true); setMsg(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('signed out')
      const { data: u } = await getUserRow(session.user.id)
      if (!u) throw new Error('no business')
      const { error } = await supabase.from('plan_requests').insert({ business_id: u.business_id, requested_by: session.user.id, plan: viewing, team_size: SIZES[size].label, billing: annual ? 'annual' : 'monthly' })
      if (error) throw error
      setChosen(viewing)
      setMsg({ ok: true, text: `Thanks. We have your request for ${shown.name}. Jobyra will switch it on and email you to confirm.` })
    } catch {
      setMsg({ ok: false, text: 'We could not send that. Please try again.' })
    }
    setBusy(false)
  }

  const tab = (active: boolean): React.CSSProperties => ({ flex: 1, height: 38, border: 'none', borderRadius: 10, background: active ? WHITE : 'transparent', color: active ? TEXT : TEXT3, fontFamily: FONT, fontSize: 13.5, fontWeight: 800, cursor: 'pointer' })

  if (!ready) return <div style={{ flex: 1, minHeight: '100vh', background: BG }} aria-busy="true" />

  return (
    <div style={{ fontFamily: FONT, background: BG, minHeight: '100vh', flex: 1, minWidth: 0 }}>
      <div style={{ borderBottom: `1px solid ${LINE}`, padding: isPhone ? '14px 14px 12px' : '16px 24px' }}>
        <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Plans</h1>
      </div>
      <div style={{ padding: isPhone ? 12 : '20px 24px', paddingBottom: isPhone ? 'calc(90px + env(safe-area-inset-bottom))' : 48, display: 'grid', gap: 16, maxWidth: 1100 }}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ minWidth: 200, flex: isPhone ? '1 1 100%' : '0 0 240px' }}>
            <label style={LABEL} htmlFor="plan-size">Team size</label>
            <Select id="plan-size" value={String(size)} onChange={e => setSize(Number(e.target.value))} style={{ width: '100%' }} options={SIZES.map((s, i) => ({ value: String(i), label: s.label }))} />
          </div>
          <div style={{ flex: isPhone ? '1 1 100%' : '0 0 300px' }}>
            <div style={LABEL}>Billing</div>
            <div role="group" aria-label="Billing" style={{ display: 'flex', gap: 4, padding: 4, background: '#EEF1F5', borderRadius: 14 }}>
              <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)} style={tab(!annual)}>Monthly</button>
              <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)} style={tab(annual)}>Annual · save 15%</button>
            </div>
          </div>
        </div>

        <div role="radiogroup" aria-label="Plans" style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {PLANS.map(p => {
            const on = viewing === p.id
            return (
              <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setViewing(p.id)} onMouseEnter={() => setViewing(p.id)} onFocus={() => setViewing(p.id)}
                style={{ textAlign: 'left', cursor: 'pointer', fontFamily: FONT, background: WHITE, borderRadius: 14, padding: on ? '17px 19px' : '18px 20px', border: on ? `2px solid ${TEAL}` : `1px solid ${LINE}`, display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                  <span style={{ fontSize: 17, fontWeight: 900, color: TEXT }}>{p.name}</span>
                  {owned === p.id && <span style={{ fontSize: 12, fontWeight: 800, color: TEAL_DARK }}>Your plan</span>}
                  {chosen === p.id && owned !== p.id && <span style={{ fontSize: 12, fontWeight: 800, color: TEAL_DARK }}>Requested</span>}
                  {!owned && chosen !== p.id && p.id === 'pro' && <span style={{ fontSize: 12, fontWeight: 700, color: TEAL_DARK }}>Recommended</span>}
                </div>
                <div style={{ color: TEXT }}>
                  {custom ? <span style={{ fontSize: 22, fontWeight: 900 }}>Let&apos;s chat</span> : <><span style={{ fontSize: 30, fontWeight: 900, letterSpacing: '-0.03em' }}>${priceOf(p)}</span><span style={{ fontSize: 13, color: TEXT3 }}> /mo</span></>}
                </div>
                <div style={{ fontSize: 12.5, color: TEXT3 }}>{SIZES[size].users} · {custom ? 'Priced for your team' : annual ? 'Billed annually, GST included' : 'Billed monthly, GST included'}</div>
                <div style={{ fontSize: 13.5, color: TEXT2, lineHeight: 1.45 }}>{p.audience}</div>
              </button>
            )
          })}
        </div>

        <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: isPhone ? 16 : 22, display: 'grid', gap: 14 }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>What is included in {shown.name}</div>
            <div style={{ fontSize: 13.5, color: TEXT3, marginTop: 4 }}>{shown.lead}</div>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: isPhone ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '10px 28px' }}>
            {shown.details.map(d => (
              <li key={d} style={{ display: 'flex', gap: 10, fontSize: 14.5, color: TEXT2, lineHeight: 1.4 }}>
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={TEAL} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }}><path d="m5 12 5 5 9-10" /></svg>
                <span>{d}</span>
              </li>
            ))}
          </ul>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', borderTop: `1px solid ${LINE}`, paddingTop: 14 }}>
            {custom ? (
              <a href={`${SITE}/contact`} target="_blank" rel="noopener noreferrer" style={{ ...BTN.primary, textDecoration: 'none', minWidth: 200 }}>Contact us for a quote</a>
            ) : (
              <button type="button" onClick={choose} disabled={busy || chosen === viewing || owned === viewing} style={{ ...BTN.primary, minWidth: 200, ...(busy || chosen === viewing || owned === viewing ? BTN.disabled : {}) }}>
                {owned === viewing ? 'This is your plan' : chosen === viewing ? 'Requested' : busy ? 'Sending...' : `Choose ${shown.name}`}
              </button>
            )}
            <a href={`${SITE}/pricing`} target="_blank" rel="noopener noreferrer" style={{ ...BTN.secondary, textDecoration: 'none' }}>See full pricing and features</a>
          </div>
          {msg && <div role="status" style={{ fontSize: 13.5, fontWeight: 600, color: msg.ok ? TEAL_DARK : '#B91C1C' }}>{msg.text}</div>}
          <div style={{ fontSize: 12.5, color: TEXT3, lineHeight: 1.5 }}>Marketing emails and the AI receptionist can be added to any plan. Prices are per month in AUD and go up with team size.</div>
        </div>
      </div>
    </div>
  )
}
