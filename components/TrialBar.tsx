'use client'

import React, { useState } from 'react'
import { usePathname } from 'next/navigation'
import { useBusinessData } from '@/lib/business-context'
import { daysLeftLabel, trialState } from '@/lib/trial'
import { planNoteFor } from '@/lib/tours'
import { useTour } from '@/components/Tour'

const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

const PLANS: { name: string; lines: string }[] = [
  { name: 'Starter', lines: 'Customer records, jobs and equipment, leads, quotes, scheduling and the field app, the service schedule, invoices and card payments, quote and invoice emails, basic reports and email support.' },
  { name: 'Pro', lines: 'Everything in Starter, plus QR asset records, service reminders, on-my-way and visit-moved messages, overdue invoice reminders, review requests and Xero and MYOB sync.' },
  { name: 'Business', lines: 'Everything in Pro, plus custom job templates, your own email wording, reports by crew and job type and priority support.' },
  { name: 'Add-ons', lines: 'Marketing emails and the AI receptionist can be added to any plan.' },
]

// A strip along the top of every page while someone is on their free trial: days left, a guide button,
// what this page is included in, and what each plan includes.
export function TrialBar() {
  const { trialEndsAt } = useBusinessData()
  const pathname = usePathname() || '/dashboard'
  const { start, hasTour } = useTour()
  const [plansOpen, setPlansOpen] = useState(false)
  const trial = trialState(trialEndsAt)
  if (!trial.onTrial && !trial.ended) return null
  const note = trial.onTrial ? planNoteFor(pathname) : null
  const urgent = trial.onTrial && trial.daysLeft <= 3

  return (
    <>
      <style>{`@media (max-width: 767px) { .trial-note { display: none !important; } .trial-bar { padding: 6px 12px !important; justify-content: flex-end; } }`}</style>
      <div className="trial-bar" style={{ flex: '0 0 auto', position: 'sticky', top: 0, zIndex: 40, display: 'flex', alignItems: 'center', gap: 12, minHeight: 46, padding: '6px 20px', background: '#FFFFFF', borderBottom: '1px solid #E8EDF2', fontFamily: FONT }}>
        {note && <div className="trial-note" style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={note}>{note}</div>}
        {!note && <div style={{ flex: 1 }} />}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: urgent || trial.ended ? '#B91C1C' : '#1F857C', whiteSpace: 'nowrap' }}>
            {trial.ended ? 'Your free trial has ended' : daysLeftLabel(trial.daysLeft)}
          </span>
          {hasTour && trial.onTrial && (
            <button type="button" onClick={start} style={{ height: 32, padding: '0 12px', border: '1px solid #D5DCE4', borderRadius: 9, background: '#fff', color: '#0B1220', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: FONT, whiteSpace: 'nowrap' }}>Guide me</button>
          )}
          <button type="button" onClick={() => setPlansOpen(true)} style={{ height: 32, padding: '0 12px', border: 'none', borderRadius: 9, background: '#2AA198', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: FONT, whiteSpace: 'nowrap' }}>See plans</button>
        </div>
      </div>
      {plansOpen && (
        <div role="dialog" aria-label="What each plan includes" onClick={() => setPlansOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 3500, background: 'rgba(11,18,32,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: FONT }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(560px, 100%)', maxHeight: '86vh', overflow: 'auto', background: '#fff', borderRadius: 16, padding: 22 }}>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#0B1220' }}>What each plan includes</div>
            <div style={{ fontSize: 13.5, color: '#64748B', margin: '4px 0 14px', lineHeight: 1.5 }}>
              {trial.onTrial ? 'During your trial everything is switched on so you can try it all. After the trial you keep the plan you choose.' : 'Your trial has ended, so you are on Starter. Contact Jobyra to move to Pro or Business.'}
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {PLANS.map(p => (
                <div key={p.name} style={{ border: '1px solid #E8EDF2', borderRadius: 12, padding: '12px 14px' }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#0B1220' }}>{p.name}</div>
                  <div style={{ fontSize: 13.5, color: '#334155', lineHeight: 1.5, marginTop: 3 }}>{p.lines}</div>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setPlansOpen(false)} style={{ marginTop: 16, width: '100%', height: 44, border: 'none', borderRadius: 10, background: '#0B1220', color: '#fff', fontWeight: 800, fontSize: 14.5, cursor: 'pointer', fontFamily: FONT }}>Close</button>
          </div>
        </div>
      )}
    </>
  )
}
