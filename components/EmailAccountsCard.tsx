'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { trialState } from '@/lib/trial'
import { BTN, ConfirmDialog, FONT, LINE, RED, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'

// Settings card: connect Gmail or Outlook so customer emails can be read and sent from the CRM.
// The sign-in itself happens on Google's or Microsoft's own page; Jobyra never sees the password.

type Account = { id: string; provider: 'google' | 'microsoft'; email: string; status: string; last_synced_at: string | null }
const NAME = { google: 'Gmail', microsoft: 'Outlook' } as const

export function EmailAccountsCard({ isMobile }: { isMobile: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [removing, setRemoving] = useState<Account | null>(null)
  const [tester, setTester] = useState(false)
  const { trialEndsAt } = useBusinessData()
  const onTrial = trialState(trialEndsAt).onTrial

  const load = useCallback(async () => {
    const { data } = await supabase.from('email_accounts').select('id, provider, email, status, last_synced_at').order('created_at')
    setAccounts((data || []) as Account[])
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setTester(String(data.session?.user?.email || '').trim().toLowerCase() === 'ramizarib@hotmail.com'))
    load()
    const r = new URLSearchParams(window.location.search).get('email')
    if (r === 'connected') setNote({ ok: true, text: 'Mailbox connected.' })
    else if (r === 'cancelled') setNote({ ok: false, text: 'Connection cancelled. Nothing was changed.' })
    else if (r === 'failed') setNote({ ok: false, text: 'Could not connect that mailbox. Please try again.' })
  }, [load])

  async function authed(path: string, body: Record<string, unknown>) {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify(body) })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as any }
  }

  async function connect(provider: 'google' | 'microsoft') {
    setBusy(provider); setNote(null)
    const r = await authed('/api/email/connect', { provider })
    if (r.ok && r.data.url) { window.location.href = r.data.url; return }
    setBusy('')
    setNote({ ok: false, text: r.data.message || 'Could not start the connection.' })
  }

  async function disconnect(a: Account) {
    setBusy(a.id); setNote(null)
    const r = await authed('/api/email/disconnect', { account_id: a.id })
    setBusy('')
    if (r.ok) { setNote({ ok: true, text: 'Disconnected.' }); load() } else setNote({ ok: false, text: r.data.message || 'Could not disconnect.' })
  }

  if (!tester && !onTrial) return null
  const pad = isMobile ? '16px' : '16px 20px'
  return (
    <div id="email-section" style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, overflow: 'hidden', fontFamily: FONT }}>
      <div style={{ padding: isMobile ? '16px' : '18px 20px', borderBottom: `1px solid ${LINE}` }}>
        <div style={{ fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em' }}>Email</div>
        <div style={{ marginTop: 4, fontSize: 13, color: TEXT3, lineHeight: 1.5 }}>{onTrial ? 'Included in your free trial.' : 'Test feature.'} Connect your Gmail or Outlook to read and send customer emails from their page in Jobyra. Only emails to or from your saved customers are kept.</div>
      </div>
      <div style={{ padding: pad, display: 'grid', gap: 12 }}>
        {loading ? <div style={{ fontSize: 13, color: TEXT3 }}>Loading...</div> : accounts.length === 0 ? (
          <div style={{ fontSize: 13, color: TEXT3 }}>No mailbox connected yet.</div>
        ) : accounts.map(a => (
          <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 14px', border: `1px solid ${LINE}`, borderRadius: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>{NAME[a.provider]} · {a.email}</div>
              <div style={{ marginTop: 2, fontSize: 12, color: a.status === 'active' ? TEXT3 : RED }}>
                {a.status === 'active' ? (a.last_synced_at ? `Last checked ${new Date(a.last_synced_at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Connected') : 'Needs to be reconnected'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {a.status !== 'active' && <button type="button" disabled={!!busy} onClick={() => connect(a.provider)} style={{ ...BTN.primary, height: 36, fontSize: 13 }}>Reconnect</button>}
              <button type="button" disabled={!!busy} onClick={() => setRemoving(a)} style={{ ...BTN.secondary, height: 36, fontSize: 13 }}>{busy === a.id ? 'Working...' : 'Disconnect'}</button>
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" disabled={!!busy} onClick={() => connect('google')} style={BTN.secondary}>{busy === 'google' ? 'Opening Google...' : 'Connect Gmail'}</button>
          <button type="button" disabled={!!busy} onClick={() => connect('microsoft')} style={BTN.secondary}>{busy === 'microsoft' ? 'Opening Microsoft...' : 'Connect Outlook'}</button>
        </div>
        {removing && (
          <ConfirmDialog title={`Disconnect ${removing.email}?`} confirmLabel="Disconnect" busyLabel="Disconnecting..." busy={busy === removing.id}
            message="Emails saved from this mailbox will be removed from Jobyra. Your mailbox itself is not touched."
            onCancel={() => setRemoving(null)} onConfirm={async () => { await disconnect(removing); setRemoving(null) }} />
        )}
        {note && <div role="status" style={{ fontSize: 13, color: note.ok ? TEXT2 : RED, fontWeight: note.ok ? 700 : 500 }}>{note.text}</div>}
      </div>
    </div>
  )
}
