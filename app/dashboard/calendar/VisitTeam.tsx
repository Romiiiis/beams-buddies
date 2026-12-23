'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { BTN, FIELD, LABEL, LINE, RED, TEXT, TEXT3 } from '@/components/forms'
import type { StaffMember } from '@/lib/schedule'

// On a saved visit: who else is going, and the notes the team leaves each other. Both save straight away.

type Comment = { id: string; author_name: string; body: string; created_at: string }

export function VisitTeam({ businessId, visitId, staff, assignedId }: { businessId: string; visitId: string; staff: StaffMember[]; assignedId: string }) {
  const { business } = useBusinessData()
  const [helpers, setHelpers] = useState<string[]>([])
  const [comments, setComments] = useState<Comment[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [h, c] = await Promise.all([
      supabase.from('visit_helpers').select('staff_id').eq('visit_id', visitId),
      supabase.from('visit_comments').select('id, author_name, body, created_at').eq('visit_id', visitId).order('created_at'),
    ])
    if (h.data) setHelpers(h.data.map(r => r.staff_id as string))
    if (c.data) setComments(c.data as Comment[])
  }, [visitId])
  useEffect(() => { load() }, [load])

  async function toggle(id: string) {
    setError('')
    const on = helpers.includes(id)
    const { error: err } = on
      ? await supabase.from('visit_helpers').delete().eq('visit_id', visitId).eq('staff_id', id)
      : await supabase.from('visit_helpers').insert({ visit_id: visitId, staff_id: id, business_id: businessId })
    if (err) return setError('That change could not be saved.')
    setHelpers(prev => (on ? prev.filter(x => x !== id) : [...prev, id]))
  }

  async function send() {
    if (!text.trim()) return
    setBusy(true); setError('')
    const { data: { session } } = await supabase.auth.getSession()
    const { error: err } = await supabase.from('visit_comments').insert({ visit_id: visitId, business_id: businessId, author_user: session?.user.id, author_name: business?.full_name || business?.name || 'Office', body: text.trim() })
    setBusy(false)
    if (err) return setError('The note could not be saved.')
    setText('')
    load()
  }

  const others = staff.filter(s => s.id !== assignedId && (s.active || helpers.includes(s.id)))

  return (
    <>
      {others.length > 0 && (
        <div>
          <div style={LABEL}>Also going</div>
          <div className="jb-chips">
            {others.map(s => <button key={s.id} type="button" className="jb-chip" aria-pressed={helpers.includes(s.id)} onClick={() => toggle(s.id)}>{s.name}</button>)}
          </div>
        </div>
      )}
      <div>
        <div style={LABEL}>Team notes</div>
        {comments.map(c => (
          <div key={c.id} style={{ padding: '8px 0', borderTop: `1px solid ${LINE}` }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: TEXT3 }}>{c.author_name} · {new Date(c.created_at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
            <div style={{ fontSize: 14, color: TEXT, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.body}</div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input aria-label="Add a team note" style={{ ...FIELD, flex: 1 }} value={text} maxLength={1000} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); send() } }} placeholder="Add a note for the team" />
          <button type="button" onClick={send} disabled={busy || !text.trim()} style={{ ...BTN.secondary, ...(busy || !text.trim() ? BTN.disabled : {}) }}>Send</button>
        </div>
        {error && <div role="alert" style={{ fontSize: 13, color: RED, marginTop: 6, fontWeight: 700 }}>{error}</div>}
      </div>
    </>
  )
}
