'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { lockedMessage } from '@/lib/entitlements'
import { CUSTOM_LIMITS, CUSTOM_TRIGGERS, customWhen, type CustomTrigger } from '@/lib/custom-automation'
import { Select } from '@/components/Select'
import { BTN, ConfirmDialog, FIELD, FIELD_TEXTAREA, FONT, LABEL, LINE, Modal, RED, TEAL, TEXT, TEXT2, TEXT3, WHITE } from '@/components/forms'

// The "Custom automations" card on the Marketing page: time-based emails a business writes itself. The daily sender
// (app/api/cron/automations) picks the switched-on ones up next to the built-in automations.

type Row = { id: string; name: string; trigger: CustomTrigger; days: number; subject: string; body: string; enabled: boolean }
type Draft = { id?: string; name: string; trigger: CustomTrigger; days: string; subject: string; body: string }
const EMPTY: Draft = { name: '', trigger: 'job_done', days: '7', subject: '', body: '' }

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onChange}
      style={{ width: 44, height: 26, borderRadius: 13, border: 'none', padding: 3, background: on ? TEAL : '#CBD5E1', cursor: disabled ? 'not-allowed' : 'pointer', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start', flexShrink: 0 }}>
      <span style={{ width: 20, height: 20, borderRadius: 10, background: WHITE, display: 'block' }} />
    </button>
  )
}

export function CustomAutomations({ bizId, isMobile, card, cardTitle }: { bizId: string; isMobile: boolean; card: React.CSSProperties; cardTitle: React.CSSProperties }) {
  const { entitlements } = useBusinessData()
  const allowed = entitlements.has('custom_email_wording')
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<Row | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('custom_automations').select('id, name, trigger, days, subject, body, enabled').order('created_at')
    setRows((data || []) as Row[])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const days = Math.round(Number(draft?.days))
  const valid = !!draft && draft.name.trim() && draft.subject.trim() && draft.body.trim() && days >= 1 && days <= 365

  async function save() {
    if (!draft || !valid || !bizId) return
    setSaving(true); setError('')
    const payload = { name: draft.name.trim(), trigger: draft.trigger, days, subject: draft.subject.trim(), body: draft.body.trim(), updated_at: new Date().toISOString() }
    const { error: e } = draft.id
      ? await supabase.from('custom_automations').update(payload).eq('id', draft.id)
      : await supabase.from('custom_automations').insert({ ...payload, business_id: bizId, enabled: false })
    setSaving(false)
    if (e) { setError('Could not save. Please try again.'); return }
    setDraft(null)
    await load()
  }

  async function toggle(r: Row) {
    setRows(prev => prev.map(x => (x.id === r.id ? { ...x, enabled: !r.enabled } : x)))
    const { error: e } = await supabase.from('custom_automations').update({ enabled: !r.enabled, updated_at: new Date().toISOString() }).eq('id', r.id)
    if (e) await load()
  }

  async function remove() {
    if (!removing) return
    setSaving(true)
    await supabase.from('custom_automations').delete().eq('id', removing.id)
    setSaving(false); setRemoving(null)
    await load()
  }

  const trig = CUSTOM_TRIGGERS.find(t => t.id === draft?.trigger)
  const linkBtn: React.CSSProperties = { border: 'none', background: 'none', padding: 0, color: '#1F857C', fontWeight: 700, cursor: 'pointer', fontFamily: FONT, fontSize: 12 }

  return (
    <div style={card}>
      <div style={{ padding: '16px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', borderBottom: rows.length ? `1px solid ${LINE}` : 'none' }}>
        <div style={cardTitle}>Custom automations</div>
        <button type="button" disabled={!allowed || rows.length >= CUSTOM_LIMITS.maxPerBusiness} onClick={() => { setError(''); setDraft({ ...EMPTY }) }}
          style={{ ...BTN.primary, height: 38, padding: '0 16px', ...(!allowed || rows.length >= CUSTOM_LIMITS.maxPerBusiness ? BTN.disabled : {}) }}>Add custom automation</button>
      </div>
      {!allowed && <div style={{ padding: '0 18px 16px', fontSize: 13, color: TEXT3 }}>{lockedMessage('custom_email_wording')}</div>}
      {allowed && !loading && rows.length === 0 && <div style={{ padding: '0 18px 16px', fontSize: 13, color: TEXT3 }}>None yet. Add one to send your own email a set number of days after a job, a quote or a customer&apos;s last visit.</div>}
      {rows.map((r, i) => (
        <div key={r.id} style={{ borderTop: i ? `1px solid ${LINE}` : 'none', padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: TEXT, overflowWrap: 'anywhere' }}>{r.name}</div>
            <div style={{ fontSize: 12, color: TEXT3, marginTop: 2 }}>Sends {customWhen(r.trigger, r.days)}</div>
            <div style={{ display: 'flex', gap: 14, marginTop: 6 }}>
              <button type="button" style={linkBtn} onClick={() => { setError(''); setDraft({ id: r.id, name: r.name, trigger: r.trigger, days: String(r.days), subject: r.subject, body: r.body }) }}>Edit</button>
              <button type="button" style={{ ...linkBtn, color: RED }} onClick={() => setRemoving(r)}>Delete</button>
            </div>
          </div>
          <Switch on={r.enabled} onChange={() => toggle(r)} label={`${r.name} on or off`} disabled={!allowed} />
        </div>
      ))}

      {draft && (
        <Modal title={draft.id ? 'Edit custom automation' : 'Add custom automation'} onClose={() => setDraft(null)} busy={saving}
          footer={<>
            <button type="button" onClick={() => setDraft(null)} disabled={saving} style={BTN.secondary}>Cancel</button>
            <button type="button" onClick={save} disabled={saving || !valid} style={{ ...BTN.primary, ...(saving || !valid ? BTN.disabled : {}) }}>{saving ? 'Saving...' : 'Save'}</button>
          </>}>
          <div style={{ display: 'grid', gap: 14, fontFamily: FONT }}>
            <div>
              <label style={LABEL} htmlFor="ca-name">Name</label>
              <input id="ca-name" style={FIELD} value={draft.name} maxLength={CUSTOM_LIMITS.name} placeholder="For example: Thank you after the job" onChange={e => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div>
              <label style={LABEL} htmlFor="ca-when">When it sends</label>
              <Select id="ca-when" value={draft.trigger} onChange={e => setDraft({ ...draft, trigger: e.target.value as CustomTrigger })} style={{ width: '100%' }}
                options={CUSTOM_TRIGGERS.map(t => ({ value: t.id, label: t.label }))} />
              {trig && <div style={{ marginTop: 6, fontSize: 12, color: TEXT3 }}>{trig.hint}</div>}
            </div>
            <div>
              <label style={LABEL} htmlFor="ca-days">Number of days</label>
              <input id="ca-days" style={{ ...FIELD, maxWidth: 140 }} type="number" min={1} max={365} inputMode="numeric" value={draft.days} onChange={e => setDraft({ ...draft, days: e.target.value })} />
              {trig && <div style={{ marginTop: 6, fontSize: 12, color: TEXT3 }}>Sends {days >= 1 ? customWhen(draft.trigger, days) : trig.after}.</div>}
            </div>
            <div>
              <label style={LABEL} htmlFor="ca-subject">Subject line</label>
              <input id="ca-subject" style={FIELD} value={draft.subject} maxLength={CUSTOM_LIMITS.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} />
            </div>
            <div>
              <label style={LABEL} htmlFor="ca-body">Message</label>
              <textarea id="ca-body" style={{ ...FIELD_TEXTAREA, minHeight: 150 }} value={draft.body} maxLength={CUSTOM_LIMITS.body} onChange={e => setDraft({ ...draft, body: e.target.value })} />
              <div style={{ marginTop: 6, fontSize: 12, color: TEXT3 }}>Type {'{first}'} for the customer&apos;s first name, {'{business}'} for your business name and {'{phone}'} for your phone number. Leave a blank line between paragraphs.</div>
            </div>
            {error && <div style={{ fontSize: 13, color: RED }}>{error}</div>}
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmDialog title="Delete this automation?" message={`"${removing.name}" will stop sending. Emails it already sent are not affected.`} confirmLabel="Delete" busyLabel="Deleting..." busy={saving} onConfirm={remove} onCancel={() => setRemoving(null)} />
      )}
    </div>
  )
}
