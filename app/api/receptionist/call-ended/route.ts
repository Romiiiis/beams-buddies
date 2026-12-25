// After each call the voice service sends the transcript and what it took from it. We file the enquiry in Leads,
// tell the owner and confirm to the caller. It may send the same call again, so each call is only handled once.
import { after } from 'next/server'
import { businessForNumber, json, loadBusiness, serviceClient } from '@/lib/receptionist/server'
import { retellKey, validRetellSignature } from '@/lib/receptionist/retell'
import { callConversation } from '@/lib/receptionist/conversation'
import { recordEnquiry } from '@/lib/receptionist/actions'
import { nowIn } from '@/lib/receptionist/prompt'
import { OUTCOMES, plain, type Outcome } from '@/lib/receptionist/settings'

export const maxDuration = 60

type Turn = { role?: string; content?: string }
type Call = {
  call_id?: string
  call_type?: string
  from_number?: string
  to_number?: string
  start_timestamp?: number
  end_timestamp?: number
  duration_ms?: number
  transcript?: string
  transcript_object?: Turn[]
  recording_url?: string
  disconnection_reason?: string
  metadata?: { business_id?: string }
  call_analysis?: { call_summary?: string; custom_analysis_data?: Record<string, unknown> }
}

export async function POST(request: Request) {
  const key = retellKey()
  const db = serviceClient()
  if (!key || !db) return json({ error: 'not_configured' }, 503)
  const raw = await request.text()
  if (!validRetellSignature(raw, request.headers.get('x-retell-signature'), key)) return json({ error: 'unauthorized' }, 401)

  let payload: { event?: string; call?: Call }
  try {
    payload = JSON.parse(raw)
  } catch {
    return json({ error: 'bad_request' }, 400)
  }
  const call = payload.call
  if (payload.event !== 'call_analyzed' || !call?.call_id) return json({ ignored: true })

  // The call has already happened, so it is filed even if the business has since switched the receptionist off
  const ctx = call.metadata?.business_id ? await loadBusiness(db, call.metadata.business_id) : await businessForNumber(db, call.to_number)
  if (!ctx) return json({ ignored: true })

  const convo = await callConversation(db, ctx, call.call_id, call.from_number ?? '', call.start_timestamp)
  const { data: claimed } = await db
    .from('receptionist_calls')
    .update({ processed_at: new Date().toISOString() })
    .eq('id', convo.id)
    .is('processed_at', null)
    .select('details')
    .maybeSingle()
  if (!claimed) return json({ ignored: true, reason: 'already handled' })

  try {
    const analysis = call.call_analysis ?? {}
    const data = analysis.custom_analysis_data ?? {}
    const booked = (claimed.details ?? {}) as Record<string, string>
    const spoke = (call.transcript_object ?? []).some(t => t.role === 'user' && String(t.content ?? '').trim())

    let outcome = (OUTCOMES as readonly string[]).includes(String(data.outcome)) ? (data.outcome as Outcome) : 'incomplete'
    // Only a real calendar booking counts as booked
    if (convo.visit_id) outcome = 'booked'
    else if (outcome === 'booked') outcome = 'booking_request'

    const summary = plain(analysis.call_summary, 1000)
    const pick = (a: unknown, b?: string) => plain(a, 1000) || b || ''
    const worthKeeping = !!convo.lead_id || spoke || outcome !== 'incomplete'
    const leadId = worthKeeping
      ? await recordEnquiry(
          db,
          ctx,
          convo,
          {
            outcome,
            name: pick(data.customer_name, booked.name),
            phone: pick(data.phone_number, booked.phone),
            address: pick(data.address, booked.address),
            suburb: pick(data.suburb, booked.suburb),
            jobType: pick(data.job_type, booked.jobType),
            summary: pick(data.issue_summary, booked.job || summary),
            // A booked time is already on the lead; do not overwrite it with what was guessed from the words
            preferredDate: convo.visit_id ? undefined : pick(data.preferred_date),
            preferredTime: convo.visit_id ? undefined : pick(data.preferred_time),
            putThrough: call.disconnection_reason === 'call_transfer',
            passOn: pick(data.pass_on),
          },
          nowIn(ctx.business.timezone).date,
          task => after(task),
        )
      : null

    const duration = call.duration_ms ?? (call.end_timestamp && call.start_timestamp ? call.end_timestamp - call.start_timestamp : null)
    const { error } = await db
      .from('receptionist_calls')
      .update({
        ended_at: call.end_timestamp ? new Date(call.end_timestamp).toISOString() : new Date().toISOString(),
        duration_seconds: duration ? Math.round(duration / 1000) : null,
        outcome,
        summary,
        transcript: String(call.transcript ?? '').slice(0, 30000),
        recording_url: /^https:\/\//.test(String(call.recording_url ?? '')) ? call.recording_url : '',
        lead_id: leadId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', convo.id)
    if (error) console.error('receptionist: could not save the call', error)
    return json({ ok: true, lead: leadId })
  } catch (error) {
    console.error('receptionist: call handling failed', error)
    // Let the voice service send it again
    await db.from('receptionist_calls').update({ processed_at: null }).eq('id', convo.id)
    return json({ error: 'failed' }, 500)
  }
}
