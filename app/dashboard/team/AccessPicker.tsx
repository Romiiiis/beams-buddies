'use client'

import React, { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BTN, BTN_SM, FIELD, LABEL, LINE, RED, TEXT, TEXT2, TEXT3 } from '@/components/forms'
import { AREAS, AREA_TEXT, LEVELS, levelOf, sortAreas, toggleArea, type Area } from '@/lib/team-access'

// For one person, in Team: pick a level, or tick exactly what they can use. Saves as you go.

export function AccessPicker({ staffId, name, saved }: { staffId: string; name: string; saved: string[] }) {
  const [access, setAccess] = useState<Area[]>(() => sortAreas(saved))
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'' | 'saving' | 'saved'>('')
  const [error, setError] = useState('')
  const first = name.split(' ')[0] || 'They'
  const level = levelOf(access)

  async function save(next: Area[]) {
    const before = access
    setAccess(next); setState('saving'); setError('')
    const { data, error: err } = await supabase.from('staff_members').update({ access: next }).eq('id', staffId).select('id')
    if (err || !data?.length) {
      setAccess(before); setState('')
      return setError('That did not save. Please try again.')
    }
    setState('saved')
  }

  return (
    <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: 12 }}>
      <div style={{ ...LABEL, marginBottom: 8 }}>What they can use</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <select aria-label={`Access level for ${name}`} value={level} disabled={state === 'saving'} style={{ ...FIELD, flex: 1, minWidth: 0, fontSize: 16 }}
          onChange={e => {
            const picked = LEVELS.find(l => l.key === e.target.value)
            if (picked) save(sortAreas(picked.access))
            else setOpen(true)
          }}>
          {LEVELS.map(l => <option key={l.key} value={l.key}>{l.name}</option>)}
          <option value="custom">Custom</option>
        </select>
        <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} style={{ ...BTN.secondary, ...BTN_SM, color: TEXT2 }}>{open ? 'Hide ticks' : 'Show ticks'}</button>
      </div>
      {open && (
        <div style={{ marginTop: 10, display: 'grid', gap: 2 }}>
          <div style={{ fontSize: 12.5, color: TEXT3, lineHeight: 1.5, marginBottom: 4 }}>{first} always sees their own jobs, with checklists, photos, notes and the job report.</div>
          {AREAS.map(area => (
            <label key={area} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0', borderTop: `1px solid ${LINE}`, cursor: 'pointer' }}>
              <input type="checkbox" checked={access.includes(area)} disabled={state === 'saving'} onChange={e => save(toggleArea(access, area, e.target.checked))} style={{ width: 20, height: 20, accentColor: '#2AA198', flexShrink: 0, marginTop: 1 }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: TEXT }}>{AREA_TEXT[area].label}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: TEXT3, lineHeight: 1.45 }}>{AREA_TEXT[area].hint}</span>
              </span>
            </label>
          ))}
          <div style={{ fontSize: 12.5, color: TEXT3, lineHeight: 1.5, paddingTop: 8, borderTop: `1px solid ${LINE}` }}>Settings, billing, team logins and these ticks stay with you. Only you can delete a customer.</div>
        </div>
      )}
      {state === 'saved' && <div role="status" style={{ fontSize: 13, color: TEXT2, marginTop: 8 }}>Saved.</div>}
      {error && <div role="alert" style={{ fontSize: 13, color: RED, marginTop: 8, fontWeight: 700 }}>{error}</div>}
    </div>
  )
}
