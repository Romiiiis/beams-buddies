'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BTN, BTN_SM, ConfirmDialog, LABEL, LINE, RED, TEXT2, TEXT3 } from '@/components/forms'

// For one person, in Team: invite them to their own login, or take it away.

type Login = { user_id: string | null; email: string; invite_expires: string | null }

export function StaffLogin({ staffId, name, email, bare, left }: { staffId: string; name: string; email: string; bare?: boolean; left?: boolean }) {
  const [login, setLogin] = useState<Login | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const first = name.split(' ')[0] || 'them'

  const load = useCallback(async () => {
    const { data } = await supabase.from('staff_logins').select('user_id, email, invite_expires').eq('staff_id', staffId).maybeSingle()
    setLogin((data as Login) || null)
  }, [staffId])
  useEffect(() => { load() }, [load])

  async function call(method: 'POST' | 'DELETE') {
    setBusy(true); setError(''); setMsg('')
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/staff/invite', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ staffId }) }).catch(() => null)
    const out = await res?.json().catch(() => null)
    setBusy(false); setRemoving(false)
    if (!res?.ok) return setError(out?.message || 'That did not work. Please try again.')
    setMsg(method === 'POST' ? `Invite emailed to ${out.email}.` : 'Access removed.')
    load()
  }

  if (login === undefined) return null
  const active = !!login?.user_id

  return (
    <div style={bare ? { borderTop: `1px solid ${LINE}`, paddingTop: 12 } : { border: `1px solid ${LINE}`, borderRadius: 12, padding: 14 }}>
      <div style={{ ...LABEL, marginBottom: 8 }}>Jobuls login</div>
      <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.5, marginBottom: 10 }}>
        {active ? `${first} signs in with ${login!.email} and sees only the jobs they are on.`
          : login ? `Invited at ${login.email}. Waiting for them to choose a password.`
          : left ? 'They have left, so they cannot be invited.'
          : email ? `${first} gets their own login to see their jobs, add photos and leave notes. Save any email change first.`
          : 'Add their email address and save, then you can invite them.'}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {!active && !left && <button type="button" disabled={busy || !email} onClick={() => call('POST')} style={{ ...BTN.secondary, ...BTN_SM, ...(busy || !email ? BTN.disabled : {}) }}>{busy ? 'Working...' : login ? 'Send again' : 'Invite to Jobuls'}</button>}
        {login && <button type="button" disabled={busy} onClick={() => setRemoving(true)} style={{ ...BTN.secondary, ...BTN_SM, color: TEXT3 }}>{active ? 'Remove access' : 'Cancel invite'}</button>}
      </div>
      {msg && <div role="status" style={{ fontSize: 13, color: TEXT2, marginTop: 8 }}>{msg}</div>}
      {error && <div role="alert" style={{ fontSize: 13, color: RED, marginTop: 8, fontWeight: 700 }}>{error}</div>}
      {removing && <ConfirmDialog title={active ? 'Remove access?' : 'Cancel the invite?'} message={active ? `${first} will no longer be able to sign in. Their past jobs, photos and notes stay.` : 'The link in their email will stop working.'} confirmLabel={active ? 'Remove access' : 'Cancel invite'} busyLabel="Working..." busy={busy} onConfirm={() => call('DELETE')} onCancel={() => setRemoving(false)} />}
    </div>
  )
}
