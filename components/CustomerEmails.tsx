'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { trialState } from '@/lib/trial'
import { hasOwnText, quotedReply } from '@/lib/email/quote'
import { EmailThreadModal, splitQuoted } from '@/components/EmailThreadModal'
import { BTN, ConfirmDialog, FIELD, FIELD_TEXTAREA, FONT, LABEL, LINE, RED, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'

// The "Emails" card on a customer's page: the conversation with this customer from the business's connected
// Gmail or Outlook, newest first, with a reply box. Messages are plain text. Everything is read through the
// server, which only ever looks at mail to or from this one customer's saved address.

type Msg = { id: string; thread_id: string | null; direction: 'in' | 'out'; from_email: string; from_name: string; subject: string; snippet: string; body_text: string; sent_at: string; is_spam?: boolean; read_at?: string | null }
type Customer = { id: string; first_name?: string | null; last_name?: string | null; email?: string | null }

const SPAM_TAG: React.CSSProperties = { display: 'inline-block', marginRight: 8, padding: '1px 6px', borderRadius: 6, background: '#FEF2F2', color: '#DC2626', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em' }
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

const SAMPLE = (name: string): Msg[] => {
  const d = (days: number, h: number) => new Date(Date.now() - days * 86400000 + h * 3600000).toISOString()
  return [
    { id: 's1', thread_id: 'sample-1', direction: 'in', from_email: 'customer@example.com', from_name: name, subject: 'Quote for a split system', snippet: 'Hi, could you quote me for a split system in the lounge room?', body_text: `Hi,\n\nCould you quote me for a split system in the lounge room? It's about 30 square metres.\n\nThanks,\n${name}`, sent_at: d(3, 0) },
    { id: 's2', thread_id: 'sample-1', direction: 'out', from_email: 'you@yourbusiness.com', from_name: 'You', subject: 'Re: Quote for a split system', snippet: 'Thanks for getting in touch, we can pop out Thursday to measure up.', body_text: `Hi ${name},\n\nThanks for getting in touch. We can pop out on Thursday to measure up and give you a written quote.\n\nWould morning or afternoon suit?`, sent_at: d(3, 2) },
    { id: 's3', thread_id: 'sample-1', direction: 'in', from_email: 'customer@example.com', from_name: name, subject: 'Re: Quote for a split system', snippet: 'Morning is perfect, thank you!', body_text: 'Morning is perfect, thank you!', sent_at: d(2, 1) },
    { id: 's4', thread_id: 'sample-2', direction: 'in', from_email: 'customer@example.com', from_name: name, subject: 'Service reminder', snippet: 'Can I book my yearly service for next month?', body_text: 'Can I book my yearly service for next month?', sent_at: d(12, 0) },
  ]
}

export function CustomerEmails({ customer, isMobile }: { customer: Customer; isMobile: boolean }) {
  const [accounts, setAccounts] = useState<number | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [syncing, setSyncing] = useState(false)
  const [problem, setProblem] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [composer, setComposer] = useState<{ replyTo: string | null; subject: string; body: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [sentNote, setSentNote] = useState('')
  const [tester, setTester] = useState(false)
  const { trialEndsAt } = useBusinessData()
  const onTrial = trialState(trialEndsAt).onTrial
  const [removing, setRemoving] = useState<{ ids: string[]; label: string } | null>(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [demo, setDemo] = useState(false)

  const email = String(customer.email || '').trim()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setTester(String(data.session?.user?.email || '').trim().toLowerCase() === 'ramizarib@hotmail.com'))
  }, [])

  const loadMessages = useCallback(async () => {
    const { data } = await supabase.from('email_messages').select('id, thread_id, direction, from_email, from_name, subject, snippet, body_text, sent_at, is_spam, read_at').eq('customer_id', customer.id).order('sent_at', { ascending: false }).limit(200)
    setMsgs((data || []) as Msg[])
  }, [customer.id])

  const authed = useCallback(async (path: string, body: Record<string, unknown>) => {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify(body) })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as any }
  }, [])

  async function removeEmails() {
    if (!removing) return
    setRemoveBusy(true)
    const r = await authed('/api/email/delete', { message_ids: removing.ids })
    setRemoveBusy(false)
    if (!r.ok) setProblem(r.data.message || 'The emails could not be deleted.')
    setRemoving(null); setOpen(null)
    await loadMessages()
  }

  const refresh = useCallback(async () => {
    setSyncing(true); setProblem('')
    const r = await authed('/api/email/sync', { customer_id: customer.id })
    if (r.ok === false && r.data?.problems?.length) setProblem('Some emails could not be checked. If this keeps happening, reconnect your mailbox in Settings.')
    else if (!r.ok && r.data?.message) setProblem(r.data.message)
    await loadMessages()
    setSyncing(false)
  }, [authed, customer.id, loadMessages])

  useEffect(() => {
    let off = false
    ;(async () => {
      const { count } = await supabase.from('email_accounts').select('id', { count: 'exact', head: true }).eq('status', 'active')
      if (off) return
      setAccounts(count || 0)
      await loadMessages()
      if ((count || 0) > 0 && email) refresh()
    })()
    return () => { off = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer.id])

  const shown = useMemo(() => (demo ? SAMPLE(customer.first_name || 'Customer') : msgs), [demo, msgs, customer.first_name])

  const threads = useMemo(() => {
    const map = new Map<string, Msg[]>()
    for (const m of shown) {
      const k = m.thread_id || m.id
      map.set(k, [...(map.get(k) || []), m])
    }
    return Array.from(map.entries()).map(([id, list]) => ({ id, list: list.sort((a, b) => (a.sent_at < b.sent_at ? -1 : 1)) })).sort((a, b) => (a.list[a.list.length - 1].sent_at < b.list[b.list.length - 1].sent_at ? 1 : -1))
  }, [shown])

  async function send() {
    if (!composer) return
    if (demo) { setComposer(null); setSentNote('Preview only. Nothing was sent.'); return }
    setSending(true); setSendError(''); setSentNote('')
    const r = await authed('/api/email/send', { customer_id: customer.id, subject: composer.subject, body: composer.body, reply_to: composer.replyTo })
    setSending(false)
    if (!r.ok) { setSendError(r.data.message || 'The email could not be sent.'); return }
    setComposer(null); setSentNote(`Sent to ${r.data.to || email}.`); setTimeout(loadMessages, 3500)
    await loadMessages()
  }

  if (!tester && !onTrial) return null

  const head: React.CSSProperties = { padding: '13px 18px', borderBottom: `1px solid ${LINE}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }

  return (
    <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, overflow: 'hidden', fontFamily: FONT }}>
      <div style={head}>
        <span style={{ fontSize: 13, fontWeight: 800, color: TEXT }}>Emails <span style={{ fontSize: 11, fontWeight: 700, color: TEXT3, marginLeft: 6 }}>TEST</span></span>
        {(demo || (accounts !== null && accounts > 0 && email)) && (
          <span style={{ display: 'flex', gap: 8 }}>
            {!demo && <button type="button" onClick={refresh} disabled={syncing} style={{ ...BTN.secondary, height: 32, padding: '0 12px', fontSize: 12 }}>{syncing ? 'Checking...' : 'Check for new'}</button>}
            <button type="button" onClick={() => { setSendError(''); setSentNote(''); setComposer({ replyTo: null, subject: '', body: '' }) }} style={{ ...BTN.primary, height: 32, padding: '0 12px', fontSize: 12 }}>New email</button>
          </span>
        )}
      </div>

      <div style={{ padding: isMobile ? 14 : '14px 18px', display: 'grid', gap: 12 }}>
        {demo && (
          <div style={{ fontSize: 13, color: TEXT2, lineHeight: 1.6, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span><b>Sample emails</b> to show how this will look. They are not real.</span>
            <button type="button" onClick={() => { setDemo(false); setComposer(null) }} style={{ border: 'none', background: 'none', padding: 0, color: TEXT, fontWeight: 800, cursor: 'pointer', fontFamily: FONT, fontSize: 13, textDecoration: 'underline' }}>Hide sample</button>
          </div>
        )}
        {!demo && accounts === 0 && (
          <button type="button" onClick={() => { setDemo(true); setOpen('sample-1') }} style={{ ...BTN.secondary, height: 34, fontSize: 13, justifySelf: 'start' }}>Show sample emails</button>
        )}
        {!demo && accounts === 0 && (
          <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.6 }}>
            Connect your Gmail or Outlook to see and send emails with {customer.first_name || 'this customer'} here.{' '}
            <a href="/dashboard/settings#email-section" style={{ color: TEXT, fontWeight: 800 }}>Connect in Settings</a>
          </div>
        )}
        {!demo && accounts !== null && accounts > 0 && !email && <div style={{ fontSize: 13, color: TEXT3 }}>Add an email address for this customer to see their emails.</div>}
        {problem && <div style={{ fontSize: 13, color: RED }}>{problem}</div>}
        {sentNote && <div role="status" style={{ fontSize: 13, color: TEXT2, fontWeight: 700 }}>{sentNote}</div>}

        {composer && (
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 12, color: TEXT3 }}>To: <b style={{ color: TEXT }}>{email}</b></div>
            <div>
              <label style={LABEL} htmlFor="em-subject">Subject</label>
              <input id="em-subject" style={FIELD} value={composer.subject} maxLength={300} onChange={e => setComposer({ ...composer, subject: e.target.value })} />
            </div>
            <div>
              <label style={LABEL} htmlFor="em-body">Message</label>
              <textarea id="em-body" style={{ ...FIELD_TEXTAREA, minHeight: 130 }} onFocus={e => { if (composer.replyTo && e.currentTarget.selectionStart === composer.body.length) e.currentTarget.setSelectionRange(0, 0) }} value={composer.body} maxLength={20000} onChange={e => setComposer({ ...composer, body: e.target.value })} />
            </div>
            {sendError && <div style={{ fontSize: 13, color: RED }}>{sendError}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={send} disabled={sending || !composer.subject.trim() || !hasOwnText(composer.body)} style={{ ...BTN.primary, ...((sending || !composer.subject.trim() || !hasOwnText(composer.body)) ? BTN.disabled : {}) }}>{sending ? 'Sending...' : 'Send'}</button>
              <button type="button" onClick={() => setComposer(null)} disabled={sending} style={BTN.secondary}>Cancel</button>
            </div>
          </div>
        )}

        {!demo && accounts !== null && accounts > 0 && email && !syncing && threads.length === 0 && !problem && (
          <div style={{ fontSize: 13, color: TEXT3 }}>No emails with this customer in the last 120 days.</div>
        )}

        {threads.map(t => {
          const last = t.list[t.list.length - 1]
          const subject = (t.list[0].subject || '(no subject)')
          return (
            <div key={t.id} style={{ border: `1px solid ${LINE}`, borderRadius: 12, overflow: 'hidden' }}>
              <button type="button" onClick={() => { setOpen(t.id); const ids = t.list.filter(m => m.direction === 'in' && !m.read_at).map(m => m.id); if (ids.length) { setMsgs(prev => prev.map(m => (ids.includes(m.id) ? { ...m, read_at: new Date().toISOString() } : m))); authed('/api/email/read', { message_ids: ids, read: true }) } }} aria-haspopup="dialog"
                style={{ width: '100%', textAlign: 'left', padding: '12px 14px', background: WHITE, border: 'none', cursor: 'pointer', fontFamily: FONT, display: 'grid', gap: 3 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 14, fontWeight: t.list.some(m => m.direction === 'in' && !m.read_at) ? 900 : 700, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.list.some(m => m.direction === 'in' && !m.read_at) && <span aria-label="Unread" title="Unread" style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: '#2AA198', marginRight: 8 }} />}{t.list.some(m => m.is_spam) && <span style={SPAM_TAG}>SPAM</span>}{subject}</span>
                  <span style={{ fontSize: 12, color: TEXT3, whiteSpace: 'nowrap' }}>{when(last.sent_at)}</span>
                </span>
                <span style={{ fontSize: 12, color: TEXT3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {last.direction === 'in' ? `${customer.first_name || 'Customer'}: ` : 'You: '}{(splitQuoted(last.body_text || last.snippet).fresh || last.snippet).replace(/\s+/g, ' ').slice(0, 140)}{t.list.length > 1 ? ` · ${t.list.length} messages` : ''}
                </span>
              </button>
            </div>
          )
        })}
      </div>
      {open && !demo && (() => {
        const t = threads.find(x => x.id === open)
        if (!t) return null
        return (
          <EmailThreadModal customerId={customer.id} customerName={[customer.first_name, customer.last_name].filter(Boolean).join(' ') || 'Customer'} customerEmail={email} messages={t.list} authed={authed}
            onClose={() => setOpen(null)} onSent={to => { setSentNote(`Sent to ${to}.`); loadMessages(); setTimeout(loadMessages, 3500) }}
            onMarkUnread={() => { const ids = t.list.filter(m => m.direction === 'in').map(m => m.id); setMsgs(prev => prev.map(m => (ids.includes(m.id) ? { ...m, read_at: null } : m))); authed('/api/email/read', { message_ids: ids, read: false }); setOpen(null) }}
            onDelete={() => setRemoving({ ids: t.list.map(m => m.id), label: t.list[0].subject || '(no subject)' })} />
        )
      })()}
      {removing && (
        <ConfirmDialog title="Delete this conversation?" message={`"${removing.label}" (${removing.ids.length} ${removing.ids.length === 1 ? 'email' : 'emails'}) will be removed from Jobuls. The copy in your Gmail or Outlook is not deleted.`}
          confirmLabel="Delete" busyLabel="Deleting..." busy={removeBusy} onConfirm={removeEmails} onCancel={() => setRemoving(null)} />
      )}
    </div>
  )
}
