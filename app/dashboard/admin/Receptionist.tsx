'use client'

// Jobuls owner only: what is connected for the AI receptionist, and which phone number belongs to which business.
// The server checks the signed-in person is the owner; this only draws the controls.
import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BTN, BTN_SM, FIELD, LINE, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'
import { STATUS_DOT } from '@/components/Status'
import { showPhone } from '@/lib/receptionist/phone'

async function api(path: string, method: 'GET' | 'POST', body?: unknown) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${session?.access_token ?? ''}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null)
  const out = await res?.json().catch(() => null)
  if (!res?.ok) throw new Error(out?.message || 'That did not work. Try again.')
  return out
}

/** Business id to number. null while loading, or when the receptionist is not in the database yet. */
export function useReceptionistNumbers() {
  const [numbers, setNumbers] = useState<Record<string, string> | null>(null)
  useEffect(() => {
    supabase.rpc('admin_receptionist_numbers').then(({ data, error }) => {
      if (!error) setNumbers(Object.fromEntries(((data as { business_id: string; phone_number: string }[]) || []).map(n => [n.business_id, n.phone_number])))
    })
  }, [])
  const set = useCallback((businessId: string, number: string) => setNumbers(all => (all ? { ...all, [businessId]: number } : all)), [])
  return [numbers, set] as const
}

function Line({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 13, lineHeight: 1.5, color: TEXT2 }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, flexShrink: 0, background: ok ? STATUS_DOT.success : STATUS_DOT.muted, transform: 'translateY(-1px)' }} />
      <span style={{ minWidth: 0 }}>{children}</span>
    </div>
  )
}

type Platform = { retell: boolean; agent: boolean; twilio: boolean; trunk: boolean; ai: boolean; model: string; message?: string }

export function ReceptionistPlatform() {
  const [status, setStatus] = useState<Platform | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    api('/api/receptionist/setup', 'GET').then(setStatus).catch(e => setNote((e as Error).message))
  }, [])

  async function setUp() {
    setBusy(true)
    setNote('')
    try {
      const out = await api('/api/receptionist/setup', 'POST')
      setStatus(out)
      setNote(out.message || 'Done.')
    } catch (e) {
      setNote((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, padding: 16, marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: TEXT }}>AI receptionist</h2>
        {status && (
          <button type="button" onClick={setUp} disabled={busy || !status.retell} style={{ ...BTN.primary, ...BTN_SM, ...(busy || !status.retell ? BTN.disabled : {}) }}>
            {busy ? 'Working...' : status.agent ? 'Update voice agent' : 'Set up voice agent'}
          </button>
        )}
      </div>
      {status && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 6, marginTop: 12 }}>
          <Line ok={status.retell}>{status.retell ? 'Retell is connected' : 'Retell key not added'}</Line>
          <Line ok={status.agent}>{status.agent ? 'Voice agent is set up' : 'Voice agent not set up'}</Line>
          <Line ok={status.twilio}>{status.twilio ? 'Twilio is connected' : 'Twilio keys not added'}</Line>
          <Line ok={status.trunk}>{status.trunk ? 'Twilio trunk address added' : 'Twilio trunk address not added'}</Line>
          <Line ok={status.ai}>{status.ai ? `Text replies on (${status.model})` : 'AI key not added'}</Line>
        </div>
      )}
      {note && <div role="status" style={{ marginTop: 10, fontSize: 13, color: TEXT3, lineHeight: 1.5 }}>{note}</div>}
    </div>
  )
}

export function ReceptionistNumber({ businessId, current, onSaved }: { businessId: string; current: string; onSaved: (businessId: string, number: string) => void }) {
  const [value, setValue] = useState(current ? showPhone(current) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [steps, setSteps] = useState<{ label: string; ok: boolean; note: string }[]>([])

  async function save() {
    setBusy(true)
    setError('')
    setSteps([])
    try {
      const out = await api('/api/receptionist/number', 'POST', { businessId, number: value })
      onSaved(businessId, out.number)
      setValue(out.number ? showPhone(out.number) : '')
      setSteps(out.steps || [])
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input aria-label="Receptionist number" type="tel" inputMode="tel" placeholder="No number yet" value={value} onChange={e => setValue(e.target.value)} style={{ ...FIELD, flex: 1, minWidth: 0 }} />
        <button type="button" onClick={save} disabled={busy} style={{ ...BTN.secondary, height: 42, ...(busy ? BTN.disabled : {}) }}>{busy ? 'Saving...' : 'Save number'}</button>
      </div>
      <div style={{ fontSize: 12, color: TEXT3, marginTop: 8, lineHeight: 1.5 }}>Buy the number in Twilio first, then enter it here. Clear the box and save to take it away. Numbers save straight away.</div>
      {error && <div role="alert" style={{ fontSize: 13, color: '#B42318', marginTop: 8 }}>{error}</div>}
      {steps.length > 0 && (
        <div style={{ display: 'grid', gap: 4, marginTop: 10 }}>
          {steps.map(s => <Line key={s.label} ok={s.ok}>{s.label}: {s.note}</Line>)}
        </div>
      )}
    </div>
  )
}
