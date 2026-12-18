'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { BTN, FIELD_TEXTAREA, FONT, LINE, Modal, RED, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'
import { hasOwnText, quotedReply } from '@/lib/email/quote'
import { AppIcon } from '@/components/AppIcon'
import { IconEnvelope } from '@/components/MailIcons'

// One whole email conversation in a pop-up: every message in order (oldest first), the latest at the bottom, with
// the reply box underneath. Used by the Inbox and by a customer's Emails card.

export type ThreadMsg = {
  id: string; direction: 'in' | 'out'; from_email: string; from_name: string; subject: string
  snippet: string; body_text: string; sent_at: string; is_spam?: boolean | null
}

const whenFull = (iso: string) => new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

// Splits a message into what the person wrote and the older mail quoted underneath it
export function splitQuoted(text: string): { fresh: string; quoted: string } {
  const t = (text || '').replace(/\r/g, '')
  const m = t.match(/(^|\n)(On .{1,200} wrote:\s*\n|-{2,}\s*Original Message\s*-{2,}|From: .+\nSent: |>)/)
  if (!m || m.index === undefined) return { fresh: t.trim(), quoted: '' }
  const at = m.index + (m[1] ? m[1].length : 0)
  return { fresh: t.slice(0, at).trim(), quoted: t.slice(at).trim() }
}

function Bubble({ m }: { m: ThreadMsg }) {
  const [showQuoted, setShowQuoted] = useState(false)
  const { fresh, quoted } = useMemo(() => splitQuoted(m.body_text || m.snippet), [m])
  const mine = m.direction === 'out'
  return (
    <div style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
      <div style={{ width: 'min(100%, 560px)', border: `1px solid ${LINE}`, borderRadius: 14, background: mine ? '#F0F6F5' : WHITE, padding: '12px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, color: TEXT3, flexWrap: 'wrap' }}>
          <b style={{ color: TEXT }}>{mine ? 'You' : m.from_name || m.from_email}</b>
          <span>{whenFull(m.sent_at)}</span>
        </div>
        <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.6, color: TEXT2, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{fresh || (quoted ? '' : m.snippet)}</div>
        {quoted && (
          <>
            <button type="button" onClick={() => setShowQuoted(v => !v)} aria-expanded={showQuoted}
              style={{ marginTop: 8, background: 'none', border: 'none', padding: 0, color: TEXT3, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: FONT, textDecoration: 'underline' }}>
              {showQuoted ? 'Hide earlier text' : 'Show earlier text'}
            </button>
            {showQuoted && <div style={{ marginTop: 8, paddingLeft: 10, borderLeft: `3px solid ${LINE}`, fontSize: 13, lineHeight: 1.55, color: TEXT3, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{quoted}</div>}
          </>
        )}
      </div>
    </div>
  )
}

export function EmailThreadModal({ customerId, customerName, customerEmail, messages, canReply = true, authed, onClose, onSent, onDelete, onMarkUnread, onOpenCustomer }: {
  customerId: string
  customerName: string
  customerEmail: string
  messages: ThreadMsg[]
  canReply?: boolean
  authed: (path: string, body: Record<string, unknown>) => Promise<{ ok: boolean; data: any }>
  onClose: () => void
  onSent: (to: string) => void
  onDelete: () => void
  onMarkUnread?: () => void
  onOpenCustomer?: () => void
}) {
  const list = useMemo(() => [...messages].sort((a, b) => (a.sent_at < b.sent_at ? -1 : 1)), [messages])
  const last = list[list.length - 1]
  const subject = list[0]?.subject || '(no subject)'
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [list.length])

  async function send() {
    if (!last || !hasOwnText(body)) return
    setSending(true); setError('')
    // The conversation so far goes underneath, like a normal mail app, so the customer sees it too
    const r = await authed('/api/email/send', { customer_id: customerId, body: body.trim() + quotedReply(last), subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`, reply_to: last.id })
    setSending(false)
    if (!r.ok) { setError(r.data?.message || 'The email could not be sent.'); return }
    setBody('')
    onSent(r.data.to)
  }

  return (
    <Modal title={subject} size="lg" fixed onClose={onClose} busy={sending}
      headerExtra={
        <span style={{ display: 'flex', gap: 2 }}>
          <style>{`.tm-ic{width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;border-radius:8px;color:#475569;cursor:pointer}.tm-ic:hover{background:#E2E8F0;color:#0B1220}.tm-ic.tm-danger:hover{background:#FEE2E2;color:#B91C1C}`}</style>
          {onMarkUnread && <button type="button" className="tm-ic" title="Mark as unread" aria-label="Mark as unread" onClick={onMarkUnread}><IconEnvelope size={18} /></button>}
          <button type="button" className="tm-ic tm-danger" title="Delete" aria-label="Delete conversation" onClick={onDelete}><AppIcon name="trash" size={18} /></button>
        </span>}
      footer={canReply ? (
        <>
          {onOpenCustomer && <button type="button" onClick={onOpenCustomer} style={{ ...BTN.secondary, marginRight: 'auto' }}>Open customer</button>}
          <button type="button" onClick={onClose} disabled={sending} style={BTN.secondary}>Close</button>
          <button type="button" onClick={send} disabled={sending || !hasOwnText(body)} style={{ ...BTN.primary, ...((sending || !hasOwnText(body)) ? BTN.disabled : {}) }}>{sending ? 'Sending...' : 'Send reply'}</button>
        </>
      ) : undefined}>
      <div style={{ display: 'grid', gap: 12, fontFamily: FONT }}>
        <div style={{ fontSize: 13, color: TEXT3 }}>
          {customerName} <span style={{ color: TEXT3 }}>({customerEmail})</span>{list.length > 1 ? ` · ${list.length} messages` : ''}
          {list.some(m => m.is_spam) && <span style={{ marginLeft: 8, padding: '1px 6px', borderRadius: 6, background: '#FEF2F2', color: '#DC2626', fontSize: 11, fontWeight: 800 }}>SPAM</span>}
        </div>
        {list.map(m => <Bubble key={m.id} m={m} />)}
        {canReply && (
          <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
            <label htmlFor="thread-reply" style={{ fontSize: 12, fontWeight: 800, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Your reply</label>
            <textarea id="thread-reply" style={{ ...FIELD_TEXTAREA, minHeight: 120 }} value={body} onChange={e => setBody(e.target.value)} placeholder="Write your reply" />
            {error && <div style={{ fontSize: 13, color: RED }}>{error}</div>}
          </div>
        )}
        <div ref={endRef} />
      </div>
    </Modal>
  )
}
