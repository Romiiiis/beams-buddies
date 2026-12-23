'use client'

import React, { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { compressPhoto } from '@/lib/photo-client'
import { VISIT_STATUS, type VisitStatus } from '@/lib/schedule'
import { JobulsLogo } from '@/components/JobulsLogo'
import { BTN, FIELD, FONT, LINE, RED, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'

// What a staff member sees: their scheduled jobs, and everything about each one. They can move a job along,
// tick its checklist, add photos and leave notes for the rest of the team. Nothing else in the business.

type Me = { staff_id: string; name: string; business_name: string; business_phone: string | null; timezone: string }
type Card = { id: string; title: string; kind: string; status: VisitStatus; start_at: string; end_at: string; amount: number | null; customer: string | null; phone: string | null; address: string | null }
type Item = { id: string; text: string; type: 'check' | 'text' | 'number' | 'photo'; unit?: string; done: boolean; value: string }
type Job = Card & {
  notes: string | null
  equipment: string | null
  team: string[]
  comments: { id: string; name: string; body: string; at: string; mine: boolean }[]
  checklists: { id: string; title: string; items: Item[]; signed: boolean }[]
}
type Photo = { id: string; url: string; thumb: string }

const money = (n: number) => `$${Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2 })}`
const card: React.CSSProperties = { background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: 16 }
const heading: React.CSSProperties = { fontSize: 13, fontWeight: 800, color: TEXT3, margin: '0 0 8px' }
const wide: React.CSSProperties = { width: '100%', height: 46, justifyContent: 'center' }

const bearer = async () => ({ Authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token || ''}` })

function Staff() {
  const router = useRouter()
  const open = useSearchParams().get('job')
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const [jobs, setJobs] = useState<Card[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return router.replace('/login')
    const who = await supabase.rpc('current_staff')
    if (who.error) return setError('Could not load your jobs. Check your connection and try again.')
    const mine = (who.data as Me[] | null)?.[0] || null
    if (!mine) {
      // Not a staff account at all: it belongs in the main app
      const { data: staffAccount } = await supabase.rpc('is_staff_account')
      if (staffAccount === false) return router.replace('/dashboard')
    }
    setMe(mine)
    if (!mine) return
    const list = await supabase.rpc('staff_jobs')
    if (list.error) return setError('Could not load your jobs. Check your connection and try again.')
    setError('')
    setJobs(list.data as Card[])
  }, [router])

  useEffect(() => {
    load()
    const again = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', again)
    return () => document.removeEventListener('visibilitychange', again)
  }, [load])

  async function signOut() {
    await supabase.auth.signOut({ scope: 'local' })
    router.replace('/login')
  }

  const zone = me?.timezone
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone })
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: zone })
  const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: zone })
  const today = ymd(new Date())
  const upcoming = (jobs || []).filter(j => ymd(new Date(j.start_at)) >= today)
  const earlier = (jobs || []).filter(j => ymd(new Date(j.start_at)) < today).reverse()

  const list = (rows: Card[]) => {
    const days = [...new Set(rows.map(j => day(j.start_at)))]
    return days.map(d => (
      <section key={d} style={{ display: 'grid', gap: 8 }}>
        <h2 style={{ ...heading, marginTop: 8 }}>{ymd(new Date(rows.find(j => day(j.start_at) === d)!.start_at)) === today ? `Today, ${d}` : d}</h2>
        {rows.filter(j => day(j.start_at) === d).map(j => (
          <button key={j.id} type="button" onClick={() => router.push(`/staff?job=${j.id}`)} style={{ ...card, textAlign: 'left', cursor: 'pointer', fontFamily: FONT, display: 'grid', gap: 4 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: TEXT }}>{time(j.start_at)} to {time(j.end_at)}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: TEXT3 }}>{VISIT_STATUS[j.status].label}</span>
            </span>
            <span style={{ fontSize: 15, color: TEXT }}>{j.title}{j.customer ? ` · ${j.customer}` : ''}</span>
            {j.address && <span style={{ fontSize: 13.5, color: TEXT3 }}>{j.address}</span>}
            {j.amount != null && <span style={{ fontSize: 13.5, fontWeight: 800, color: TEXT }}>Collect {money(j.amount)}</span>}
          </button>
        ))}
      </section>
    ))
  }

  return (
    <div style={{ fontFamily: FONT, minHeight: '100vh', background: '#FAFAFA', paddingBottom: 'calc(40px + env(safe-area-inset-bottom))' }}>
      <header style={{ background: WHITE, borderBottom: `1px solid ${LINE}`, padding: 'calc(env(safe-area-inset-top) + 12px) 16px 12px' }}>
        <div style={{ maxWidth: 640, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <JobulsLogo />
          <button type="button" onClick={signOut} style={BTN.secondary}>Log out</button>
        </div>
      </header>
      <main style={{ maxWidth: 640, margin: '0 auto', padding: 14, display: 'grid', gap: 12 }}>
        {error && <div role="alert" style={{ ...card, color: RED, fontWeight: 700 }}>{error}</div>}
        {me === undefined && !error && <div style={{ color: TEXT3 }}>Loading your jobs...</div>}
        {me === null && <div style={card}>Your access is switched off at the moment. Please ask your employer.</div>}
        {me && open && <JobView key={open} id={open} me={me} day={day} time={time} onBack={() => router.push('/staff')} onChanged={load} />}
        {me && !open && (
          <>
            <div>
              <h1 style={{ fontSize: 22, fontWeight: 900, color: TEXT, margin: 0, letterSpacing: '-0.03em' }}>My jobs</h1>
              <div style={{ fontSize: 14, color: TEXT3, marginTop: 2 }}>{me.name} · {me.business_name}</div>
            </div>
            {jobs === null && !error && <div style={{ color: TEXT3 }}>Loading...</div>}
            {jobs && upcoming.length === 0 && <div style={card}>Nothing scheduled for you yet.</div>}
            {list(upcoming)}
            {earlier.length > 0 && <><h2 style={{ fontSize: 16, fontWeight: 900, color: TEXT, margin: '18px 0 0' }}>Last two weeks</h2>{list(earlier)}</>}
          </>
        )}
      </main>
    </div>
  )
}

function JobView({ id, me, day, time, onBack, onChanged }: { id: string; me: Me; day: (s: string) => string; time: (s: string) => string; onBack: () => void; onChanged: () => void }) {
  const [job, setJob] = useState<Job | null | undefined>(undefined)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('staff_job', { p_visit: id })
    if (err) return setError('Could not load this job. Check your connection.')
    setJob((data as Job) || null)
  }, [id])
  const loadPhotos = useCallback(async () => {
    const res = await fetch(`/api/staff/photos?visit=${id}`, { headers: await bearer() }).catch(() => null)
    if (res?.ok) setPhotos((await res.json()).photos)
  }, [id])
  useEffect(() => { load(); loadPhotos() }, [load, loadPhotos])

  async function call(label: string, fn: string, args: Record<string, unknown>) {
    setBusy(label); setError('')
    const { error: err } = await supabase.rpc(fn, args)
    if (err) setError('That did not save. Please try again.')
    await load()
    setBusy('')
    return !err
  }
  const move = async (status: VisitStatus) => { if (await call('status', 'staff_set_status', { p_visit: id, p_status: status })) onChanged() }
  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (note.trim() && (await call('note', 'staff_comment', { p_visit: id, p_body: note.trim() }))) setNote('')
  }
  async function addPhotos(files: FileList | null) {
    if (!files?.length) return
    setBusy('photo'); setError('')
    for (const file of Array.from(files)) {
      try {
        const { full, thumb, width, height } = await compressPhoto(file)
        const form = new FormData()
        form.set('visit', id); form.set('full', full); form.set('thumb', thumb); form.set('width', String(width)); form.set('height', String(height))
        const res = await fetch('/api/staff/photos', { method: 'POST', headers: await bearer(), body: form })
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.message)
      } catch (e) { setError((e instanceof Error && e.message) || 'A photo could not be saved.') }
    }
    await loadPhotos()
    setBusy('')
  }

  const back = <button type="button" onClick={onBack} style={{ ...BTN.secondary, justifySelf: 'start' }}>Back to my jobs</button>
  if (job === undefined) return <>{back}<div style={{ color: error ? RED : TEXT3 }}>{error || 'Loading...'}</div></>
  if (job === null) return <>{back}<div style={card}>This job is no longer on your list.</div></>

  const next: [VisitStatus, string][] = job.status === 'scheduled' ? [['on_the_way', 'I am on the way'], ['in_progress', 'Start job']]
    : job.status === 'on_the_way' ? [['in_progress', 'Start job']]
    : job.status === 'in_progress' ? [['completed', 'Mark as completed']] : []
  const link: React.CSSProperties = { ...BTN.secondary, textDecoration: 'none', justifyContent: 'center', display: 'inline-flex', alignItems: 'center' }

  return (
    <>
      {back}
      <div style={{ ...card, display: 'grid', gap: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: TEXT3 }}>{VISIT_STATUS[job.status].label}</div>
        <h1 style={{ fontSize: 21, fontWeight: 900, color: TEXT, margin: 0, letterSpacing: '-0.03em' }}>{job.title}</h1>
        <div style={{ fontSize: 15, color: TEXT }}>{day(job.start_at)}<br />{time(job.start_at)} to {time(job.end_at)}</div>
        {job.customer && <div style={{ fontSize: 15, color: TEXT }}>{job.customer}{job.phone ? ` · ${job.phone}` : ''}</div>}
        {job.address && <div style={{ fontSize: 15, color: TEXT }}>{job.address}</div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {job.address && <a style={link} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`} target="_blank" rel="noreferrer">Directions</a>}
          {job.phone && <a style={link} href={`tel:${job.phone.replace(/[^+\d]/g, '')}`}>Call customer</a>}
          {me.business_phone && <a style={link} href={`tel:${me.business_phone.replace(/[^+\d]/g, '')}`}>Call the office</a>}
        </div>
      </div>

      {job.amount != null && (
        <div style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 800, color: TEXT }}>Amount to collect</span>
          <span style={{ fontSize: 24, fontWeight: 900, color: TEXT }}>{money(job.amount)}</span>
        </div>
      )}

      <div style={card}>
        <h2 style={heading}>What needs doing</h2>
        <div style={{ fontSize: 15, color: job.notes ? TEXT : TEXT3, whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{job.notes || 'No notes for this job.'}</div>
        {job.equipment && <div style={{ fontSize: 14, color: TEXT2, marginTop: 10 }}>Equipment: {job.equipment}</div>}
        {job.team.length > 1 && <div style={{ fontSize: 14, color: TEXT2, marginTop: 6 }}>On this job: {job.team.join(', ')}</div>}
      </div>

      {job.checklists.map(list => (
        <div key={list.id} style={card}>
          <h2 style={heading}>{list.title}{list.signed ? ' (signed)' : ''}</h2>
          {list.items.map(item => (
            <div key={item.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '9px 0', borderTop: `1px solid ${LINE}` }}>
              <input type="checkbox" aria-label={item.text} checked={item.done} disabled={list.signed || busy === item.id} style={{ width: 22, height: 22, accentColor: '#2AA198', flexShrink: 0 }}
                onChange={e => call(item.id, 'staff_tick', { p_checklist: list.id, p_item: item.id, p_done: e.target.checked, p_value: item.value || '' })} />
              <span style={{ flex: 1, fontSize: 15, color: TEXT }}>{item.text}</span>
              {(item.type === 'text' || item.type === 'number') && (
                <input key={item.value} aria-label={`${item.text} reading`} defaultValue={item.value} disabled={list.signed} inputMode={item.type === 'number' ? 'decimal' : 'text'} placeholder={item.unit || ''} style={{ ...FIELD, width: 110, fontSize: 16 }}
                  onBlur={e => { if (e.target.value !== item.value) call(item.id, 'staff_tick', { p_checklist: list.id, p_item: item.id, p_done: !!e.target.value.trim(), p_value: e.target.value }) }} />
              )}
            </div>
          ))}
        </div>
      ))}

      <div style={card}>
        <h2 style={heading}>Photos</h2>
        {photos.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 8, marginBottom: 10 }}>
            {photos.map(p => <a key={p.id} href={p.url} target="_blank" rel="noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={p.thumb} alt="Job photo" style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 10, display: 'block' }} /></a>)}
          </div>
        )}
        <label style={{ ...BTN.secondary, ...wide, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
          {busy === 'photo' ? 'Adding...' : 'Add photos'}
          <input type="file" accept="image/*" multiple disabled={busy === 'photo'} onChange={e => { addPhotos(e.target.files); e.target.value = '' }} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} />
        </label>
      </div>

      <div style={card}>
        <h2 style={heading}>Team notes</h2>
        {job.comments.map(c => (
          <div key={c.id} style={{ padding: '8px 0', borderTop: `1px solid ${LINE}` }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: TEXT3 }}>{c.mine ? 'You' : c.name} · {day(c.at)}, {time(c.at)}</div>
            <div style={{ fontSize: 15, color: TEXT, whiteSpace: 'pre-wrap' }}>{c.body}</div>
          </div>
        ))}
        <form onSubmit={send} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input aria-label="Add a note" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="Add a note for the team" style={{ ...FIELD, flex: 1, fontSize: 16 }} />
          <button type="submit" disabled={busy === 'note' || !note.trim()} style={BTN.primary}>Send</button>
        </form>
      </div>

      {error && <div role="alert" style={{ color: RED, fontWeight: 700 }}>{error}</div>}
      {next.map(([status, label], i) => (
        <button key={status} type="button" disabled={busy === 'status'} onClick={() => move(status)} style={{ ...(i === next.length - 1 ? BTN.primary : BTN.secondary), ...wide }}>{label}</button>
      ))}
    </>
  )
}

export default function StaffPage() {
  return <Suspense fallback={null}><Staff /></Suspense>
}
