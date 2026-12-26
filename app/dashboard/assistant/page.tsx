'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { LockedCard } from '@/components/LockedCard'
import { Switch } from '@/components/Switch'
import { BTN, FONT, LINE, TEAL, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'
import { useIsMobile } from '@/lib/use-is-mobile'
import type { AssistantAction } from '@/lib/assistant-tools'

const BG = '#FAFAFA'
const RED = '#B91C1C'

type Turn = {
  key: string
  request: string
  reply: string
  actions: AssistantAction[]
  runId: string | null
  working?: boolean
  failed?: boolean
}

const EXAMPLES = [
  'Add a customer called Sam Tester, phone 0411 222 333, in Parramatta',
  'Book a service for Sam Tester next Tuesday at 9am',
  'Make an invoice for Sam Tester, 2 hours labour at $120 an hour',
  'Which invoices are overdue?',
]

// The browser turns speech into text; Chrome, Edge and Safari all provide it. Firefox does not, so the mic is hidden there.
function speechCtor(): any {
  if (typeof window === 'undefined') return null
  const w = window as any
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

async function authHeader() {
  const { data } = await supabase.auth.getSession()
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : null
}

export default function AssistantPage() {
  const { entitlements } = useBusinessData()
  const isPhone = useIsMobile()
  const [turns, setTurns] = useState<Turn[]>([])
  const [loading, setLoading] = useState(true)
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [micOk, setMicOk] = useState(false)
  const [canSpeak, setCanSpeak] = useState(false)
  const [micError, setMicError] = useState('')
  const [readAloud, setReadAloud] = useState(false)
  const [undoing, setUndoing] = useState('')
  const [undoError, setUndoError] = useState<Record<string, string>>({})
  const recRef = useRef<any>(null)
  const transcriptRef = useRef('')
  const turnsRef = useRef<Turn[]>([])
  const busyRef = useRef(false)
  turnsRef.current = turns

  useEffect(() => {
    setMicOk(!!speechCtor())
    setCanSpeak('speechSynthesis' in window)
    try { setReadAloud(localStorage.getItem('jobuls-assistant-aloud') === '1') } catch {}
  }, [])

  // Earlier requests, so changes made yesterday can still be undone
  useEffect(() => {
    let live = true
    supabase
      .from('assistant_runs')
      .select('id, request, reply, actions, created_at')
      .order('created_at', { ascending: false })
      .limit(15)
      .then(({ data }) => {
        if (!live) return
        const old: Turn[] = (data || []).reverse().map((r: any) => ({ key: r.id, request: r.request, reply: r.reply, actions: Array.isArray(r.actions) ? r.actions : [], runId: r.id }))
        setTurns(cur => [...old, ...cur])
        setLoading(false)
      })
    return () => { live = false }
  }, [])

  // The whole page scrolls (the trial banner sits above it), so keep the newest message in view
  useEffect(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight })
  }, [turns, loading])

  const speak = useCallback((reply: string) => {
    if (!readAloud || typeof window === 'undefined' || !('speechSynthesis' in window) || !reply) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(reply)
    u.lang = 'en-AU'
    window.speechSynthesis.speak(u)
  }, [readAloud])

  const send = useCallback(async (raw: string) => {
    const message = raw.trim()
    if (!message || busyRef.current) return
    busyRef.current = true
    setText('')
    setMicError('')
    const key = `t${Date.now()}`
    // Only this visit's conversation goes back to the assistant, so it can follow "make it Thursday instead"
    const history = turnsRef.current
      .filter(t => t.key.startsWith('t') && !t.working && !t.failed)
      .flatMap(t => [{ role: 'user', text: t.request }, { role: 'assistant', text: t.reply }])
    setTurns(cur => [...cur, { key, request: message, reply: '', actions: [], runId: null, working: true }])
    try {
      const headers = await authHeader()
      if (!headers) throw new Error('Please sign in again.')
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ message, history, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || 'The assistant could not answer. Please try again.')
      setTurns(cur => cur.map(t => (t.key === key ? { ...t, working: false, reply: data.reply, actions: data.actions || [], runId: data.run_id } : t)))
      speak(data.reply)
    } catch (e: any) {
      setTurns(cur => cur.map(t => (t.key === key ? { ...t, working: false, failed: true, reply: e?.message || 'Something went wrong. Please try again.' } : t)))
    } finally {
      busyRef.current = false
    }
  }, [speak])

  function stopListening() {
    try { recRef.current?.stop() } catch {}
  }

  function startListening() {
    const Ctor = speechCtor()
    if (!Ctor || listening) return
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
    setMicError('')
    transcriptRef.current = ''
    const rec = new Ctor()
    rec.lang = 'en-AU'
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (e: any) => {
      let all = ''
      for (let i = 0; i < e.results.length; i++) all += e.results[i][0].transcript
      transcriptRef.current = all
      setText(all)
    }
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setMicError('The microphone is blocked. Allow it for this site in your browser settings, or type instead.')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setMicError('The microphone had a problem. You can type instead.')
    }
    rec.onend = () => {
      setListening(false)
      recRef.current = null
      const said = transcriptRef.current.trim()
      transcriptRef.current = ''
      if (said) send(said)
    }
    recRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setListening(false)
    }
  }

  async function undo(turn: Turn, action: AssistantAction) {
    if (!turn.runId || undoing) return
    setUndoing(action.id)
    setUndoError(cur => ({ ...cur, [action.id]: '' }))
    try {
      const headers = await authHeader()
      if (!headers) throw new Error('Please sign in again.')
      const res = await fetch('/api/assistant/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ run_id: turn.runId, action_id: action.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || 'It could not be undone.')
      setTurns(cur => cur.map(t => (t.key === turn.key ? { ...t, actions: t.actions.map(a => (a.id === action.id ? { ...a, undone: true } : a)) } : t)))
    } catch (e: any) {
      setUndoError(cur => ({ ...cur, [action.id]: e?.message || 'It could not be undone.' }))
    } finally {
      setUndoing('')
    }
  }

  function toggleAloud() {
    const next = !readAloud
    setReadAloud(next)
    try { localStorage.setItem('jobuls-assistant-aloud', next ? '1' : '0') } catch {}
    if (!next && typeof window !== 'undefined') window.speechSynthesis?.cancel()
  }

  if (!entitlements.has('ai_assistant')) {
    return (
      <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>
        <div style={{ flex: 1, minWidth: 0 }}><LockedCard feature="ai_assistant" title="Assistant" /></div>
      </div>
    )
  }

  const linkBtn: React.CSSProperties = { border: 'none', background: 'none', padding: 0, color: '#1F857C', fontWeight: 700, cursor: 'pointer', fontFamily: FONT, fontSize: 13.5 }
  const empty = !loading && turns.length === 0

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100dvh' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ borderBottom: `1px solid ${LINE}`, padding: isPhone ? '14px 14px 12px' : '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Assistant</h1>
          {canSpeak && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: TEXT3 }}>Read replies aloud</span>
              <Switch on={readAloud} label="Read replies aloud" onChange={toggleAloud} />
            </div>
          )}
        </div>

        <div style={{ flex: 1, padding: isPhone ? '16px 14px' : '24px' }}>
          <div style={{ maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 22 }}>
            {empty && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: isPhone ? 4 : 24 }}>
                {EXAMPLES.map(ex => (
                  <button key={ex} type="button" onClick={() => send(ex)} style={{ textAlign: 'left', background: WHITE, border: `1px solid ${LINE}`, borderRadius: 12, padding: '14px 16px', fontSize: 15, color: TEXT, fontFamily: FONT, cursor: 'pointer', lineHeight: 1.4 }}>
                    {ex}
                  </button>
                ))}
              </div>
            )}

            {turns.map(t => (
              <div key={t.key} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ alignSelf: 'flex-end', maxWidth: '88%', background: TEXT, color: WHITE, borderRadius: 14, padding: '10px 14px', fontSize: 15, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{t.request}</div>
                <div style={{ maxWidth: '100%' }}>
                  <div style={{ fontSize: 15, lineHeight: 1.55, color: t.failed ? RED : t.working ? TEXT3 : TEXT, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t.working ? 'Working on it…' : t.reply}</div>
                  {t.actions.length > 0 && (
                    <div style={{ marginTop: 10, background: WHITE, border: `1px solid ${LINE}`, borderRadius: 12, overflow: 'hidden' }}>
                      {t.actions.map((a, i) => (
                        <div key={a.id} style={{ padding: '12px 14px', borderTop: i ? `1px solid ${LINE}` : 'none', display: 'flex', gap: 12, alignItems: 'flex-start', justifyContent: 'space-between' }}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 14.5, color: a.undone ? TEXT3 : TEXT, textDecoration: a.undone ? 'line-through' : 'none', lineHeight: 1.45, overflowWrap: 'anywhere' }}>{a.summary}</div>
                            {undoError[a.id] && <div style={{ fontSize: 13, color: RED, marginTop: 4, lineHeight: 1.4 }}>{undoError[a.id]}</div>}
                          </div>
                          <div style={{ display: 'flex', gap: 14, flexShrink: 0, alignItems: 'center' }}>
                            {a.undone ? (
                              <span style={{ fontSize: 13.5, color: TEXT3 }}>Undone</span>
                            ) : (
                              <>
                                {a.href && <Link href={a.href} style={{ ...linkBtn, textDecoration: 'none' }}>Open</Link>}
                                <button type="button" onClick={() => undo(t, a)} disabled={!!undoing} style={{ ...linkBtn, color: TEXT2, opacity: undoing ? 0.5 : 1 }}>{undoing === a.id ? 'Undoing…' : 'Undo'}</button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ position: 'sticky', bottom: 0, zIndex: 5, borderTop: `1px solid ${LINE}`, background: BG, padding: isPhone ? '10px 12px calc(76px + env(safe-area-inset-bottom))' : '14px 24px 18px', flexShrink: 0 }}>
          <div style={{ maxWidth: 720, margin: '0 auto' }}>
            {micError && <div role="alert" style={{ fontSize: 13.5, color: RED, marginBottom: 8, lineHeight: 1.4 }}>{micError}</div>}
            <form onSubmit={e => { e.preventDefault(); send(text) }} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {micOk && (
                <button type="button" onClick={listening ? stopListening : startListening} aria-label={listening ? 'Stop listening' : 'Speak'} aria-pressed={listening}
                  style={{ width: 52, height: 52, borderRadius: 26, border: 'none', cursor: 'pointer', flexShrink: 0, background: listening ? TEXT : TEAL, color: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {listening ? (
                    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="3" y="3" width="12" height="12" rx="2" fill="currentColor" /></svg>
                  ) : (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                    </svg>
                  )}
                </button>
              )}
              <input value={text} onChange={e => setText(e.target.value)} placeholder={listening ? 'Listening…' : micOk ? 'Tap the mic and speak, or type here' : 'Type what you want done'} aria-label="What would you like done?"
                maxLength={2000} style={{ flex: 1, minWidth: 0, height: 52, border: `1px solid ${LINE}`, borderRadius: 14, padding: '0 16px', fontSize: 16, fontFamily: FONT, color: TEXT, background: WHITE, outline: 'none' }} />
              <button type="submit" disabled={!text.trim() || busyRef.current} style={{ ...BTN.primary, height: 52, padding: '0 20px', borderRadius: 14, opacity: text.trim() ? 1 : 0.45, cursor: text.trim() ? 'pointer' : 'default' }}>Send</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
