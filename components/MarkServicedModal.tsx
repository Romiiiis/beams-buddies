'use client'

import React, { useState } from 'react'
import { BTN, FIELD, FIELD_TEXTAREA, LABEL, Modal, RED, TEXT3 } from '@/components/forms'
import { formatDate, parseDateLocal, toYMD } from '@/lib/service'
import { supabase } from '@/lib/supabase'

/**
 * Records a service done without a calendar visit. The database then moves the job's next service date on.
 * (A service visit marked Completed on the Calendar records itself.)
 */
export function MarkServicedModal({
  job,
  onClose,
  onSaved,
}: {
  job: { id: string; brand?: string | null; model?: string | null }
  onClose: () => void
  onSaved: (nextServiceDate: string | null) => void
}) {
  const [date, setDate] = useState(() => toYMD(new Date()))
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const unit = [job.brand, job.model].filter(Boolean).join(' ')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    if (!date || date > toYMD(new Date())) {
      setError('Pick the day it was done: today or earlier.')
      return
    }
    setSaving(true)
    setError('')
    const { error: insertError } = await supabase
      .from('service_records')
      .insert({ job_id: job.id, service_date: date, service_type: 'service', notes: notes.trim() || null })
    if (insertError) {
      setSaving(false)
      setError('That could not be saved. Please try again.')
      return
    }
    const { data } = await supabase.from('jobs').select('next_service_date').eq('id', job.id).single()
    onSaved(data?.next_service_date ?? null)
  }

  const next = parseDateLocal(date)

  return (
    <Modal
      title="Mark serviced"
      onClose={onClose}
      onSubmit={save}
      busy={saving}
      size="sm"
      layer={450}
      compact
      footer={
        <>
          <button type="button" style={BTN.secondary} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" style={{ ...BTN.primary, ...(saving ? BTN.disabled : {}) }} disabled={saving}>{saving ? 'Saving...' : 'Save service'}</button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.5 }}>
          {unit ? `${unit}. ` : ''}The next service date is counted from the day you pick{next ? ` (${formatDate(next)})` : ''}.
        </div>
        <label>
          <span style={LABEL}>Date serviced</span>
          <input type="date" value={date} max={toYMD(new Date())} onChange={e => setDate(e.target.value)} style={FIELD} required />
        </label>
        <label>
          <span style={LABEL}>Notes (optional)</span>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} style={FIELD_TEXTAREA} placeholder="What was done" />
        </label>
        {error && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: RED }}>{error}</div>}
      </div>
    </Modal>
  )
}
