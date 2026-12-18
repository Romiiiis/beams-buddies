'use client'

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { trialState } from '@/lib/trial'
import { tourFor, type TourStep } from '@/lib/tours'

const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const TEAL = '#2AA198'

type TourCtx = { start: () => void; hasTour: boolean }
const Ctx = createContext<TourCtx>({ start: () => {}, hasTour: false })
export const useTour = () => useContext(Ctx)

function visible(el: Element) {
  const r = (el as HTMLElement).getBoundingClientRect()
  return r.width >= 8 && r.height >= 8
}

function findTarget(step: TourStep): HTMLElement | null {
  if (!step.text) return null
  const want = step.text.toLowerCase().replace(/[’']/g, "'")
  const inMenu = step.scope === 'menu'
  const route = document.querySelector('.jb-route')
  const els = Array.from(document.querySelectorAll<HTMLElement>('button, a, h1, h2, h3, label, span, div, p, input, select'))
  const hits: HTMLElement[] = []
  for (const el of els) {
    if (!visible(el)) continue
    const inRoute = !!route && route.contains(el)
    if (inMenu === inRoute) continue
    const text = (el.innerText || (el as HTMLInputElement).placeholder || el.getAttribute('aria-label') || '').trim()
    if (!text || text.length > 70) continue
    const first = text.split('\n')[0].trim().toLowerCase().replace(/[’']/g, "'")
    if (first === want) hits.push(el)
  }
  // prefer something you can click, then the tightest element that holds the text
  const clickable = hits.filter(el => /^(BUTTON|A|INPUT|SELECT)$/.test(el.tagName))
  const pool = clickable.length ? clickable : hits
  let best: HTMLElement | null = null
  for (const el of pool) if (!best || best.contains(el)) best = el
  // a bare label inside a card: point at the card (the nearest bordered or shadowed box) when it is a small tile
  if (best && !/^(BUTTON|A|H1|H2|H3)$/.test(best.tagName)) {
    let up: HTMLElement | null = best.parentElement
    for (let i = 0; i < 4 && up && up !== document.body && !(route && up === route); i++, up = up.parentElement) {
      const cs = getComputedStyle(up)
      const boxed = parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 1 || cs.boxShadow !== 'none'
      const r = up.getBoundingClientRect()
      if (boxed) { if (r.width <= 520 && r.height <= 260) best = up; break }
    }
  }
  return best
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/dashboard'
  const { trialEndsAt } = useBusinessData()
  const trial = trialState(trialEndsAt)
  const steps = tourFor(pathname)
  const [uid, setUid] = useState('')
  const [prompt, setPrompt] = useState(false)
  const [running, setRunning] = useState(false)
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [mobile, setMobile] = useState(false)
  const route = useRef(pathname)

  useEffect(() => { supabase.auth.getSession().then(({ data }) => setUid(data.session?.user.id ?? '')) }, [])
  useEffect(() => {
    const check = () => setMobile(window.innerWidth < 768)
    check(); window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  const seenKey = `jobyra_tour_seen_${uid}`
  const markSeen = useCallback(() => {
    try {
      const seen: string[] = JSON.parse(localStorage.getItem(seenKey) || '[]')
      if (!seen.includes(pathname)) localStorage.setItem(seenKey, JSON.stringify([...seen, pathname]))
    } catch { /* storage blocked */ }
  }, [seenKey, pathname])

  // Offer the guide the first time someone opens each page during their trial
  useEffect(() => {
    route.current = pathname
    setRunning(false); setPrompt(false); setIndex(0)
    if (!uid || !trial.onTrial || !steps) return
    let seen: string[] = []
    try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]') } catch { /* ignore */ }
    if (seen.includes(pathname)) return
    const t = window.setTimeout(() => { if (route.current === pathname) setPrompt(true) }, 1200)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, uid, trial.onTrial])

  const start = useCallback(() => { setPrompt(false); setIndex(0); setRunning(true); markSeen() }, [markSeen])
  const stop = useCallback(() => { setRunning(false); setPrompt(false); markSeen() }, [markSeen])

  const step = steps?.[index]
  // Follow the target while the tour runs (scrolling, resizing, content loading in)
  useEffect(() => {
    if (!running || !step) return
    let last = ''
    const measure = () => {
      const el = findTarget(step)
      if (!el) { if (last !== 'none') { last = 'none'; setRect(null) } return }
      const r = el.getBoundingClientRect()
      const key = [r.top, r.left, r.width, r.height].map(Math.round).join()
      if (key !== last) { last = key; setRect(r) }
    }
    const el = findTarget(step)
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    measure()
    const id = window.setInterval(measure, 150)
    return () => window.clearInterval(id)
  }, [running, step, index])

  useEffect(() => {
    if (!running) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') stop() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [running, stop])

  const total = steps?.length ?? 0
  const last = index >= total - 1
  const pad = 6
  const vw = typeof window === 'undefined' ? 1000 : window.innerWidth
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight
  let card: React.CSSProperties
  if (mobile || !rect) {
    card = mobile ? { left: 12, right: 12, bottom: 84 } : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 360 }
  } else {
    const w = 340
    const below = vh - rect.bottom > 230
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - w / 2), vw - w - 12)
    card = below ? { left, top: rect.bottom + pad + 12, width: w } : { left, top: Math.max(12, rect.top - pad - 12 - 200), width: w }
  }

  return (
    <Ctx.Provider value={{ start, hasTour: !!steps }}>
      {children}
      {prompt && !running && trial.onTrial && (
        <div role="dialog" aria-label="Page guide" style={{ position: 'fixed', zIndex: 2500, right: 20, bottom: mobile ? 88 : 20, left: mobile ? 12 : undefined, width: mobile ? undefined : 330, background: '#0B1220', border: '1px solid #1F2937', borderRadius: 14, padding: 16, boxShadow: '0 16px 40px -12px rgba(15,23,42,.5)', fontFamily: FONT }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#FFFFFF' }}>Want a quick guide to this page?</div>
          <div style={{ fontSize: 13, color: '#B6C0CF', margin: '4px 0 12px', lineHeight: 1.5 }}>It takes under a minute and you can skip it any time.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={start} style={{ flex: 1, height: 40, border: 'none', borderRadius: 10, background: TEAL, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: FONT }}>Show me</button>
            <button type="button" onClick={stop} style={{ flex: 1, height: 40, border: '1px solid #3A4658', borderRadius: 10, background: 'transparent', color: '#FFFFFF', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: FONT }}>Skip</button>
          </div>
        </div>
      )}
      {running && step && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 3000, fontFamily: FONT }}>
          {/* clicks outside the card do nothing, so the page underneath cannot be changed by accident */}
          <div style={{ position: 'absolute', inset: 0 }} />
          {rect ? (
            <div style={{ position: 'fixed', top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, borderRadius: 12, boxShadow: '0 0 0 9999px rgba(11,18,32,.55)', border: `2px solid ${TEAL}`, pointerEvents: 'none', transition: 'all .2s ease' }} />
          ) : (
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(11,18,32,.55)' }} />
          )}
          <div role="dialog" aria-label="Guide" style={{ position: 'fixed', ...card, background: '#fff', borderRadius: 14, padding: 18, boxShadow: '0 16px 40px -12px rgba(15,23,42,.4)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#64748B', marginBottom: 6 }}>Step {index + 1} of {total}</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0B1220', letterSpacing: '-0.01em' }}>{step.title}</div>
            <div style={{ fontSize: 14, color: '#334155', lineHeight: 1.55, margin: '6px 0 16px' }}>{step.body}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button type="button" onClick={stop} style={{ border: 'none', background: 'none', color: '#64748B', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: FONT, padding: '0 4px' }}>Skip</button>
              <span style={{ flex: 1 }} />
              {index > 0 && <button type="button" onClick={() => setIndex(index - 1)} style={{ height: 38, padding: '0 14px', border: '1px solid #D5DCE4', borderRadius: 10, background: '#fff', color: '#0B1220', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: FONT }}>Back</button>}
              <button type="button" onClick={() => (last ? stop() : setIndex(index + 1))} style={{ height: 38, padding: '0 18px', border: 'none', borderRadius: 10, background: TEAL, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: FONT }}>{last ? 'Done' : 'Next'}</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}
