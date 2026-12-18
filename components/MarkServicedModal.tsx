'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BTN, FIELD, FIELD_TEXTAREA, LABEL, Modal, RED, TEAL, TEXT2, TEXT3 } from '@/components/forms'
import { formatDate, parseDateLocal, toYMD } from '@/lib/service'
import { supabase } from '@/lib/supabase'

/**
 * Records a service done without a calendar visit. The database then moves the job's next service date on.
 * (A service visit marked Completed on the Calendar records itself.)
 */
export function MarkServicedModal({
  job,
  record,
  onClose,
  onSaved,
}: {
  job: { id: string; customer_id?: string | null; brand?: string | null; model?: string | null }
  /** Given when an earlier service is being changed instead of a new one recorded */
  record?: { id: string; service_date: string; notes?: string | null }
  onClose: () => void
  onSaved: (nextServiceDate: string | null) => void
}) {
  const [date, setDate] = useState(() => (record ? String(record.service_date).slice(0, 10) : toYMD(new Date())))
  const [notes, setNotes] = useState(record?.notes || '')
  const router = useRouter()
  const [invoiceAfter, setInvoiceAfter] = useState(false)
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
    const { error: insertError } = record
      ? await supabase.from('service_records').update({ service_date: date, notes: notes.trim() || null }).eq('id', record.id)
      : await supabase.from('service_records').insert({ job_id: job.id, service_date: date, service_type: 'service', notes: notes.trim() || null })
    if (insertError) {
      setSaving(false)
      setError('That could not be saved. Please try again.')
      return
    }
    const { data } = await supabase.from('jobs').select('next_service_date').eq('id', job.id).single()
    onSaved(data?.next_service_date ?? null)
    // Straight on to a new invoice for this customer and job, if asked
    if (invoiceAfter && !record && job.customer_id) router.push(`/dashboard/invoices?new=1&customer_id=${job.customer_id}&job_id=${job.id}`)
  }

  const next = parseDateLocal(date)

  return (
    <Modal
      title={record ? 'Edit service' : 'Mark serviced'}
      onClose={onClose}
      onSubmit={save}
      busy={saving}
      size="sm"
      layer={450}
      compact
      footer={
        <>
          <button type="button" style={BTN.secondary} onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" style={{ ...BTN.primary, ...(saving ? BTN.disabled : {}) }} disabled={saving}>{saving ? 'Saving...' : record ? 'Save changes' : 'Save service'}</button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.5 }}>
          {unit ? `${unit}. ` : ''}The next service date is counted from the day you pick{next ? ` (${formatDate(next)})` : ''}.
        </div>
        <label>
          <span style={LABEL}>Date serviced</span>
          <input type="date" className="jb-date" value={date} max={toYMD(new Date())} onChange={e => setDate(e.target.value)} style={FIELD} required />
        </label>
        <label>
          <span style={LABEL}>Notes (optional)</span>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} style={FIELD_TEXTAREA} placeholder="What was done" />
        </label>
        {!record && job.customer_id && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600, color: TEXT2, cursor: 'pointer' }}>
            <input type="checkbox" checked={invoiceAfter} onChange={e => setInvoiceAfter(e.target.checked)} style={{ width: 18, height: 18, accentColor: TEAL, margin: 0 }} />
            Create an invoice for this service
          </label>
        )}
        {error && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: RED }}>{error}</div>}
      </div>
    </Modal>
  )
}
