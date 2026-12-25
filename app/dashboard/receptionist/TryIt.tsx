'use client'

// The owner plays the customer. It uses the settings on screen, saved or not, and never books, saves or sends.
import React, { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BTN, FIELD, FormError, LINE, TEAL, TEXT, TEXT3, WHITE } from '@/components/forms'
import { fromDraft, type Draft } from './draft'
import { Card } from './parts'

export type ChatLine = { role: 'user' | 'assistant'; text: string; actions?: string[] }

const EXAMPLES = ['How much is it?', 'Can someone come out on Friday?', 'This is urgent, I need someone today']

export function TryIt({ draft, lines, setLines }: { draft: Draft; lines: ChatLine[]; setLines: (l: ChatLine[]) => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (lines.length) end.current?.scrollIntoView({ block: 'nearest' })
  }, [lines, busy])

  async function send(message: string) {
    const said = message.trim()
    if (!said || busy) return
    const next: ChatLine[] = [...lines, { role: 'user', text: said }]
    setLines(next)
    setText('')
    setError('')
    setBusy(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/receptionist/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ messages: next.map(l => ({ role: l.role, text: l.text })), settings: fromDraft(draft) }),
      })
      const out = await res.json().catch(() => null)
      if (!res.ok || !out?.reply) throw new Error(out?.message || 'The test chat could not answer.')
      setLines([...next, { role: 'assistant', text: out.reply, actions: out.actions }])
    } catch (e) {
      setError((e as Error).message || 'The test chat could not answer.')
      // Put their message back so it can be sent again
      setLines(lines)
      setText(said)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ maxWidth: 640, width: '100%', margin: '0 auto' }}>
      <Card
        title="Try it as a customer"
        hint="This is the text message version, using what is on screen now. Nothing is booked, saved or sent."
        action={lines.length > 0 && <button type="button" onClick={() => { setLines([]); setError('') }} style={{ border: 'none', background: 'transparent', padding: 0, color: TEXT3, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Start again</button>}
      >
        {lines.length === 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {EXAMPLES.map(x => <button key={x} type="button" onClick={() => send(x)} disabled={busy} style={{ ...BTN.secondary, height: 'auto', minHeight: 36, padding: '8px 12px', fontSize: 13, whiteSpace: 'normal', textAlign: 'left' }}>{x}</button>)}
          </div>
        )}
        {(lines.length > 0 || busy) && (
          <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: l.role === 'user' ? 'flex-end' : 'flex-start', gap: 4 }}>
                <div style={{ maxWidth: '85%', padding: '9px 13px', borderRadius: 14, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: l.role === 'user' ? TEAL : '#F1F4F7', color: l.role === 'user' ? WHITE : TEXT }}>{l.text}</div>
                {l.actions?.map((a, n) => (
                  <div key={n} style={{ maxWidth: '85%', fontSize: 12, lineHeight: 1.45, color: TEXT3, border: `1px dashed ${LINE}`, borderRadius: 8, padding: '5px 9px', overflowWrap: 'anywhere' }}>On a real enquiry · {a}</div>
                ))}
              </div>
            ))}
            {busy && <div style={{ fontSize: 13, color: TEXT3 }}>Typing...</div>}
          </div>
        )}
        {error && <FormError message={error} />}
        <form onSubmit={e => { e.preventDefault(); send(text) }} style={{ display: 'flex', gap: 8 }}>
          <input aria-label="Your message" placeholder="Type as a customer would" value={text} maxLength={1000} onChange={e => setText(e.target.value)} style={{ ...FIELD, flex: 1, minWidth: 0 }} />
          <button type="submit" disabled={busy || !text.trim()} style={{ ...BTN.primary, height: 42, ...(busy || !text.trim() ? BTN.disabled : {}) }}>Send</button>
        </form>
        <div ref={end} />
      </Card>
    </div>
  )
}
