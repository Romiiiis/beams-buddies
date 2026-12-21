'use client'

import React, { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BTN, ConfirmDialog, FONT, LINE, RED, TEXT, TEXT2, WHITE } from '@/components/forms'

type State = { subscribed: boolean; cancelling?: boolean; endsAt?: string | null }

async function call(method: 'GET' | 'POST', body?: unknown) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/billing/cancel', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: body ? JSON.stringify(body) : undefined })
  return { ok: res.ok, out: await res.json().catch(() => ({})) }
}

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'the end of the period you have paid for')

/** Shown on the Plans page to a business that is paying: cancel, or take a cancellation back. */
export function SubscriptionCard() {
  const [state, setState] = useState<State | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    call('GET').then(r => { if (r.ok) setState(r.out) }).catch(() => {})
  }, [])

  if (!state?.subscribed) return null

  async function change(keep: boolean) {
    setBusy(true); setErr('')
    const r = await call('POST', { keep }).catch(() => null)
    setBusy(false); setConfirming(false)
    if (!r?.ok) return setErr(r?.out?.message || 'That did not work. Please try again.')
    setState(r.out)
  }

  return (
    <section aria-label="Your subscription" style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', fontFamily: FONT }}>
      <div>
        <div style={{ fontSize: 16, fontWeight: 900, color: TEXT }}>Your subscription</div>
        <div style={{ fontSize: 14, color: TEXT2, marginTop: 3 }}>{state.cancelling ? `Cancelled. You can keep using Jobyra until ${day(state.endsAt)}.` : `Renews on ${day(state.endsAt)}.`}</div>
        {err && <div role="alert" style={{ fontSize: 13.5, color: RED, marginTop: 6, fontWeight: 700 }}>{err}</div>}
      </div>
      {state.cancelling
        ? <button type="button" disabled={busy} onClick={() => change(true)} style={{ ...BTN.primary, ...(busy ? BTN.disabled : {}) }}>{busy ? 'Working...' : 'Keep my plan'}</button>
        : <button type="button" onClick={() => setConfirming(true)} style={BTN.secondary}>Cancel subscription</button>}
      {confirming && (
        <ConfirmDialog title="Cancel your subscription?" message={`You will not be charged again. You can keep using Jobyra until ${day(state.endsAt)}, then the account is locked. Your records are kept.`} confirmLabel="Cancel subscription" busyLabel="Cancelling..." busy={busy} onConfirm={() => change(false)} onCancel={() => setConfirming(false)} />
      )}
    </section>
  )
}
