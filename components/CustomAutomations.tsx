'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { CUSTOM_LIMITS, CUSTOM_TRIGGERS, customWhen, type CustomTrigger } from '@/lib/custom-automation'
import { EMAIL_STYLE, customContent } from '@/lib/automation-email'
import type { EmailSender } from '@/lib/email-theme'
import { renderEmail } from '@/lib/email-theme'
import { Select } from '@/components/Select'
import { BTN, FIELD, FIELD_TEXTAREA, FONT, LABEL, RED, TEAL, TEXT, TEXT3, WHITE } from '@/components/forms'

// Custom automations: time-based emails a business writes itself. They sit at the bottom of the Automations list on the
// Marketing page, and the daily sender (app/api/cron/automations) picks the switched-on ones up with the built-in ones.

export type CustomRow = { id: string; name: string; trigger: CustomTrigger; days: number; subject: string; body: string; enabled: boolean }
export type CustomDraft = { id?: string; name: string; trigger: CustomTrigger; days: string; subject: string; body: string }
export const EMPTY_CUSTOM: CustomDraft = { name: '', trigger: 'job_done', days: '7', subject: '', body: '' }
export const customKey = (id: string) => `custom:${id}`
export const rowToDraft = (r: CustomRow): CustomDraft => ({ id: r.id, name: r.name, trigger: r.trigger, days: String(r.days), subject: r.subject, body: r.body })

export function useCustomAutomations(bizId: string) {
  const [rows, setRows] = useState<CustomRow[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data } = await supabase.from('custom_automations').select('id, name, trigger, days, subject, body, enabled').order('created_at')
    setRows((data || []) as CustomRow[])
  }, [])
  useEffect(() => { load() }, [load])

  async function save(d: CustomDraft): Promise<string | null> {
    const days = Math.round(Number(d.days))
    if (!bizId || !d.name.trim() || !d.subject.trim() || !d.body.trim() || !(days >= 1 && days <= 365)) return null
    setSaving(true); setError('')
    const payload = { name: d.name.trim(), trigger: d.trigger, days, subject: d.subject.trim(), body: d.body.trim(), updated_at: new Date().toISOString() }
    const res = d.id
      ? await supabase.from('custom_automations').update(payload).eq('id', d.id).select('id').single()
      : await supabase.from('custom_automations').insert({ ...payload, business_id: bizId, enabled: false }).select('id').single()
    setSaving(false)
    if (res.error || !res.data) { setError('Could not save. Please try again.'); return null }
    await load()
    return (res.data as { id: string }).id
  }

  async function toggle(r: CustomRow) {
    setRows(prev => prev.map(x => (x.id === r.id ? { ...x, enabled: !r.enabled } : x)))
    const { error: e } = await supabase.from('custom_automations').update({ enabled: !r.enabled, updated_at: new Date().toISOString() }).eq('id', r.id)
    if (e) await load()
  }

  async function remove(id: string) {
    setSaving(true); setError('')
    const { error: e } = await supabase.from('custom_automations').delete().eq('id', id)
    setSaving(false)
    if (e) { setError('Could not delete. Please try again.'); return false }
    await load()
    return true
  }

  return { rows, saving, error, save, toggle, remove, setError }
}

export function CustomSwitch({ on, onChange, label, disabled }: { on: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      onClick={e => { e.stopPropagation(); onChange() }}
      style={{ width: 44, height: 26, borderRadius: 13, border: 'none', padding: 3, background: on ? TEAL : '#CBD5E1', cursor: disabled ? 'not-allowed' : 'pointer', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start', flexShrink: 0 }}>
      <span style={{ width: 20, height: 20, borderRadius: 10, background: WHITE, display: 'block' }} />
    </button>
  )
}

/** The form for one custom automation (new or existing), with a live preview of the email. */
export function CustomPanel({ draft, setDraft, onSave, onDelete, onCancel, saving, error, sender, isMobile, allowed }: {
  draft: CustomDraft; setDraft: (d: CustomDraft) => void; onSave: () => void; onDelete?: () => void; onCancel: () => void
  saving: boolean; error: string; sender: EmailSender; isMobile: boolean; allowed: boolean
}) {
  const [tab, setTab] = useState<'preview' | 'edit'>(draft.id ? 'preview' : 'edit')
  useEffect(() => { setTab(draft.id ? 'preview' : 'edit') }, [draft.id])
  const days = Math.round(Number(draft.days))
  const valid = !!(draft.name.trim() && draft.subject.trim() && draft.body.trim() && days >= 1 && days <= 365)
  const trig = CUSTOM_TRIGGERS.find(t => t.id === draft.trigger)
  const doc = useMemo(
    () => renderEmail(EMAIL_STYLE, { ...customContent({ first_name: 'Sophie' }, { subject: draft.subject || 'Your subject line', body: draft.body || 'Your message appears here.' }, sender), unsubscribeUrl: '#' }, sender),
    [draft.subject, draft.body, sender],
  )
  const hint: React.CSSProperties = { marginTop: 6, fontSize: 12, color: TEXT3, lineHeight: 1.5 }
  return (
    <div style={{ display: 'grid', gap: 14, fontFamily: FONT }}>
      {!isMobile && <div style={{ fontSize: 17, fontWeight: 900, color: TEXT, letterSpacing: '-0.035em' }}>{draft.id ? 'Edit custom automation' : 'New custom automation'}</div>}
      {!allowed && <div style={{ fontSize: 13, color: RED }}>Custom automations are not part of your current plan.</div>}
      <div style={{ border: '1px solid #E8EDF2', borderRadius: 12, background: WHITE, overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: 8, padding: '11px 14px', fontSize: 13, color: '#1F2937' }}>
          <span style={{ width: 44, color: TEXT3, fontWeight: 600, flexShrink: 0 }}>Send</span>
          <span style={{ fontWeight: 700 }}>{days >= 1 && trig ? customWhen(draft.trigger, days) : 'Set the days below'}</span>
        </div>
      </div>
      <div role="tablist" aria-label="Email view" style={{ display: 'flex', gap: 4, padding: 4, background: '#EEF1F5', borderRadius: 14 }}>
        {([['preview', 'Preview'], ['edit', 'Wording']] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            style={{ flex: 1, height: 36, border: 'none', borderRadius: 10, background: tab === k ? WHITE : 'transparent', color: tab === k ? TEXT : TEXT3, fontFamily: FONT, fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>{label}</button>
        ))}
      </div>
      {tab === 'edit' ? (
        <div style={{ display: 'grid', gap: 14 }}>
      <div>
        <label style={LABEL} htmlFor="ca-name">Name</label>
        <input id="ca-name" style={FIELD} value={draft.name} maxLength={CUSTOM_LIMITS.name} placeholder="For example: Thank you after the job" onChange={e => setDraft({ ...draft, name: e.target.value })} />
      </div>
      <div>
        <label style={LABEL} htmlFor="ca-when">When it sends</label>
        <Select id="ca-when" value={draft.trigger} onChange={e => setDraft({ ...draft, trigger: e.target.value as CustomTrigger })} style={{ width: '100%' }}
          options={CUSTOM_TRIGGERS.map(t => ({ value: t.id, label: t.label }))} />
        {trig && <div style={hint}>{trig.hint}</div>}
      </div>
      <div>
        <label style={LABEL} htmlFor="ca-days">Number of days</label>
        <input id="ca-days" style={{ ...FIELD, maxWidth: 140 }} type="number" min={1} max={365} inputMode="numeric" value={draft.days} onChange={e => setDraft({ ...draft, days: e.target.value })} />
        {trig && <div style={hint}>Sends {days >= 1 ? customWhen(draft.trigger, days) : trig.after}.</div>}
      </div>
      <div>
        <label style={LABEL} htmlFor="ca-subject">Subject line</label>
        <input id="ca-subject" style={FIELD} value={draft.subject} maxLength={CUSTOM_LIMITS.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} />
      </div>
      <div>
        <label style={LABEL} htmlFor="ca-body">Message</label>
        <textarea id="ca-body" style={{ ...FIELD_TEXTAREA, minHeight: 150 }} value={draft.body} maxLength={CUSTOM_LIMITS.body} onChange={e => setDraft({ ...draft, body: e.target.value })} />
        <div style={hint}>Type {'{first}'} for the customer&apos;s first name, {'{business}'} for your business name and {'{phone}'} for your phone number. Leave a blank line between paragraphs.</div>
      </div>
        </div>
      ) : (
        <div style={{ border: '1px solid #E8EDF2', borderRadius: 12, overflow: 'hidden' }}>
          <div style={{ padding: '8px 12px', fontSize: 12, color: '#1F2937', borderBottom: '1px solid #E8EDF2', overflowWrap: 'anywhere' }}><span style={{ color: TEXT3 }}>Subject </span><b>{(draft.subject || 'Your subject line').replace(/\{first\}/gi, 'Sophie').replace(/\{business\}/gi, sender.name || 'your business').replace(/\{phone\}/gi, sender.phone || '')}</b></div>
          <iframe title="Custom email preview" srcDoc={doc} sandbox="" style={{ width: '100%', height: isMobile ? 460 : 620, border: 'none', display: 'block', background: '#F4F6F8' }} />
        </div>
      )}
      {error && <div style={{ fontSize: 13, color: RED }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={onSave} disabled={saving || !valid || !allowed} style={{ ...BTN.primary, flex: 1, minWidth: 120, ...(saving || !valid || !allowed ? BTN.disabled : {}) }}>{saving ? 'Saving...' : 'Save'}</button>
        <button type="button" onClick={onCancel} disabled={saving} style={BTN.secondary}>Cancel</button>
        {onDelete && <button type="button" onClick={onDelete} disabled={saving} style={{ ...BTN.secondary, color: RED }}>Delete</button>}
      </div>
    </div>
  )
}
