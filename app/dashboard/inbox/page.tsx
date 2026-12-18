'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { PageSkeleton } from '@/components/Skeleton'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { AppIcon } from '@/components/AppIcon'
import { hasOwnText, quotedReply } from '@/lib/email/quote'
import { BTN, ConfirmDialog, FIELD, FIELD_TEXTAREA, FONT, LABEL, LINE, RED, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'

// Inbox (test feature, one account only): the latest emails with your saved customers, newest first, from the Gmail or
// Outlook you connected in Settings. Open a conversation to read it and reply. Only mail to or from saved customers
// is ever kept. Messages are plain text.

const BG = '#FAFAFA'

type Msg = { id: string; customer_id: string; thread_id: string | null; direction: 'in' | 'out'; from_email: string; from_name: string; subject: string; snippet: string; body_text: string; sent_at: string; is_spam?: boolean }
type Cust = { id: string; first_name: string | null; last_name: string | null; email: string | null }

const SPAM_TAG: React.CSSProperties = { display: 'inline-block', marginRight: 8, padding: '1px 6px', borderRadius: 6, background: '#FEF2F2', color: '#DC2626', fontSize: 10, fontWeight: 800, letterSpacing: '0.06em' }
const when = (iso: string) => {
  const d = new Date(iso)
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  return sameDay ? d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
}
const whenFull = (iso: string) => new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function InboxPage() {
  const router = useRouter()
  const isMobile = useIsPhone()
  const [loading, setLoading] = useState(true)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [customers, setCustomers] = useState<Record<string, Cust>>({})
  const [accounts, setAccounts] = useState(0)
  const [checking, setChecking] = useState(false)
  const [connecting, setConnecting] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [composer, setComposer] = useState<{ customerId: string; replyTo: string; subject: string; body: string } | null>(null)
  const [fresh, setFresh] = useState<{ customerId: string; subject: string; body: string } | null>(null)
  const [removing, setRemoving] = useState<{ ids: string[]; label: string } | null>(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [pickList, setPickList] = useState<Cust[]>([])
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'all' | 'spam'>('all')

  const authed = useCallback(async (path: string, body: Record<string, unknown>) => {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify(body) })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as any }
  }, [])

  const load = useCallback(async () => {
    const { data } = await supabase.from('email_messages').select('id, customer_id, thread_id, direction, from_email, from_name, subject, snippet, body_text, sent_at, is_spam').order('sent_at', { ascending: false }).limit(500)
    const rows = (data || []) as Msg[]
    setMsgs(rows)
    const ids = Array.from(new Set(rows.map(r => r.customer_id)))
    if (ids.length) {
      const { data: cs } = await supabase.from('customers').select('id, first_name, last_name, email').in('id', ids)
      setCustomers(Object.fromEntries(((cs || []) as Cust[]).map(c => [c.id, c])))
    }
  }, [])

  const checkAll = useCallback(async () => {
    setChecking(true); setNote(null)
    const r = await authed('/api/email/sync-all', {})
    if (!r.ok) setNote({ ok: false, text: r.data.message || 'Could not check for new emails.' })
    else if (r.data.accounts === 0) setNote(null)
    else if (r.data.problems?.length) setNote({ ok: false, text: 'Some emails could not be checked. If this keeps happening, reconnect your mailbox in Settings.' })
    else setNote({ ok: true, text: `Checked ${r.data.checked} ${r.data.checked === 1 ? 'customer' : 'customers'}.` })
    await load()
    setChecking(false)
  }, [authed, load])

  useEffect(() => {
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/login'); return }
      if (String(session.user.email || '').trim().toLowerCase() !== 'ramizarib@hotmail.com') {
        // Everyone else gets the inbox while on their free trial
        const { data: u } = await supabase.from('users').select('business_id').eq('id', session.user.id).maybeSingle()
        const { data: b } = u ? await supabase.from('businesses').select('trial_ends_at').eq('id', u.business_id).maybeSingle() : { data: null }
        const ends = (b as { trial_ends_at?: string | null } | null)?.trial_ends_at
        if (!ends || new Date(ends).getTime() <= Date.now()) { router.replace('/dashboard'); return }
      }
      const { count } = await supabase.from('email_accounts').select('id', { count: 'exact', head: true }).eq('status', 'active')
      setAccounts(count || 0)
      await load()
      setLoading(false)
      const want = new URLSearchParams(window.location.search).get('new')
      if (want && (count || 0) > 0) openNew(want)
      if ((count || 0) > 0) checkAll()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Look for new mail by itself every 90 seconds while this page is open and on screen
  useEffect(() => {
    if (loading || accounts === 0) return
    const t = setInterval(() => { if (document.visibilityState === 'visible' && !checking) checkAll() }, 90000)
    return () => clearInterval(t)
  }, [loading, accounts, checking, checkAll])

  const nameOf = (id: string) => { const c = customers[id]; return c ? [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Customer' : 'Customer' }

  const allThreads = useMemo(() => {
    const map = new Map<string, Msg[]>()
    for (const m of msgs) map.set(`${m.customer_id}:${m.thread_id || m.id}`, [...(map.get(`${m.customer_id}:${m.thread_id || m.id}`) || []), m])
    const q = search.trim().toLowerCase()
    return Array.from(map.entries())
      .map(([key, list]) => ({ key, customerId: list[0].customer_id, list: list.sort((a, b) => (a.sent_at < b.sent_at ? -1 : 1)) }))
      .filter(t => !q || nameOf(t.customerId).toLowerCase().includes(q) || t.list.some(m => m.subject.toLowerCase().includes(q) || m.snippet.toLowerCase().includes(q)))
      .sort((a, b) => (a.list[a.list.length - 1].sent_at < b.list[b.list.length - 1].sent_at ? 1 : -1))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, customers, search])
  const spamThreads = useMemo(() => allThreads.filter(t => t.list.some(m => m.is_spam)), [allThreads])
  const threads = view === 'spam' ? spamThreads : allThreads

  async function removeEmails() {
    if (!removing) return
    setRemoveBusy(true)
    const r = await authed('/api/email/delete', { message_ids: removing.ids })
    setRemoveBusy(false)
    if (!r.ok) { setNote({ ok: false, text: r.data.message || 'The emails could not be deleted.' }); setRemoving(null); return }
    setRemoving(null); setOpen(null); setNote({ ok: true, text: 'Deleted from Jobyra. The copy in your mailbox is untouched.' })
    await load()
  }

  async function openNew(customerId = '') {
    setSendError(''); setComposer(null); setNote(null)
    setFresh({ customerId, subject: '', body: '' })
    if (!pickList.length) {
      const { data } = await supabase.from('customers').select('id, first_name, last_name, email').not('email', 'is', null).neq('email', '').order('first_name').limit(1000)
      setPickList((data || []) as Cust[])
    }
  }

  async function sendNew() {
    if (!fresh || !fresh.customerId) return
    setSending(true); setSendError('')
    const r = await authed('/api/email/send', { customer_id: fresh.customerId, subject: fresh.subject, body: fresh.body })
    setSending(false)
    if (!r.ok) { setSendError(r.data.message || 'The email could not be sent.'); return }
    setFresh(null); setNote({ ok: true, text: `Sent to ${r.data.to}.` })
    await load()
  }

  async function send() {
    if (!composer) return
    setSending(true); setSendError('')
    const r = await authed('/api/email/send', { customer_id: composer.customerId, subject: composer.subject, body: composer.body, reply_to: composer.replyTo })
    setSending(false)
    if (!r.ok) { setSendError(r.data.message || 'The email could not be sent.'); return }
    setComposer(null); setNote({ ok: true, text: `Sent to ${r.data.to}.` })
    await load()
  }

  async function connectMailbox(provider: 'google' | 'microsoft') {
    setConnecting(provider); setNote(null)
    const r = await authed('/api/email/connect', { provider })
    if (r.ok && r.data.url) { window.location.href = r.data.url; return }
    setConnecting('')
    setNote({ ok: false, text: r.data.message || 'Could not start the connection. Please try again.' })
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
        <PageSkeleton variant="report" label="Loading inbox" />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: BG }}>
        <div style={{ background: BG, borderBottom: `1px solid ${LINE}`, padding: isMobile ? '14px 14px 12px' : '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <h1 style={{ fontSize: isMobile ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Inbox <span style={{ fontSize: 11, fontWeight: 700, color: TEXT3, marginLeft: 6, letterSpacing: 0 }}>TEST</span></h1>
          <HeaderToolbar
            isMobile={isMobile}
            search={{ value: search, onChange: setSearch, placeholder: 'Search...' }}
            items={[
              { label: checking ? 'Checking...' : 'Check for new', icon: <AppIcon name="repeat" size={15} />, onClick: () => { if (!checking) checkAll() } },
              ...(accounts > 0 ? [{ label: 'New email', icon: <AppIcon name="mail" size={15} />, tone: 'primary' as const, onClick: () => openNew() }] : []),
            ]}
          />
        </div>

        <div className="page-content" style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 12 : '20px 24px', paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : 48 }}>
          <div style={{ maxWidth: 820, margin: '0 auto', display: 'grid', gap: 12 }}>
            <div role="tablist" aria-label="Inbox view" style={{ display: 'flex', gap: 8 }}>
              {([['all', 'All', allThreads.length], ['spam', 'Spam', spamThreads.length]] as const).map(([id, label, n]) => (
                <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
                  style={{ ...BTN.secondary, height: 36, fontSize: 13, borderColor: view === id ? TEXT : undefined, fontWeight: view === id ? 800 : 600 }}>
                  {label} <span style={{ color: TEXT3, fontWeight: 600, marginLeft: 4 }}>{n}</span>
                </button>
              ))}
            </div>

            {note && <div role="status" style={{ fontSize: 13, color: note.ok ? TEXT2 : RED, fontWeight: note.ok ? 700 : 500 }}>{note.text}</div>}

            {fresh && (
              <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: 16, display: 'grid', gap: 12 }}>
                <div style={{ fontSize: 16, fontWeight: 900, color: TEXT, letterSpacing: '-0.02em' }}>New email</div>
                <div>
                  <label style={LABEL} htmlFor="ne-to">To</label>
                  <select id="ne-to" style={{ ...FIELD, width: '100%' }} value={fresh.customerId} onChange={e => setFresh({ ...fresh, customerId: e.target.value })}>
                    <option value="">Choose a customer</option>
                    {pickList.map(c => <option key={c.id} value={c.id}>{[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email} ({c.email})</option>)}
                  </select>
                </div>
                <div>
                  <label style={LABEL} htmlFor="ne-subject">Subject</label>
                  <input id="ne-subject" style={FIELD} value={fresh.subject} maxLength={300} onChange={e => setFresh({ ...fresh, subject: e.target.value })} />
                </div>
                <div>
                  <label style={LABEL} htmlFor="ne-body">Message</label>
                  <textarea id="ne-body" style={{ ...FIELD_TEXTAREA, minHeight: 140 }} value={fresh.body} onChange={e => setFresh({ ...fresh, body: e.target.value })} />
                </div>
                {sendError && <div style={{ fontSize: 13, color: RED }}>{sendError}</div>}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" onClick={sendNew} disabled={sending || !fresh.customerId || !fresh.subject.trim() || !hasOwnText(fresh.body)} style={{ ...BTN.primary, ...((sending || !fresh.customerId || !fresh.subject.trim() || !hasOwnText(fresh.body)) ? BTN.disabled : {}) }}>{sending ? 'Sending...' : 'Send'}</button>
                  <button type="button" onClick={() => setFresh(null)} disabled={sending} style={BTN.secondary}>Cancel</button>
                </div>
              </div>
            )}

            {accounts === 0 && (
              <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 16, padding: isMobile ? '24px 18px' : '32px 28px', textAlign: 'center', display: 'grid', gap: 14, justifyItems: 'center' }}>
                <div style={{ fontSize: 19, fontWeight: 900, color: TEXT, letterSpacing: '-0.03em' }}>Connect your Google account or email</div>
                <div style={{ fontSize: 14, color: TEXT3, lineHeight: 1.6, maxWidth: 440 }}>Link Gmail or Outlook to see your customer emails here and reply without leaving Jobyra. Only mail to or from your saved customers is shown.</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
                  <button type="button" disabled={!!connecting} onClick={() => connectMailbox('google')} style={{ ...BTN.primary, minWidth: 190, height: 46 }}>{connecting === 'google' ? 'Opening Google...' : 'Connect Google / Gmail'}</button>
                  <button type="button" disabled={!!connecting} onClick={() => connectMailbox('microsoft')} style={{ ...BTN.secondary, minWidth: 190, height: 46 }}>{connecting === 'microsoft' ? 'Opening Microsoft...' : 'Connect Outlook'}</button>
                </div>
              </div>
            )}

            {accounts > 0 && threads.length === 0 && !checking && (
              <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: 18, fontSize: 14, color: TEXT3, lineHeight: 1.6 }}>
                {view === 'spam' ? 'Nothing from your customers is in Spam. If a reply is ever filed as junk, it will show here and in All, with a SPAM tag.' : 'No emails with your saved customers in the last 120 days. Only mail to or from an email address saved on a customer shows here.'}
              </div>
            )}

            {threads.map(t => {
              const last = t.list[t.list.length - 1]
              const isOpen = open === t.key
              const subject = t.list[0].subject || '(no subject)'
              return (
                <div key={t.key} style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden' }}>
                  <button type="button" onClick={() => setOpen(isOpen ? null : t.key)} aria-expanded={isOpen}
                    style={{ width: '100%', textAlign: 'left', padding: '14px 16px', background: WHITE, border: 'none', cursor: 'pointer', fontFamily: FONT, display: 'grid', gap: 3 }}>
                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ fontSize: 14, fontWeight: 900, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(t.customerId)}</span>
                      <span style={{ fontSize: 12, color: TEXT3, whiteSpace: 'nowrap' }}>{when(last.sent_at)}</span>
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: TEXT2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.list.some(m => m.is_spam) && <span style={SPAM_TAG}>SPAM</span>}{subject}</span>
                    <span style={{ fontSize: 12, color: TEXT3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {last.direction === 'out' ? 'You: ' : ''}{last.snippet}{t.list.length > 1 ? ` · ${t.list.length} messages` : ''}
                    </span>
                  </button>

                  {isOpen && (
                    <div style={{ borderTop: `1px solid ${LINE}` }}>
                      {t.list.map(m => (
                        <div key={m.id} style={{ padding: '12px 16px', borderTop: `1px solid ${LINE}`, background: m.direction === 'out' ? '#F8FAFC' : WHITE }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, color: TEXT3 }}>
                            <b style={{ color: TEXT }}>{m.direction === 'out' ? 'You' : m.from_name || m.from_email}</b>
                            <span>{whenFull(m.sent_at)}</span>
                          </div>
                          <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.6, color: TEXT2, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.body_text || m.snippet}</div>
                        </div>
                      ))}

                      {composer && composer.customerId === t.customerId && composer.replyTo === last.id ? (
                        <div style={{ padding: 14, borderTop: `1px solid ${LINE}`, display: 'grid', gap: 10 }}>
                          <div style={{ fontSize: 12, color: TEXT3 }}>To: <b style={{ color: TEXT }}>{customers[t.customerId]?.email}</b></div>
                          <div>
                            <label style={LABEL} htmlFor="ib-subject">Subject</label>
                            <input id="ib-subject" style={FIELD} value={composer.subject} maxLength={300} onChange={e => setComposer({ ...composer, subject: e.target.value })} />
                          </div>
                          <div>
                            <label style={LABEL} htmlFor="ib-body">Message</label>
                            <textarea id="ib-body" style={{ ...FIELD_TEXTAREA, minHeight: 120 }} onFocus={e => { if (e.currentTarget.selectionStart === composer.body.length) e.currentTarget.setSelectionRange(0, 0) }} value={composer.body} maxLength={20000} onChange={e => setComposer({ ...composer, body: e.target.value })} />
                          </div>
                          {sendError && <div style={{ fontSize: 13, color: RED }}>{sendError}</div>}
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button type="button" onClick={send} disabled={sending || !hasOwnText(composer.body)} style={{ ...BTN.primary, ...((sending || !hasOwnText(composer.body)) ? BTN.disabled : {}) }}>{sending ? 'Sending...' : 'Send'}</button>
                            <button type="button" onClick={() => setComposer(null)} disabled={sending} style={BTN.secondary}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ padding: '10px 16px', borderTop: `1px solid ${LINE}`, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button type="button" onClick={() => { setSendError(''); setComposer({ customerId: t.customerId, replyTo: last.id, subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`, body: quotedReply(last) }) }} style={{ ...BTN.secondary, height: 34, fontSize: 13 }}>Reply</button>
                          <button type="button" onClick={() => router.push(`/dashboard/customers/${t.customerId}`)} style={{ ...BTN.secondary, height: 34, fontSize: 13 }}>Open customer</button>
                          <button type="button" onClick={() => setRemoving({ ids: t.list.map(m => m.id), label: subject })} style={{ ...BTN.secondary, height: 34, fontSize: 13, color: RED }}>Delete</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {removing && (
        <ConfirmDialog title="Delete this conversation?" message={`"${removing.label}" (${removing.ids.length} ${removing.ids.length === 1 ? 'email' : 'emails'}) will be removed from Jobyra. The copy in your Gmail or Outlook is not deleted.`}
          confirmLabel="Delete" busyLabel="Deleting..." busy={removeBusy} onConfirm={removeEmails} onCancel={() => setRemoving(null)} />
      )}
    </div>
  )
}
