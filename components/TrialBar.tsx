'use client'

import React, { useState } from 'react'
import { usePathname } from 'next/navigation'
import { useBusinessData } from '@/lib/business-context'
import { daysLeftLabel, trialState } from '@/lib/trial'
import { planAvailabilityFor } from '@/lib/tours'
import { useTour } from '@/components/Tour'

const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

const SITE = (process.env.NEXT_PUBLIC_MARKETING_URL || 'https://jobrae-preview-live.vercel.app').replace(/\/$/, '')

// Same plans and starting prices as the pricing page on the website (price is per month for one user, GST included)
const PLANS: { name: string; from: number; who: string; points: string[]; featured?: boolean }[] = [
  { name: 'Starter', from: 49, who: 'Quote, book, do the work and get paid.', points: ['Customers, jobs and equipment', 'Quotes with online approval', 'Scheduling and the field app', 'Invoices and card payments', 'Email support'] },
  { name: 'Pro', from: 79, who: 'Save time on reminders and follow-ups.', featured: true, points: ['Everything in Starter', 'Service reminders', 'Overdue invoice reminders', 'Review requests', 'Xero and MYOB sync'] },
  { name: 'Business', from: 129, who: 'See how every crew and job type performs.', points: ['Everything in Pro', 'Reports by crew and job type', 'Your own email wording', 'Custom job templates', 'Priority support'] },
]

// A strip along the top of every page while someone is on their free trial: days left, a guide button,
// what this page is included in, and what each plan includes.
const TICK = <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#2AA198" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>

export function TrialBar() {
  const { trialEndsAt } = useBusinessData()
  const pathname = usePathname() || '/dashboard'
  const { start, hasTour } = useTour()
  const [plansOpen, setPlansOpen] = useState(false)
  const trial = trialState(trialEndsAt)
  if (!trial.onTrial && !trial.ended) return null
  const avail = trial.onTrial ? planAvailabilityFor(pathname) : null
  const urgent = trial.onTrial && trial.daysLeft <= 3
  // share of the 14 days still to go: full at sign-up, empty when the trial ends
  const left = trial.ended ? 0 : Math.min(1, Math.max(0, (new Date(trialEndsAt as string).getTime() - Date.now()) / (14 * 86400000)))
  const pct = Math.round(left * 100)
  const tone = urgent || trial.ended ? '#B91C1C' : '#2AA198'

  return (
    <>
      <style>{`.trial-meter { display: flex; align-items: center; gap: 10px; } .trial-bar-track { width: 150px; } @media (max-width: 767px) { .trial-bar { position: static !important; padding: 10px 16px 4px !important; justify-content: space-between; flex-wrap: wrap; } .trial-note { order: -1; flex: 1 1 100% !important; } .trial-meter { flex-direction: column; align-items: flex-start; gap: 5px; } .trial-right { align-items: flex-end !important; } .plan-grid-mini { grid-template-columns: 1fr !important; } }`}</style>
      <div className="trial-bar" style={{ flex: '0 0 auto', position: 'sticky', top: 0, zIndex: 40, display: 'flex', alignItems: 'center', gap: 12, minHeight: 52, padding: '8px 20px', background: '#FAFAFA', fontFamily: FONT }}>
        {avail && (
          <div className="trial-note" style={{ flex: 1, minWidth: 0 }}>
            {avail === 'addon' ? (
              <span style={{ fontSize: 13, fontWeight: 600, color: '#475569' }}>Add-on for any plan</span>
            ) : (
              <div role="group" aria-label="Plans that include this page" style={{ display: 'flex', alignItems: 'center' }}>
                {([['starter', 'Starter'], ['pro', 'Pro'], ['business', 'Business']] as const).map(([k, label], i) => (
                  <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 600, color: avail[k] ? '#0B1220' : '#94A3B8', padding: i ? '0 12px' : '0 12px 0 0', borderLeft: i ? '1px solid #E2E8F0' : 'none' }}>
                    {avail[k] ? TICK : <span aria-hidden="true" style={{ width: 14, textAlign: 'center' }}>–</span>}
                    {label}
                    <span style={{ position: 'absolute', left: -9999 }}>{avail[k] ? ' included' : ' not included'}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        {!avail && <div style={{ flex: 1 }} />}
        <div className="trial-right" style={{ display: 'inline-flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
          <div className="trial-meter">
            <span style={{ fontSize: 13, fontWeight: 800, color: urgent || trial.ended ? '#B91C1C' : '#1F857C', whiteSpace: 'nowrap', lineHeight: 1 }}>
              {trial.ended ? 'Your free trial has ended' : daysLeftLabel(trial.daysLeft)}
            </span>
            <div className="trial-bar-track" role="progressbar" aria-label="Trial time left" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ position: 'relative', height: 22, borderRadius: 8, background: '#E9EDF2', overflow: 'hidden' }}>
              <div style={{ width: `max(${pct}%, 46px)`, height: '100%', borderRadius: 8, background: tone, position: 'relative', transition: 'width .3s ease' }}>
                <span style={{ position: 'absolute', right: 2, top: 2, bottom: 2, minWidth: 38, padding: '0 6px', borderRadius: 6, background: 'rgba(255,255,255,.26)', border: '1px solid rgba(255,255,255,.5)', color: '#fff', fontSize: 11.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
              </div>
            </div>
          </div>
          {hasTour && trial.onTrial && (
            <button type="button" onClick={start} style={{ height: 32, padding: '0 12px', border: 'none', borderRadius: 9, background: '#0B1220', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: FONT, whiteSpace: 'nowrap' }}>Guide me</button>
          )}
          <button type="button" onClick={() => setPlansOpen(true)} style={{ height: 32, padding: '0 12px', border: 'none', borderRadius: 9, background: '#2AA198', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: FONT, whiteSpace: 'nowrap' }}>See plans</button>
        </div>
      </div>
      {plansOpen && (
        <div role="dialog" aria-label="What each plan includes" onClick={() => setPlansOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 3500, background: 'rgba(11,18,32,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: FONT }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(860px, 100%)', maxHeight: '90vh', overflow: 'auto', background: '#fff', borderRadius: 16, padding: 22 }}>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#0B1220' }}>What each plan includes</div>
            <div style={{ fontSize: 13.5, color: '#64748B', margin: '4px 0 14px', lineHeight: 1.5 }}>
              {trial.onTrial ? 'During your trial everything is switched on so you can try it all. After the trial you keep the plan you choose.' : 'Your trial has ended, so you are on Starter. Contact Jobyra to move to Pro or Business.'}
            </div>
            <div className="plan-grid-mini" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
              {PLANS.map(p => (
                <div key={p.name} style={{ border: p.featured ? '2px solid #2AA198' : '1px solid #E8EDF2', borderRadius: 12, padding: p.featured ? '13px 15px' : '14px 16px', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#0B1220' }}>{p.name}{p.featured && <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: '#1F857C' }}>Recommended</span>}</div>
                  <div style={{ marginTop: 6, color: '#0B1220' }}><span style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.03em' }}>${p.from}</span><span style={{ fontSize: 13, color: '#64748B' }}> /mo from, 1 user</span></div>
                  <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.45, marginTop: 4 }}>{p.who}</div>
                  <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: 7 }}>
                    {p.points.map(pt => (
                      <li key={pt} style={{ display: 'flex', gap: 8, fontSize: 13.5, color: '#334155', lineHeight: 1.4 }}>
                        <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="#2AA198" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }}><path d="m5 12 5 5 9-10" /></svg>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 13, color: '#64748B', marginTop: 12, lineHeight: 1.5 }}>Marketing emails and the AI receptionist can be added to any plan. Prices go up with team size.</div>
            <a href={`${SITE}/pricing`} target="_blank" rel="noopener noreferrer" style={{ display: 'block', marginTop: 12, textAlign: 'center', height: 44, lineHeight: '44px', borderRadius: 10, border: '1px solid #2AA198', color: '#1F857C', fontWeight: 800, fontSize: 14.5, textDecoration: 'none' }}>See full pricing and features</a>
            <button type="button" onClick={() => setPlansOpen(false)} style={{ marginTop: 16, width: '100%', height: 44, border: 'none', borderRadius: 10, background: '#0B1220', color: '#fff', fontWeight: 800, fontSize: 14.5, cursor: 'pointer', fontFamily: FONT }}>Close</button>
          </div>
        </div>
      )}
    </>
  )
}
