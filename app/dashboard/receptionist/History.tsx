'use client'

// Every call and text the receptionist handled, with what was said.
import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { BTN, BTN_SM, ConfirmDialog, FormError, LINE, TEAL, TEXT, TEXT3, WHITE } from '@/components/forms'
import { Status, type StatusTone } from '@/components/Status'
import { OUTCOME_LABEL, type Outcome } from '@/lib/receptionist/settings'
import { showPhone } from '@/lib/receptionist/phone'
import { Card } from './parts'

type Row = {
  id: string
  channel: 'call' | 'text'
  caller_number: string
  started_at: string
  duration_seconds: number | null
  outcome: Outcome | null
  summary: string
  transcript: string
  messages: { role: string; text: string }[] | null
  recording_url: string
  lead_id: string | null
}

const TONE: Record<Outcome, StatusTone> = {
  booked: 'success', booking_request: 'warn', quote_request: 'warn', callback: 'warn', urgent: 'danger',
  enquiry: 'neutral', incomplete: 'neutral', wrong_number: 'muted', spam: 'muted',
}

const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const length = (seconds: number) => (seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`)

export function History({ businessId }: { businessId: string }) {
  const router = useRouter()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [removing, setRemoving] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('receptionist_calls')
      .select('id, channel, caller_number, started_at, duration_seconds, outcome, summary, transcript, messages, recording_url, lead_id')
      .eq('business_id', businessId)
      .order('updated_at', { ascending: false })
      .limit(50)
    if (error) setError('Could not load your calls. Refresh to try again.')
    setRows((data as Row[] | null) ?? [])
  }, [businessId])

  useEffect(() => { load() }, [load])

  async function removeRow() {
    if (!removing) return
    setBusy(true)
    const { error } = await supabase.from('receptionist_calls').delete().eq('id', removing.id)
    setBusy(false)
    if (error) return setError('Could not delete that. Try again.')
    setRemoving(null)
    load()
  }

  return (
    <div style={{ maxWidth: 820, width: '100%', margin: '0 auto' }}>
      <Card title="Calls and texts" hint="The newest 50. Deleting one removes what was said, not the lead it made.">
        {error && <FormError message={error} />}
        {rows === null && <div style={{ fontSize: 13, color: TEXT3 }}>Loading...</div>}
        {rows?.length === 0 && !error && <div style={{ fontSize: 13, lineHeight: 1.6, color: TEXT3 }}>Nothing yet. Calls and texts to your receptionist number will appear here.</div>}
        {!!rows?.length && (
          <div style={{ margin: -18 }}>
            {rows.map((r, i) => {
              const shown = open === r.id
              return (
                <div key={r.id} style={{ borderTop: i ? `1px solid ${LINE}` : 'none' }}>
                  <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : r.id)} style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: shown ? '#F7FCFB' : WHITE, padding: '12px 18px', cursor: 'pointer' }}>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: TEXT, overflowWrap: 'anywhere' }}>{r.caller_number ? showPhone(r.caller_number) : 'Private number'}</span>
                      <Status label={r.outcome ? OUTCOME_LABEL[r.outcome] : r.channel === 'text' ? 'Texting' : 'In progress'} tone={r.outcome ? TONE[r.outcome] : 'muted'} size={12} />
                    </span>
                    <span style={{ display: 'block', marginTop: 3, fontSize: 12, color: TEXT3 }}>
                      {r.channel === 'call' ? 'Call' : 'Text'} · {when(r.started_at)}{r.duration_seconds ? ` · ${length(r.duration_seconds)}` : ''}
                    </span>
                    {r.summary && <span style={{ display: 'block', marginTop: 5, fontSize: 13, lineHeight: 1.5, color: TEXT, overflowWrap: 'anywhere' }}>{r.summary}</span>}
                  </button>
                  {shown && (
                    <div style={{ padding: '4px 18px 14px', background: '#F7FCFB', display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {r.recording_url && <audio controls preload="none" src={r.recording_url} style={{ width: '100%' }} />}
                      {r.channel === 'text'
                        ? (r.messages ?? []).map((m, n) => (
                          <div key={n} style={{ alignSelf: m.role === 'user' ? 'flex-start' : 'flex-end', maxWidth: '85%', padding: '8px 12px', borderRadius: 12, fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: m.role === 'user' ? '#EDF1F5' : TEAL, color: m.role === 'user' ? TEXT : WHITE }}>{m.text}</div>
                        ))
                        : r.transcript
                          ? <div style={{ fontSize: 13, lineHeight: 1.6, color: TEXT, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.transcript}</div>
                          : <div style={{ fontSize: 13, color: TEXT3 }}>No words were recorded.</div>}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {r.lead_id && <button type="button" onClick={() => router.push(`/dashboard/leads?open=${r.lead_id}`)} style={{ ...BTN.primary, ...BTN_SM }}>Open lead</button>}
                        <button type="button" onClick={() => setRemoving(r)} style={{ ...BTN.danger, ...BTN_SM }}>Delete</button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Card>
      {removing && (
        <ConfirmDialog
          title="Delete this record?"
          message="The words and the recording link are removed for good. The lead stays."
          busy={busy}
          busyLabel="Deleting..."
          onConfirm={removeRow}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  )
}
