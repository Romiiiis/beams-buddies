'use client'

import { PushToggle } from '@/components/PushToggle'
import { useLiveTick } from '@/lib/use-live'
import { useBusinessData } from '@/lib/business-context'
import { canOpen } from '@/lib/team-access'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { readCache, writeCache } from '@/lib/page-cache'

// A bell for the things a business owner should hear about: a customer says they have paid, a quote was answered, a
// customer booked online, a new enquiry. It reads straight from the data (no extra table). What counts as "new" is
// everything since you last looked, remembered on this device.

type Item = { id: string; at: number; title: string; sub: string; href: string; kind: 'paid' | 'card' | 'quote' | 'booking' | 'lead' | 'email' }

const TEXT = '#0B1220'
const MUTED = '#64748B'
const LINE = '#E3E8EE'
const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const DAYS = 14

const nm = (c: any) => [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || 'A customer'
const money = (n: unknown) => `$${Number(n || 0).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function ago(ms: number) {
  const m = Math.floor((Date.now() - ms) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} hr ago`
  const d = Math.floor(h / 24)
  return d === 1 ? 'yesterday' : `${d} days ago`
}

async function loadItems(): Promise<Item[]> {
  const since = Date.now() - DAYS * 86400000
  const [paid, quotes, bookings, leads, cards, mail] = await Promise.all([
    supabase.from('invoices').select('id, invoice_number, total, amount_paid, payment_reported_at, customers(first_name, last_name)').not('payment_reported_at', 'is', null).neq('status', 'paid').order('payment_reported_at', { ascending: false }).limit(15),
    supabase.from('quotes').select('id, quote_number, status, responded_at, responded_name, customers(first_name, last_name)').not('responded_at', 'is', null).order('responded_at', { ascending: false }).limit(10),
    supabase.from('job_visits').select('id, start_at, created_at, customers(first_name, last_name)').eq('notes', 'Booked online by the customer').order('created_at', { ascending: false }).limit(10),
    supabase.from('leads').select('id, customer_name, created_at, job_type').eq('status', 'pending').order('created_at', { ascending: false }).limit(10),
    supabase.from('invoice_payments').select('id, invoice_id, amount, created_at, invoices(invoice_number, customers(first_name, last_name))').eq('method', 'card').order('created_at', { ascending: false }).limit(10),
    supabase.from('email_messages').select('id, customer_id, thread_id, subject, snippet, sent_at, customers(first_name, last_name)').eq('direction', 'in').is('read_at', null).eq('is_spam', false).order('sent_at', { ascending: false }).limit(10),
  ])
  // Better to keep the last list than to show half of one
  if ([paid, quotes, bookings, leads, cards].some(r => r.error)) throw new Error('notifications unavailable')
  const out: Item[] = []
  for (const i of (paid.data as any[]) || []) {
    const at = new Date(i.payment_reported_at).getTime()
    out.push({ id: `paid:${i.id}`, at, kind: 'paid', title: `${nm(i.customers)} says they have paid`, sub: `${i.invoice_number} · ${money(Math.max(0, Number(i.total) - Number(i.amount_paid || 0)))} · ${ago(at)}`, href: `/dashboard/invoices?open=${i.id}` })
  }
  for (const c of (cards.data as any[]) || []) {
    const at = new Date(c.created_at).getTime()
    out.push({ id: `card:${c.id}`, at, kind: 'card', title: `${nm(c.invoices?.customers)} paid by card`, sub: `${c.invoices?.invoice_number || 'Invoice'} · ${money(c.amount)} · ${ago(at)}`, href: `/dashboard/invoices?open=${c.invoice_id}` })
  }
  for (const q of (quotes.data as any[]) || []) {
    const at = new Date(q.responded_at).getTime()
    const verb = q.status === 'accepted' ? 'accepted' : q.status === 'declined' ? 'declined' : 'replied to'
    out.push({ id: `quote:${q.id}:${q.status}:${at}`, at, kind: 'quote', title: `${q.responded_name || nm(q.customers)} ${verb} quote ${q.quote_number}`, sub: ago(at), href: `/dashboard/quotes?open=${q.id}` })
  }
  for (const v of (bookings.data as any[]) || []) {
    const at = new Date(v.created_at).getTime()
    const when = new Date(v.start_at).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).replace(',', '')
    out.push({ id: `booking:${v.id}`, at, kind: 'booking', title: `${nm(v.customers)} booked online`, sub: `${when} · ${ago(at)}`, href: `/dashboard/calendar?visit=${v.id}` })
  }
  // Email is optional: a business with no mailbox connected simply has none, and a hiccup here never hides the rest
  for (const m of (mail.error ? [] : (mail.data as any[]) || [])) {
    const at = new Date(m.sent_at).getTime()
    out.push({ id: `email:${m.id}`, at, kind: 'email', title: `${nm(m.customers)} emailed you`, sub: `${String(m.subject || m.snippet || 'New email').slice(0, 70)} · ${ago(at)}`, href: `/dashboard/inbox?thread=${encodeURIComponent(`${m.customer_id}:${m.thread_id || m.id}`)}` })
  }
  for (const l of (leads.data as any[]) || []) {
    const at = new Date(l.created_at).getTime()
    out.push({ id: `lead:${l.id}`, at, kind: 'lead', title: `New enquiry from ${l.customer_name || 'a caller'}`, sub: `To call back · ${ago(at)}`, href: `/dashboard/leads?open=${l.id}` })
  }
  return out.filter(x => x.at >= since).sort((a, b) => b.at - a.at)
}

export function NotificationBell() {
  const router = useRouter()
  const { access } = useBusinessData()
  const [items, setItems] = useState<Item[]>([])
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(0)
  const [gone, setGone] = useState<string[]>([])
  const [mounted, setMounted] = useState(false)
  const [out, setOut] = useState<{ id: string; stage: 1 | 2 } | null>(null)
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null)
  const touch = useRef<{ x: number; y: number; id: string; locked: boolean } | null>(null)
  const uid = useRef('')
  const box = useRef<HTMLDivElement>(null)

  // One load at a time, and not again within a couple of seconds: the first load and the live-update signal often arrive together
  const lastLoad = useRef(0)
  const refresh = useCallback(async () => {
    if (Date.now() - lastLoad.current < 2500) return
    lastLoad.current = Date.now()
    const list = await loadItems().catch(() => null)
    if (!list) return
    setItems(list)
    if (uid.current) writeCache('notifications', uid.current, list)
  }, [])

  // New payments, bookings and enquiries show the moment they happen
  const live = useLiveTick(['invoices', 'quotes', 'job_visits', 'leads', 'email_messages'])
  useEffect(() => { if (live) refresh() }, [live, refresh])

  useEffect(() => {
    let timer: ReturnType<typeof setInterval>
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      uid.current = session.user.id
      try {
        const raw = localStorage.getItem(`jobuls_notif_seen_${uid.current}`)
        setSeen(raw ? Number(raw) : Date.now() - 3 * 86400000)
      } catch { setSeen(Date.now() - 3 * 86400000) }
      try { setGone(JSON.parse(localStorage.getItem(`jobuls_notif_gone_${uid.current}`) || '[]')) } catch {}
      const cached = readCache<Item[]>('notifications', uid.current)
      if (cached) setItems(cached)
      refresh()
      // Pull in new customer emails (only if a mailbox is connected), then refresh the list
      let mailbox: boolean | null = null
      const checkMail = async () => {
        try {
          const { data: { session: s2 } } = await supabase.auth.getSession()
          if (!s2) return
          if (mailbox === null) {
            const { count } = await supabase.from('email_accounts').select('id', { count: 'exact', head: true }).eq('status', 'active')
            mailbox = (count || 0) > 0
          }
          if (!mailbox) return
          const r = await fetch('/api/email/sync-all', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s2.access_token }, body: JSON.stringify({ quick: true }) })
          if (r.ok) { lastLoad.current = 0; refresh() }
        } catch { /* offline or no mailbox */ }
      }
      checkMail()
      timer = setInterval(() => { if (document.visibilityState === 'visible') { refresh(); checkMail() } }, 60000)
    })()
    return () => clearInterval(timer)
  }, [refresh])

  const markRead = useCallback(() => {
    const t = Math.max(Date.now(), ...items.map(i => i.at))
    setSeen(t)
    try { localStorage.setItem(`jobuls_notif_seen_${uid.current}`, String(t)) } catch {}
  }, [items])

  const dismiss = useCallback((id: string) => {
    setDrag(null)
    setOut({ id, stage: 1 })
    setTimeout(() => setOut({ id, stage: 2 }), 200)
    setTimeout(() => {
      setGone(prev => {
        const next = [...prev, id].slice(-200)
        try { localStorage.setItem(`jobuls_notif_gone_${uid.current}`, JSON.stringify(next)) } catch {}
        return next
      })
      setOut(null)
    }, 440)
  }, [])

  const close = useCallback(() => { setOpen(false); markRead() }, [markRead])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    const onScroll = () => close()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); document.removeEventListener('keydown', onKey) }
  }, [open, close])

  const shown = items.filter(i => !gone.includes(i.id) && canOpen(i.href, access))
  useEffect(() => {
    if (open) { setMounted(true); return }
    const t = setTimeout(() => setMounted(false), 190)
    return () => clearTimeout(t)
  }, [open])

  const unread = shown.filter(i => i.at > seen).length

  return (
    <div ref={box} style={{ position: 'relative', flexShrink: 0 }}>
      <style>{`.nb-btn{transition:transform .15s ease,background .15s ease}.nb-btn:active{transform:scale(.92)}.nb-row{transition:background .15s ease}.nb-row:active{background:rgba(15,23,42,.04)}@keyframes nbIn{from{opacity:0;transform:translateY(-8px) scale(.97)}to{opacity:1;transform:none}}@keyframes nbOut{from{opacity:1;transform:none}to{opacity:0;transform:translateY(-6px) scale(.98)}}.nb-pop{transform-origin:top right;animation:nbIn .22s cubic-bezier(0.22, 1, 0.36, 1)}.nb-pop.nb-closing{animation:nbOut .18s ease-in forwards;pointer-events:none}@media (prefers-reduced-motion:reduce){.nb-pop,.nb-pop.nb-closing{animation:none}}.nb-btn{width:42px;height:42px}@media (max-width:767px){.nb-x{display:none}}@media (max-width:767px){.nb-btn{width:40px;height:40px}.nb-pop{position:fixed!important;left:14px!important;right:14px!important;top:76px!important;width:auto!important}}`}</style>
      <button
        type="button"
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        aria-expanded={open}
        onClick={() => { if (open) close(); else { setOpen(true); refresh() } }}
        className="nb-btn" style={{ position: 'relative', borderRadius: 13, border: `1px solid ${LINE}`, background: '#FFFFFF', color: TEXT, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 20px -12px rgba(15, 23, 42, 0.18)' }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 1112 0c0 5 2 6.5 2 6.5H4S6 14 6 9z" /><path d="M10 19a2 2 0 004 0" /></svg>
        {unread > 0 && (
          <span aria-hidden="true" style={{ position: 'absolute', top: -6, right: -6, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 999, background: TEAL_DARK, color: '#FFFFFF', fontSize: 10, lineHeight: 1, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #FAFAFA', boxSizing: 'border-box' }}>{unread > 9 ? '9+' : unread}</span>
        )}
      </button>

      {mounted && (
        <div role="dialog" aria-label="Notifications" className={open ? 'nb-pop' : 'nb-pop nb-closing'} style={{ position: 'absolute', top: 'calc(100% + 10px)', right: 0, width: 'min(380px, calc(100vw - 28px))', maxHeight: '70vh', overflowY: 'auto', background: '#FFFFFF', border: `1px solid ${LINE}`, borderRadius: 18, boxShadow: '0 16px 48px rgba(15, 23, 42, 0.16)', zIndex: 300 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 10px', position: 'sticky', top: 0, background: '#FFFFFF', borderBottom: `1px solid ${LINE}` }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, letterSpacing: '-0.02em' }}>Notifications</div>
            {unread > 0 && <button type="button" onClick={markRead} style={{ border: 'none', background: 'none', color: TEAL_DARK, fontSize: 13, fontWeight: 700, cursor: 'pointer', padding: 0 }}>Mark all read</button>}
          </div>
          {shown.length === 0 ? (
            <div style={{ padding: '26px 16px', textAlign: 'center', color: MUTED, fontSize: 14, lineHeight: 1.5 }}>You are all caught up. Payments, quote replies, online bookings and enquiries will show here.</div>
          ) : (
            shown.map(i => {
              const dx = drag?.id === i.id ? drag.dx : 0
              return (
                <div key={i.id} style={{ display: 'grid', gridTemplateRows: out?.id === i.id && out.stage === 2 ? '0fr' : '1fr', opacity: out?.id === i.id && out.stage === 2 ? 0 : 1, transition: `grid-template-rows .24s ${'cubic-bezier(0.22, 1, 0.36, 1)'}, opacity .2s ease`, borderTop: out?.id === i.id && out.stage === 2 ? '1px solid transparent' : `1px solid ${LINE}` }}>
                <div style={{ position: 'relative', overflow: 'hidden', minHeight: 0, background: '#EEF2F6' }}>
                  <span aria-hidden="true" style={{ position: 'absolute', right: 18, top: 0, bottom: 0, display: 'flex', alignItems: 'center', fontSize: 13, fontWeight: 700, color: MUTED }}>Delete</span>
                  <div
                    onTouchStart={e => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY, id: i.id, locked: false } }}
                    onTouchMove={e => {
                      const g = touch.current; if (!g) return
                      const t = e.touches[0]; const mx = t.clientX - g.x; const my = t.clientY - g.y
                      if (!g.locked) { if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { touch.current = null; return } if (Math.abs(mx) > 10) g.locked = true; else return }
                      setDrag({ id: i.id, dx: Math.min(0, mx) })
                    }}
                    onTouchEnd={() => { const d = drag; touch.current = null; if (d && d.id === i.id && d.dx < -90) dismiss(i.id); else setDrag(null) }}
                    onTouchCancel={() => { touch.current = null; setDrag(null) }}
                    style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', gap: 12, background: i.at > seen ? '#F6FBFA' : '#FFFFFF', transform: out?.id === i.id ? 'translateX(-105%)' : `translateX(${dx}px)`, transition: drag?.id === i.id ? 'none' : `transform ${out?.id === i.id ? '.22s ease-in' : '.32s cubic-bezier(0.22, 1, 0.36, 1)'}`, touchAction: 'pan-y' }}
                  >
                    <button type="button" className="nb-row" onClick={() => { close(); router.push(i.href) }} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: 1, minWidth: 0, textAlign: 'left', padding: '13px 0 13px 16px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}>
                      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: i.at > seen ? TEAL : 'transparent', marginTop: 6, flexShrink: 0 }} />
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: TEXT, lineHeight: 1.35 }}>{i.title}</span>
                        <span style={{ display: 'block', fontSize: 12.5, color: MUTED, marginTop: 2 }}>{i.sub}</span>
                      </span>
                    </button>
                    <button type="button" className="nb-x" aria-label="Delete notification" onClick={() => dismiss(i.id)} style={{ border: 'none', background: 'none', color: MUTED, fontSize: 20, lineHeight: 1, cursor: 'pointer', padding: '10px 14px' }}>×</button>
                  </div>
                </div>
                </div>
              )
            })
          )}
          <div style={{ borderTop: `1px solid ${LINE}`, padding: '12px 16px' }}>
            <PushToggle />
          </div>
        </div>
      )}
    </div>
  )
}
