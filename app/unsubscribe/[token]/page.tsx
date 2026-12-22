'use client'

import React, { use, useEffect, useState } from 'react'

// The page a customer reaches from "unsubscribe" in a reminder or promotional email. The server decides everything
// (app/api/unsubscribe/route.ts); this page only shows the choice.

const TEXT = '#0B1220'
const TEXT3 = '#64748B'
const LINE = '#E3E8EE'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

export default function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const [state, setState] = useState<'loading' | 'ready' | 'done' | 'invalid'>('loading')
  const [business, setBusiness] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(async res => {
        const d = await res.json().catch(() => ({}))
        if (!res.ok) { setState('invalid'); return }
        setBusiness(d.business || '')
        setState(d.unsubscribed ? 'done' : 'ready')
      })
      .catch(() => setState('invalid'))
  }, [token])

  async function confirm() {
    setBusy(true); setError('')
    const res = await fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) { setError(d.message || 'Something went wrong. Please try again.'); return }
    setState('done')
  }

  const name = business || 'this business'
  return (
    <div style={{ minHeight: '100vh', background: '#FAFAFA', fontFamily: FONT, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 420, background: '#FFFFFF', border: `1px solid ${LINE}`, borderRadius: 16, padding: 24, textAlign: 'center' }}>
        {state === 'loading' && <div style={{ color: TEXT3, fontSize: 14 }}>Loading...</div>}
        {state === 'invalid' && <><h1 style={{ fontSize: 20, margin: 0, color: TEXT }}>Link not valid</h1><p style={{ color: TEXT3, fontSize: 14, lineHeight: 1.6, margin: '10px 0 0' }}>This unsubscribe link could not be used. Reply to the email and we will take you off the list.</p></>}
        {state === 'ready' && (
          <>
            <h1 style={{ fontSize: 20, margin: 0, color: TEXT, letterSpacing: '-0.02em' }}>Unsubscribe from reminders and offers</h1>
            <p style={{ color: TEXT3, fontSize: 14, lineHeight: 1.6, margin: '10px 0 20px' }}>Stop service reminders, review requests and offers from {name}. You will still get messages about your bookings, quotes and invoices.</p>
            {error && <p style={{ color: '#B91C1C', fontSize: 13 }}>{error}</p>}
            <button type="button" onClick={confirm} disabled={busy} style={{ height: 44, padding: '0 22px', borderRadius: 10, border: 'none', background: '#1F857C', color: '#FFFFFF', fontFamily: FONT, fontSize: 15, fontWeight: 700, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>{busy ? 'Working...' : 'Unsubscribe'}</button>
          </>
        )}
        {state === 'done' && <><h1 style={{ fontSize: 20, margin: 0, color: TEXT }}>You are unsubscribed</h1><p style={{ color: TEXT3, fontSize: 14, lineHeight: 1.6, margin: '10px 0 0' }}>{name} will not send you service reminders, review requests or offers.</p></>}
      </div>
    </div>
  )
}
