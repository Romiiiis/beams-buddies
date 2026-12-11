'use client'

import React, { useEffect, useState } from 'react'
import { BTN, BTN_SM, TEXT, TEXT3 } from '@/components/forms'
import { disablePush, enablePush, pushState, testPush, type PushState } from '@/lib/push-client'

const WORDS: Record<PushState, string> = {
  loading: 'Checking this device...',
  on: 'On for this device.',
  off: 'Get payments, bookings and enquiries on this device, even when Jobyra is closed.',
  blocked: 'Blocked. Allow notifications for Jobyra in this device’s settings, then come back.',
  install: 'On iPhone or iPad, first add Jobyra to your Home Screen (Share, then Add to Home Screen) and open it from there.',
  unsupported: 'This browser cannot show notifications.',
}

/** The switch for notifications on this device. */
export function PushToggle() {
  const [state, setState] = useState<PushState>('loading')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    let cancelled = false
    pushState().then(s => {
      if (!cancelled) setState(s)
    })
    return () => {
      cancelled = true
    }
  }, [])

  async function run(work: () => Promise<PushState | void>, done = '') {
    setBusy(true)
    setNote('')
    try {
      const next = await work()
      if (next) setState(next)
      setNote(done)
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'That did not work. Please try again.')
    }
    setBusy(false)
  }

  const busyStyle = busy ? BTN.disabled : null

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 160px', minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: TEXT }}>Phone notifications</div>
        <div style={{ fontSize: 12, color: TEXT3, marginTop: 2, lineHeight: 1.45 }}>{note || WORDS[state]}</div>
      </div>
      {(state === 'on' || state === 'off') && (
        <div style={{ display: 'flex', gap: 8 }}>
          {state === 'on' && (
            <button type="button" disabled={busy} style={{ ...BTN.secondary, ...BTN_SM, ...busyStyle }} onClick={() => run(testPush, 'Test sent. It should appear in a few seconds.')}>
              Send test
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            style={{ ...(state === 'on' ? BTN.secondary : BTN.primary), ...BTN_SM, ...busyStyle }}
            onClick={() => run(state === 'on' ? async () => { await disablePush(); return 'off' } : enablePush)}
          >
            {state === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        </div>
      )}
    </div>
  )
}
