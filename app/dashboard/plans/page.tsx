'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CUSTOM_SIZE, SIZES, planMonthly, planWas, type PlanId } from '@/lib/plan-pricing'
import { useBusinessData } from '@/lib/business-context'
import { trialState } from '@/lib/trial'
import { Select } from '@/components/Select'
import { BTN, FONT, LABEL, LINE, TEAL, TEAL_DARK, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'

// The pricing page from the website, inside the CRM: every plan with everything it includes, then the full comparison.
// Prices and wording match the website's pricing page.

const SITE = (process.env.NEXT_PUBLIC_MARKETING_URL || 'https://jobrae-preview-live.vercel.app').replace(/\/$/, '')
const BG = '#FAFAFA'

const PLANS: { id: PlanId; name: string; audience: string; lead: string; details: string[] }[] = [
  { id: 'starter', name: 'Starter', audience: 'Quote, book, do the work and get paid.', lead: 'Includes', details: ['Customer and site records', 'Quotes with online approval', 'Calendar and team scheduling', 'Field app with checklists and photos', 'Invoices and card payment links', 'Booking, quote and invoice emails', 'Email support'] },
  { id: 'pro', name: 'Pro', audience: 'Save time on reminders, follow-ups and bookkeeping.', lead: 'All Starter features, plus', details: ['QR asset records', 'Service reminders by email and SMS', 'On-my-way and visit-moved texts', 'Overdue invoice reminders', 'Review requests after a job', 'Xero and MYOB sync', '100 SMS credits a month'] },
  { id: 'business', name: 'Business', audience: 'See how every crew and job type is performing.', lead: 'All Pro features, plus', details: ['Reporting by crew and job type', 'Custom job templates', 'Your own wording on every email', '300 SMS credits a month', 'Lower add-on prices', 'Priority support'] },
]

const COMPARE: { title: string; rows: string[][] }[] = [
  { title: 'Core CRM', rows: [['Users included', 'Team size', 'Team size', 'Team size'], ['Customer and site history', 'Included', 'Included', 'Included'], ['Jobs and equipment records', 'Included', 'Included', 'Included'], ['QR asset records', 'No', 'Included', 'Included'], ['Custom job templates', 'No', 'No', 'Included'], ['Leads and enquiry list', 'Included', 'Included', 'Included']] },
  { title: 'Quotes, scheduling and the field', rows: [['Quotes, approvals & e-signatures', 'Included', 'Included', 'Included'], ['Calendar and scheduling', 'Included', 'Included', 'Included'], ['Field app with checklists and photos', 'Included', 'Included', 'Included'], ['Shared crew schedule', 'Included', 'Included', 'Included'], ['Service schedule and due-soon list', 'Included', 'Included', 'Included']] },
  { title: 'Invoices and payments', rows: [['Invoices and payment links', 'Included', 'Included', 'Included'], ['Online card payments', 'Included', 'Included', 'Included'], ['Overdue invoice reminders', 'No', 'Included', 'Included'], ['Accounting integrations', 'No', 'Xero, MYOB', 'Xero, MYOB']] },
  { title: 'Emails and messages sent from the app', rows: [['Quote and invoice emails with your logo', 'Included', 'Included', 'Included'], ['Booking confirmation emails', 'Included', 'Included', 'Included'], ['Automated service reminders', 'No', 'Email and SMS', 'Email and SMS'], ['On-my-way and rescheduled-visit messages', 'No', 'Included', 'Included'], ['Review request after a job', 'No', 'Included', 'Included'], ['Your own wording on every email', 'No', 'No', 'Included'], ['Included SMS credits each month', 'No', '100', '300']] },
  { title: 'Reporting', rows: [['Reporting', 'Snapshot', 'Team view', 'Detailed'], ['Revenue, jobs and quotes reports', 'Included', 'Included', 'Included'], ['Reporting by crew and job type', 'No', 'No', 'Included']] },
  { title: 'Add-ons', rows: [['AI receptionist', 'Add-on', 'Add-on', 'Add-on, lower price'], ['Marketing and promotional emails', 'Add-on', 'Add-on', 'Add-on, lower price'], ['Extra SMS credits', 'Add-on', 'Add-on', 'Add-on'], ['Support', 'Email', 'Email', 'Priority preview']] },
]

const Tick = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={TEAL} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="m5 12 5 5 9-10" /></svg>
)

export default function PlansPage() {
  const isPhone = useIsPhone()
  const { plan: currentPlan, trialEndsAt } = useBusinessData()
  const trial = trialState(trialEndsAt)
  const [size, setSize] = useState(0)
  const [annual, setAnnual] = useState(false)
  const router = useRouter()
  const [showCompare, setShowCompare] = useState(true)
  const custom = size === CUSTOM_SIZE
  // Wait for the browser so the layout is chosen from the real screen width, not the server's guess
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  const owned = trial.onTrial ? null : (currentPlan as PlanId)
  const shownPrice = (p: (typeof PLANS)[number]) => planMonthly(p.id, size, annual)

  // Choosing a plan goes straight to checkout, where add-ons can be added before paying
  const choose = (p: (typeof PLANS)[number]) => router.push(`/dashboard/checkout?plan=${p.id}&size=${size}&billing=${annual ? 'annual' : 'monthly'}`)

  const seg = (active: boolean): React.CSSProperties => ({ flex: 1, height: 38, border: 'none', borderRadius: 10, background: active ? WHITE : 'transparent', color: active ? TEXT : TEXT3, fontFamily: FONT, fontSize: 13.5, fontWeight: 800, cursor: 'pointer' })

  const cell = (value: string, col: number) => {
    if (value === 'Included') return <span aria-label="Included" style={{ display: 'inline-flex' }}><Tick /></span>
    if (value === 'No') return <span aria-label="Not included" style={{ color: '#B6C0CC', fontWeight: 800 }}>–</span>
    if (value === 'Team size') return <span style={{ fontWeight: 700, color: TEXT }}>{SIZES[size].users}</span>
    return <span style={{ fontWeight: col === 1 ? 800 : 600, color: TEXT, fontSize: 13.5 }}>{value}</span>
  }

  if (!ready) return <div style={{ flex: 1, minHeight: '100vh', background: BG }} aria-busy="true" />

  return (
    <div style={{ fontFamily: FONT, background: BG, minHeight: '100vh', flex: 1, minWidth: 0 }}>
      <div style={{ borderBottom: `1px solid ${LINE}`, padding: isPhone ? '14px 14px 12px' : '16px 24px' }}>
        <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Plans</h1>
      </div>
      <div style={{ padding: isPhone ? 12 : '20px 24px', paddingBottom: isPhone ? 'calc(90px + env(safe-area-inset-bottom))' : 48, display: 'grid', gap: 18, maxWidth: 1120 }}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ minWidth: 200, flex: isPhone ? '1 1 100%' : '0 0 240px' }}>
            <label style={LABEL} htmlFor="plan-size">Team size</label>
            <Select id="plan-size" value={String(size)} onChange={e => setSize(Number(e.target.value))} style={{ width: '100%' }} options={SIZES.map((s, i) => ({ value: String(i), label: s.label }))} />
            <div style={{ marginTop: 6, fontSize: 12.5, color: TEXT3, lineHeight: 1.45 }}>People who log in to Jobyra, including you</div>
          </div>
          <div style={{ flex: isPhone ? '1 1 100%' : '0 0 300px' }}>
            <div style={LABEL}>Billing</div>
            <div role="group" aria-label="Billing" style={{ display: 'flex', gap: 4, padding: 4, background: '#EEF1F5', borderRadius: 14 }}>
              <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)} style={seg(!annual)}>Monthly</button>
              <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)} style={seg(annual)}>Annual · save 15%</button>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: isPhone ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: 14, alignItems: 'stretch' }}>
          {PLANS.map(p => {
            const featured = p.id === 'pro'
            const isOwned = owned === p.id
            const disabled = isOwned
            return (
              <section key={p.id} aria-label={`${p.name} plan`} style={{ background: WHITE, borderRadius: 16, padding: featured ? '23px 23px' : '24px 24px', border: featured ? `2px solid ${TEAL}` : `1px solid ${LINE}`, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>{p.name}</h2>
                    {isOwned ? <span style={{ fontSize: 12.5, fontWeight: 800, color: TEAL_DARK }}>Your plan</span> : featured ? <span style={{ fontSize: 12.5, fontWeight: 800, color: TEAL_DARK }}>Recommended</span> : null}
                  </div>
                  <div style={{ fontSize: 14, color: TEXT2, lineHeight: 1.5, marginTop: 6, minHeight: isPhone ? 0 : 42 }}>{p.audience}</div>
                </div>

                <div style={{ minHeight: isPhone ? 0 : 92 }}>
                  {custom ? (
                    <div style={{ fontSize: 26, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>Let&apos;s chat</div>
                  ) : (
                    <>
                      {planWas(p.id, size, annual) && <div style={{ fontSize: 15, color: TEXT3, textDecoration: 'line-through' }}>${planWas(p.id, size, annual)}/mo</div>}
                      <div style={{ color: TEXT }}><span style={{ fontSize: 38, fontWeight: 900, letterSpacing: '-0.04em' }}>${shownPrice(p)}</span><span style={{ fontSize: 14, color: TEXT3 }}> /mo</span></div>
                      <div style={{ fontSize: 12.5, color: TEXT3, marginTop: 2 }}>{annual ? 'Billed annually' : 'Billed monthly'} · GST included</div>
                    </>
                  )}
                  <div style={{ fontSize: 13, color: TEXT2, marginTop: 6, fontWeight: 600 }}>{SIZES[size].users} {size === 0 ? 'user' : 'users'}</div>
                </div>

                {custom ? (
                  <a href={`${SITE}/contact`} target="_blank" rel="noopener noreferrer" style={{ ...BTN.primary, textDecoration: 'none', width: '100%', textAlign: 'center', boxSizing: 'border-box' }}>Contact us</a>
                ) : (
                  <button type="button" onClick={() => choose(p)} disabled={disabled} style={{ ...(featured ? BTN.primary : BTN.secondary), width: '100%', ...(disabled ? { opacity: 0.55, cursor: 'default' } : {}) }}>
                    {isOwned ? 'Your current plan' : `Choose ${p.name}`}
                  </button>
                )}

                <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 14, display: 'grid', gap: 11, alignContent: 'start' }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: TEXT }}>{p.lead}</div>
                  {p.details.map(d => (
                    <div key={d} style={{ display: 'flex', gap: 10, fontSize: 14, color: TEXT2, lineHeight: 1.4 }}><span style={{ marginTop: 2 }}><Tick size={15} /></span><span>{d}</span></div>
                  ))}
                </div>
              </section>
            )
          })}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setShowCompare(v => !v)} aria-expanded={showCompare} style={{ ...BTN.secondary, minWidth: 220 }}>{showCompare ? 'Hide feature comparison' : 'Compare all features'}</button>
          <a href={`${SITE}/pricing`} target="_blank" rel="noopener noreferrer" style={{ ...BTN.secondary, textDecoration: 'none' }}>See full pricing on our website</a>
        </div>

        {showCompare && (
          <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, overflowX: 'auto' }}>
            <table style={{ width: '100%', minWidth: 560, borderCollapse: 'collapse', fontFamily: FONT }}>
              <caption style={{ position: 'absolute', left: -9999 }}>Jobyra plan features and limits</caption>
              <thead>
                <tr>
                  <th scope="col" style={{ ...TH, textAlign: 'left', width: '40%' }}><span style={{ position: 'absolute', left: -9999 }}>Feature</span></th>
                  {PLANS.map((p, i) => (
                    <th key={p.id} scope="col" style={{ ...TH, borderBottom: i === 1 ? `2px solid ${TEAL}` : `1px solid ${LINE}` }}>
                      <div style={{ fontSize: 15, fontWeight: 900, color: TEXT }}>{p.name}</div>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: TEXT3, marginTop: 2 }}>{custom ? "Let's chat" : `$${shownPrice(p)}/mo`}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              {COMPARE.map(g => (
                <tbody key={g.title}>
                  <tr><th scope="colgroup" colSpan={4} style={{ textAlign: 'left', padding: '16px 16px 8px', fontSize: 12, fontWeight: 800, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.06em', background: '#F8FAFC', borderTop: `1px solid ${LINE}` }}>{g.title}</th></tr>
                  {g.rows.map(row => (
                    <tr key={row[0]}>
                      <th scope="row" style={{ textAlign: 'left', padding: '12px 16px', fontSize: 14, fontWeight: 600, color: TEXT, borderTop: `1px solid ${LINE}` }}>{row[0]}</th>
                      {row.slice(1).map((v, i) => <td key={i} style={{ textAlign: 'center', padding: '12px 10px', borderTop: `1px solid ${LINE}` }}>{cell(v, i)}</td>)}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}

        <div style={{ fontSize: 12.5, color: TEXT3, lineHeight: 1.6 }}>Prices are per month in AUD and go up with team size. Marketing emails and the AI receptionist can be added to any plan.</div>
      </div>
    </div>
  )
}

const TH: React.CSSProperties = { padding: '16px 10px', textAlign: 'center', fontWeight: 400 }
