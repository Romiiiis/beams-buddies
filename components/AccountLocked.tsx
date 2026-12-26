'use client'

import React from 'react'
import Link from 'next/link'
import { BTN, FONT, LINE, TEXT, TEXT2, WHITE } from '@/components/forms'

/** Shown in place of every page once the trial is over (or the subscription has stopped) until it is paid. */
export function AccountLocked({ trialOver, payUrl }: { trialOver: boolean; payUrl: string | null }) {
  return (
    <div style={{ flex: 1, minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: FONT }}>
      <div style={{ width: 'min(460px, 100%)', background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, padding: 26, display: 'grid', gap: 14 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>{trialOver ? 'Your free trial has ended' : 'Your subscription has stopped'}</h1>
        <p style={{ margin: 0, fontSize: 14.5, color: TEXT2, lineHeight: 1.55 }}>Choose a plan to keep using Jobuls. Your customers, jobs, quotes and invoices are saved and come straight back once you pay.</p>
        {payUrl && <a href={payUrl} style={{ ...BTN.primary, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>Pay the outstanding invoice</a>}
        <Link href="/dashboard/plans" style={{ ...(payUrl ? BTN.secondary : BTN.primary), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>Choose a plan</Link>
      </div>
    </div>
  )
}

export function PaymentFailedBar({ payUrl }: { payUrl: string | null }) {
  return (
    <div role="alert" style={{ zIndex: 40, padding: '10px 20px', fontFamily: FONT, fontSize: 14, fontWeight: 700, color: '#B91C1C', borderBottom: `1px solid ${LINE}`, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <span>Your last payment did not go through.</span>
      {payUrl && <a href={payUrl} style={{ color: TEXT, fontWeight: 800 }}>Pay it now</a>}
    </div>
  )
}
