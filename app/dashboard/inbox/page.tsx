'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { getUserRow } from '@/lib/session'
import { useBusinessData } from '@/lib/business-context'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { PageSkeleton } from '@/components/Skeleton'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { AppIcon } from '@/components/AppIcon'
import { hasOwnText } from '@/lib/email/quote'
import { EmailThreadModal, splitQuoted } from '@/components/EmailThreadModal'
import { IconEnvelope, IconEnvelopeOpen } from '@/components/MailIcons'
import { BTN, ConfirmDialog, FIELD, FIELD_TEXTAREA, FONT, LABEL, LINE, RED, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'

// Inbox (test feature, one account only): the latest emails with your saved customers, newest first, from the Gmail or
// Outlook you connected in Settings. Open a conversation to read it and reply. Only mail to or from saved customers
// is ever kept. Messages are plain text.

const BG = '#FAFAFA'

type Msg = { id: string; customer_id: string; thread_id: string | null; direction: 'in' | 'out'; from_email: string; from_name: string; subject: string; snippet: string; body_text: string; sent_at: string; is_spam?: boolean; read_at: string | null }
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
  // Connecting a mailbox is the owner's job
  const { access } = useBusinessData()
  const isMobile = useIsPhone()
  const [loading, setLoading] = useState(true)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [customers, setCustomers] = useState<Record<string, Cust>>({})
  const [accounts, setAccounts] = useState(0)
  const [checking, setChecking] = useState(false)
  const [connecting, setConnecting] = useState('')
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ customerId: string; subject: string; body: string } | null>(null)
  const [sel, setSel] = useState<string[]>([])
  const [removing, setRemoving] = useState<{ ids: string[]; label: string } | null>(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [pickList, setPickList] = useState<Cust[]>([])
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'all' | 'unread' | 'spam'>('all')

  const authed = useCallback(async (path: string, body: Record<string, unknown>) => {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: JSON.stringify(body) })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as any }
  }, [])

  const load = useCallback(async () => {
    const { data } = await supabase.from('email_messages').select('id, customer_id, thread_id, direction, from_email, from_name, subject, snippet, body_text, sent_at, is_spam, read_at').order('sent_at', { ascending: false }).limit(500)
    const rows = (data || []) as Msg[]
    setMsgs(rows)
    const ids = Array.from(new Set(rows.map(r => r.customer_id)))
    if (ids.length) {
      const { data: cs } = await supabase.from('customers').select('id, first_name, last_name, email').in('id', ids)
      setCustomers(Object.fromEntries(((cs || []) as Cust[]).map(c => [c.id, c])))
    }
  }, [])

  // Automatic refresh: no spinner, no messages. Light pass most of the time, a full one now and then.
  const quietBusy = React.useRef(false)
  const quietCheck = useCallback(async (quick: boolean) => {
    if (quietBusy.current) return
    quietBusy.current = true
    try {
      const r = await authed('/api/email/sync-all', { quick })
      if (r.ok || r.data?.checked) await load()
    } finally { quietBusy.current = false }
  }, [authed, load])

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
        const { data: u } = await getUserRow(session.user.id)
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

  // Look for new mail by itself every 20 seconds while this page is open and on screen
  useEffect(() => {
    if (loading || accounts === 0) return
    let tick = 0
    const t = setInterval(() => { if (document.visibilityState === 'visible' && !checking) { tick += 1; quietCheck(tick % 4 !== 0) } }, 20000)
    // Coming back to the tab or reconnecting: look straight away
    const back = () => { if (document.visibilityState === 'visible' && !checking) quietCheck(true) }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    window.addEventListener('online', back)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); window.removeEventListener('online', back) }
  }, [loading, accounts, checking, quietCheck])

  // Opened from the bell: ?thread=<customer>:<conversation> jumps straight to that conversation
  const autoOpened = React.useRef(false)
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
  const isUnread = (list: Msg[]) => list.some(m => m.direction === 'in' && !m.read_at)
  const unreadThreads = useMemo(() => allThreads.filter(t => isUnread(t.list)), [allThreads])
  const threads = view === 'spam' ? spamThreads : view === 'unread' ? unreadThreads : allThreads
  useEffect(() => {
    if (loading || autoOpened.current) return
    const want = new URLSearchParams(window.location.search).get('thread')
    if (!want) { autoOpened.current = true; return }
    const t = [...allThreads, ...spamThreads].find(x => x.key === want)
    if (t) { autoOpened.current = true; openThread(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, allThreads, spamThreads])

  // Marks emails read or unread, like Gmail or Outlook. The screen updates at once; the server saves it behind.
  async function setRead(ids: string[], read: boolean) {
    if (!ids.length) return
    const at = read ? new Date().toISOString() : null
    setMsgs(prev => prev.map(m => (ids.includes(m.id) ? { ...m, read_at: at } : m)))
    const r = await authed('/api/email/read', { message_ids: ids, read })
    if (!r.ok) await load()
  }
  const inboundIds = (list: Msg[]) => list.filter(m => m.direction === 'in').map(m => m.id)
  // Keep the selection to conversations that are still on screen
  useEffect(() => { setSel(prev => { const keys = new Set(threads.map(t => t.key)); const next = prev.filter(k => keys.has(k)); return next.length === prev.length ? prev : next }) }, [threads])
  const selectedThreads = threads.filter(t => sel.includes(t.key))
  const allSelected = threads.length > 0 && selectedThreads.length === threads.length
  const toggleSel = (key: string) => setSel(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]))
  const idsOf = (ts: { list: Msg[] }[]) => ts.flatMap(t => t.list.map(m => m.id))

  function openThread(t: { key: string; list: Msg[] }) {
    setOpen(t.key)
    const unread = t.list.filter(m => m.direction === 'in' && !m.read_at).map(m => m.id)
    if (unread.length) setRead(unread, true)
  }

  async function removeEmails() {
    if (!removing) return
    setRemoveBusy(true)
    const r = await authed('/api/email/delete', { message_ids: removing.ids })
    setRemoveBusy(false)
    if (!r.ok) { setNote({ ok: false, text: r.data.message || 'The emails could not be deleted.' }); setRemoving(null); return }
    setRemoving(null); setOpen(null); setSel([]); setNote({ ok: true, text: 'Deleted from Jobuls. The copy in your mailbox is untouched.' })
    await load()
  }

  async function openNew(customerId = '') {
    setSendError(''); setNote(null)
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
    await load(); setTimeout(load, 3500)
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
              { label: 'Check for new', iconOnly: true, disabled: checking, icon: <AppIcon name="repeat" size={15} />, onClick: () => { if (!checking) checkAll() } },
              ...(accounts > 0 ? [{ label: 'New email', icon: <AppIcon name="mail" size={15} />, tone: 'primary' as const, onClick: () => openNew() }] : []),
            ]}
          />
        </div>

        <div className="page-content" style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 12 : '20px 24px', paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : 48 }}>
          <div style={{ maxWidth: 960, margin: '0 auto', display: 'grid', gap: 12 }}>
            <div role="tablist" aria-label="Inbox view" style={{ display: 'flex', gap: 22, borderBottom: `1px solid ${LINE}` }}>
              {([['all', 'All', allThreads.length], ['unread', 'Unread', unreadThreads.length], ['spam', 'Spam', spamThreads.length]] as const).map(([id, label, n]) => (
                <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => { setView(id); setSel([]) }}
                  style={{ background: 'none', border: 'none', borderBottom: `2px solid ${view === id ? '#2AA198' : 'transparent'}`, marginBottom: -1, padding: '8px 2px 10px', fontSize: 14, fontWeight: view === id ? 800 : 600, color: view === id ? TEXT : TEXT3, cursor: 'pointer', fontFamily: FONT }}>
                  {label}{n > 0 && <span style={{ color: view === id ? '#1F857C' : TEXT3, fontWeight: 700, marginLeft: 6 }}>{n}</span>}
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
                <div style={{ fontSize: 14, color: TEXT3, lineHeight: 1.6, maxWidth: 440 }}>{access ? 'No mailbox is connected yet. The business owner can connect one.' : 'Link Gmail or Outlook to see your customer emails here and reply without leaving Jobuls. Only mail to or from your saved customers is shown.'}</div>
                <div style={{ display: access ? 'none' : 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
                  <button type="button" disabled={!!connecting} onClick={() => connectMailbox('google')} style={{ ...BTN.primary, minWidth: 190, height: 46 }}>{connecting === 'google' ? 'Opening Google...' : 'Connect Google / Gmail'}</button>
                  <button type="button" disabled={!!connecting} onClick={() => connectMailbox('microsoft')} style={{ ...BTN.secondary, minWidth: 190, height: 46 }}>{connecting === 'microsoft' ? 'Opening Microsoft...' : 'Connect Outlook'}</button>
                </div>
              </div>
            )}

            {accounts > 0 && threads.length === 0 && !checking && (
              <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: 18, fontSize: 14, color: TEXT3, lineHeight: 1.6 }}>
                {view === 'unread' ? 'Nothing unread. You are all caught up.' : view === 'spam' ? 'Nothing from your customers is in Spam. If a reply is ever filed as junk, it will show here and in All, with a SPAM tag.' : 'No emails with your saved customers in the last 120 days. Only mail to or from an email address saved on a customer shows here.'}
              </div>
            )}

            {threads.length > 0 && (
              <div className="ib-list" style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, overflow: 'hidden' }}>
                <style>{`
                  .ib-row { position: relative; transition: background .12s; }
                  .ib-row:hover { background: #F1F5F9 !important; }
                  .ib-acts { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); display: none; gap: 2px; background: inherit; }
                  .ib-row:hover .ib-acts, .ib-row:focus-within .ib-acts { display: flex; }
                  .ib-row:hover .ib-time, .ib-row:focus-within .ib-time { visibility: hidden; }
                  @media (hover: none) { .ib-acts { display: none !important; } .ib-row:hover .ib-time { visibility: visible; } }
                  .ib-ic { width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border: none; background: transparent; border-radius: 8px; color: #475569; cursor: pointer; }
                  .ib-ic:hover { background: #E2E8F0; color: #0B1220; }
                  .ib-ic.ib-danger:hover { background: #FEE2E2; color: #B91C1C; }
                  .ib-check { width: 17px; height: 17px; accent-color: #2AA198; cursor: pointer; margin: 0; }
                `}</style>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', minHeight: 46, borderBottom: `1px solid ${LINE}`, background: selectedThreads.length ? '#F0F6F5' : WHITE }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', padding: 8, cursor: 'pointer' }} title={allSelected ? 'Clear selection' : 'Select all'}>
                    <input className="ib-check" type="checkbox" checked={allSelected} aria-label="Select all conversations" onChange={() => setSel(allSelected ? [] : threads.map(t => t.key))} />
                  </label>
                  {selectedThreads.length > 0 ? (
                    <>
                      <span style={{ fontSize: 13, fontWeight: 800, color: TEXT, marginRight: 8 }}>{selectedThreads.length} selected</span>
                      <button type="button" className="ib-ic" title="Mark as read" aria-label="Mark selected as read" onClick={() => { setRead(idsOf(selectedThreads).filter(id => msgs.find(m => m.id === id)?.direction === 'in'), true); setSel([]) }}><IconEnvelopeOpen size={17} /></button>
                      <button type="button" className="ib-ic" title="Mark as unread" aria-label="Mark selected as unread" onClick={() => { setRead(idsOf(selectedThreads).filter(id => msgs.find(m => m.id === id)?.direction === 'in'), false); setSel([]) }}><IconEnvelope size={17} /></button>
                      <button type="button" className="ib-ic ib-danger" title="Delete" aria-label="Delete selected" onClick={() => setRemoving({ ids: idsOf(selectedThreads), label: selectedThreads.length === 1 ? (selectedThreads[0].list[0].subject || '(no subject)') : `${selectedThreads.length} conversations` })}><AppIcon name="trash" size={17} /></button>
                    </>
                  ) : (
                    <span style={{ fontSize: 13, color: TEXT3 }}>{threads.length} {threads.length === 1 ? 'conversation' : 'conversations'}</span>
                  )}
                </div>
                {threads.map((t, i) => {
                  const last = t.list[t.list.length - 1]
                  const subject = t.list[0].subject || '(no subject)'
                  const unread = isUnread(t.list)
                  const checked = sel.includes(t.key)
                  const preview = (splitQuoted(last.body_text || last.snippet).fresh || last.snippet).replace(/\s+/g, ' ').slice(0, 140)
                  return (
                    <div key={t.key} className="ib-row" style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '0 14px 0 12px', borderTop: i ? `1px solid ${LINE}` : 'none', background: checked ? '#F0F6F5' : unread ? WHITE : '#F8FAFC' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', padding: 8, cursor: 'pointer', alignSelf: 'center' }}>
                        <input className="ib-check" type="checkbox" checked={checked} aria-label={`Select conversation with ${nameOf(t.customerId)}`} onChange={() => toggleSel(t.key)} />
                      </label>
                      <button type="button" onClick={() => openThread(t)} aria-haspopup="dialog"
                        style={{ flex: 1, minWidth: 0, textAlign: 'left', padding: '12px 8px', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: FONT, display: 'grid', gap: 2 }}>
                        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            {unread && <span aria-label="Unread" title="Unread" style={{ width: 8, height: 8, borderRadius: 4, background: '#2AA198', flexShrink: 0 }} />}
                            <span style={{ fontSize: 14, fontWeight: unread ? 800 : 600, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(t.customerId)}{t.list.length > 1 && <span style={{ color: TEXT3, fontWeight: 600, marginLeft: 6, fontSize: 12 }}>{t.list.length}</span>}</span>
                          </span>
                          <span className="ib-time" style={{ fontSize: 12, color: unread ? TEXT : TEXT3, fontWeight: unread ? 800 : 500, whiteSpace: 'nowrap', minWidth: 64, textAlign: 'right' }}>{when(last.sent_at)}</span>
                        </span>
                        <span style={{ fontSize: 13, color: TEXT3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.list.some(m => m.is_spam) && <span style={SPAM_TAG}>SPAM</span>}
                          <span style={{ color: unread ? TEXT : TEXT2, fontWeight: unread ? 800 : 600 }}>{subject}</span>
                          <span> – {last.direction === 'out' ? 'You: ' : ''}{preview}</span>
                        </span>
                      </button>
                      <span className="ib-acts">
                        {t.list.some(m => m.direction === 'in') && (
                          <button type="button" className="ib-ic" title={unread ? 'Mark as read' : 'Mark as unread'} aria-label={unread ? 'Mark as read' : 'Mark as unread'} onClick={() => setRead(inboundIds(t.list), unread)}>
                            {unread ? <IconEnvelopeOpen size={17} /> : <IconEnvelope size={17} />}
                          </button>
                        )}
                        <button type="button" className="ib-ic ib-danger" title="Delete" aria-label="Delete conversation" onClick={() => setRemoving({ ids: t.list.map(m => m.id), label: subject })}><AppIcon name="trash" size={17} /></button>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      {open && (() => {
        const t = allThreads.find(x => x.key === open)
        if (!t) return null
        const c = customers[t.customerId]
        const name = c ? [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Customer' : 'Customer'
        return (
          <EmailThreadModal customerId={t.customerId} customerName={name} customerEmail={c?.email || ''} messages={t.list} authed={authed}
            onClose={() => setOpen(null)} onSent={to => { setNote({ ok: true, text: `Sent to ${to}.` }); load(); setTimeout(load, 3500) }}
            onDelete={() => setRemoving({ ids: t.list.map(m => m.id), label: t.list[0].subject || '(no subject)' })}
            onMarkUnread={() => { setRead(inboundIds(t.list), false); setOpen(null) }}
            onOpenCustomer={() => router.push(`/dashboard/customers/${t.customerId}`)} />
        )
      })()}
      {removing && (
        <ConfirmDialog title="Delete this conversation?" message={`"${removing.label}" (${removing.ids.length} ${removing.ids.length === 1 ? 'email' : 'emails'}) will be removed from Jobuls. The copy in your Gmail or Outlook is not deleted.`}
          confirmLabel="Delete" busyLabel="Deleting..." busy={removeBusy} onConfirm={removeEmails} onCancel={() => setRemoving(null)} />
      )}
    </div>
  )
}
