'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { fmtDuration } from '@/lib/job-costing'
import type { StaffMember } from '@/lib/schedule'
import { BTN, BTN_SM, FIELD, LABEL, LINE, RED, TEXT, TEXT3 } from '@/components/forms'
import { Select } from '@/components/Select'

// The time clocked on one visit. Staff clock themselves on from their own job screen; here the owner can clock on,
// fix a forgotten clock-off, or type time in afterwards.

type Entry = { id: string; staff_id: string | null; started_at: string; ended_at: string | null }
type Draft = { id: string; staffId: string; start: string; end: string }

const pad = (n: number) => String(n).padStart(2, '0')
/** An ISO time as the value of a date-and-time box, in this device's time. */
const toBox = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })

export function VisitTime({ businessId, visit, staff, assignedId }: { businessId: string; visit: { id: string; status: string; start_at: string; end_at: string }; staff: StaffMember[]; assignedId: string }) {
  const { access } = useBusinessData()
  const canChange = !access
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('time_entries').select('id, staff_id, started_at, ended_at').eq('visit_id', visit.id).order('started_at')
    if (err) return setError('The time on this job could not be loaded.')
    setEntries((data as Entry[]) || [])
    setNow(Date.now())
  }, [visit.id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])

  const nameOf = (id: string | null) => (id ? staff.find(s => s.id === id)?.name || 'Former team member' : access ? 'Owner' : 'You')
  const minutes = (e: Entry) => ((e.ended_at ? new Date(e.ended_at).getTime() : now) - new Date(e.started_at).getTime()) / 60000
  const total = (entries || []).reduce((sum, e) => sum + Math.max(0, minutes(e)), 0)
  // The person picked for this visit; nobody picked means the owner
  const who = assignedId || null
  const running = (entries || []).find(e => !e.ended_at && e.staff_id === who)
  const endOf = (e: Entry) => new Date(Math.max(Date.now(), new Date(e.started_at).getTime())).toISOString()

  async function act(work: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    setError('')
    const { error: err } = await work()
    if (err) setError('That did not save. Please try again.')
    else setDraft(null)
    await load()
    setBusy(false)
    return !err
  }

  const stop = (e: Entry) => act(() => supabase.from('time_entries').update({ ended_at: endOf(e) }).eq('id', e.id))

  async function start() {
    setBusy(true)
    // One running clock per person: starting here stops the one on any other job
    let open = supabase.from('time_entries').update({ ended_at: new Date().toISOString() }).eq('business_id', businessId).is('ended_at', null).lte('started_at', new Date().toISOString())
    open = who ? open.eq('staff_id', who) : open.is('staff_id', null)
    await open
    await act(() => supabase.from('time_entries').insert({ business_id: businessId, visit_id: visit.id, staff_id: who, started_at: new Date().toISOString() }))
  }

  function save() {
    if (!draft) return
    const started = new Date(draft.start)
    const ended = draft.end ? new Date(draft.end) : null
    if (Number.isNaN(started.getTime())) return setError('Choose when the work started.')
    if (ended && !(ended > started)) return setError('The finish time needs to be after the start time.')
    if (ended && ended.getTime() - started.getTime() > 24 * 3600000) return setError('That is more than 24 hours. Add each day separately.')
    const row = { staff_id: draft.staffId || null, started_at: started.toISOString(), ended_at: ended ? ended.toISOString() : null }
    act(() => (draft.id ? supabase.from('time_entries').update(row).eq('id', draft.id) : supabase.from('time_entries').insert({ ...row, business_id: businessId, visit_id: visit.id })))
  }

  const small = { ...BTN.secondary, ...BTN_SM }
  const first = who ? nameOf(who).split(' ')[0] : ''

  return (
    <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800, color: TEXT }}>Time on this job</div>
          <div style={{ fontSize: 12, color: TEXT3, marginTop: 2 }}>{total >= 1 ? `${fmtDuration(total)} in total` : 'Nothing clocked yet'}</div>
        </div>
        {canChange && entries && visit.status !== 'cancelled' && (
          running
            ? <button type="button" onClick={() => stop(running)} disabled={busy} style={{ ...BTN.primary, ...BTN_SM }}>Clock {first ? `${first} ` : ''}off</button>
            : visit.status !== 'completed' && <button type="button" onClick={start} disabled={busy} style={{ ...BTN.primary, ...BTN_SM }}>Clock {first ? `${first} ` : ''}on</button>
        )}
      </div>

      {(entries || []).map(e => (
        <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: `1px solid ${LINE}`, paddingTop: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: TEXT }}>{nameOf(e.staff_id)} · {fmtDuration(minutes(e))}</div>
            <div style={{ fontSize: 12, color: TEXT3, marginTop: 1 }}>{day(e.started_at)}, {clock(e.started_at)} {e.ended_at ? `to ${clock(e.ended_at)}` : '· still running'}</div>
          </div>
          {canChange && !e.ended_at && e.staff_id !== who && <button type="button" onClick={() => stop(e)} disabled={busy} style={small}>Clock off</button>}
          {canChange && <button type="button" onClick={() => { setError(''); setDraft({ id: e.id, staffId: e.staff_id || '', start: toBox(e.started_at), end: e.ended_at ? toBox(e.ended_at) : '' }) }} style={small}>Edit</button>}
        </div>
      ))}

      {canChange && !draft && (
        <button type="button" onClick={() => { setError(''); setDraft({ id: '', staffId: assignedId, start: toBox(visit.start_at), end: toBox(visit.end_at) }) }} style={{ ...small, alignSelf: 'flex-start' }}>Add time by hand</button>
      )}

      {draft && (
        <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <label style={LABEL}>Who</label>
            <Select aria-label="Who" style={FIELD} value={draft.staffId} onChange={e => setDraft({ ...draft, staffId: e.target.value })}>
              <option value="">Me</option>
              {staff.filter(s => s.active || s.id === draft.staffId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
            <div>
              <label style={LABEL}>Started</label>
              <input type="datetime-local" className="jb-date" style={FIELD} value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} />
            </div>
            <div>
              <label style={LABEL}>Finished</label>
              <input type="datetime-local" className="jb-date" style={FIELD} value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {draft.id && <button type="button" disabled={busy} onClick={() => act(() => supabase.from('time_entries').delete().eq('id', draft.id))} style={{ ...BTN.danger, ...BTN_SM, marginRight: 'auto' }}>Delete</button>}
            <button type="button" onClick={() => { setDraft(null); setError('') }} style={small}>Cancel</button>
            <button type="button" disabled={busy} onClick={save} style={{ ...BTN.primary, ...BTN_SM }}>Save time</button>
          </div>
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: RED }}>{error}</div>}
    </div>
  )
}
