// The record of one call or text thread, and the calendar actions the receptionist can take during it.
// Used by phone calls, text messages and the test chat, so all three behave the same. Server only.
import type { SupabaseClient } from '@supabase/supabase-js'
import { bookSlot, freeSlots, offer, slotDate, slotTime, spokenTime } from '@/lib/receptionist/calendar'
import { recordEnquiry, type Conversation } from '@/lib/receptionist/actions'
import { toE164 } from '@/lib/receptionist/phone'
import { nowIn } from '@/lib/receptionist/prompt'
import { plain } from '@/lib/receptionist/settings'
import type { BusinessContext } from '@/lib/receptionist/server'

export const CONVERSATION_COLUMNS = 'id, channel, caller_number, lead_id, visit_id'

/** The row for a phone call, made the first time anything needs it. */
export async function callConversation(db: SupabaseClient, ctx: BusinessContext, callId: string, from: string, startedAt?: number): Promise<Conversation> {
  const read = () => db.from('receptionist_calls').select(CONVERSATION_COLUMNS).eq('retell_call_id', callId).eq('business_id', ctx.id).maybeSingle()
  const found = await read()
  if (found.data) return found.data as Conversation
  const { data, error } = await db
    .from('receptionist_calls')
    .insert({ business_id: ctx.id, channel: 'call', retell_call_id: callId, caller_number: toE164(from) ?? '', ...(startedAt ? { started_at: new Date(startedAt).toISOString() } : {}) })
    .select(CONVERSATION_COLUMNS)
    .single()
  if (data) return data as Conversation
  // Two requests for the same call at once: the other one made it
  const again = await read()
  if (again.data) return again.data as Conversation
  throw new Error(`could not record the call: ${error?.message}`)
}

export type CalendarToolResult = { result: Record<string, unknown>; booked?: { visitId: string | null; when: string } }

/**
 * check_availability and book_appointment. With `dryRun` (the test chat) the calendar is only read: nothing is
 * booked, filed or sent.
 */
export async function calendarTool(
  db: SupabaseClient,
  ctx: BusinessContext,
  convo: Conversation | null,
  name: string,
  input: Record<string, unknown>,
  { dryRun = false, later }: { dryRun?: boolean; later?: (task: () => Promise<void>) => void } = {},
): Promise<CalendarToolResult> {
  const tz = ctx.business.timezone
  if (!ctx.settings.auto_book) return { result: { error: 'Booking into the calendar is switched off. Take their preferred day and time instead.' } }
  const date = String(input.date ?? '').trim()

  if (name === 'check_availability') {
    const choices = offer(await freeSlots(db, ctx.id, tz, ctx.settings), tz, date)
    return choices.length
      ? { result: { free_times: choices, note: 'Offer two or three of these. Only these times can be booked.' } }
      : { result: { free_times: [], note: 'No free times in the next three weeks. Take their preferred day and time and say someone will confirm.' } }
  }

  if (name !== 'book_appointment') return { result: { error: 'Unknown action.' } }
  const time = String(input.time ?? '').trim()
  const details = {
    name: plain(input.name, 120),
    phone: plain(input.phone, 40) || convo?.caller_number || '',
    address: plain(input.address, 200),
    suburb: plain(input.suburb, 80),
    job: plain(input.job, 200),
    jobType: plain(input.job_type, 20),
  }
  if (!details.name) return { result: { booked: false, note: 'Ask for their name first.' } }

  if (dryRun) {
    const slot = (await freeSlots(db, ctx.id, tz, ctx.settings)).find(s => slotDate(s, tz) === date && slotTime(s, tz) === time.padStart(5, '0'))
    if (!slot) return { result: { booked: false, note: 'That time is not free. Use check_availability and offer one of those.' } }
    const when = spokenTime(slot.startMs, tz)
    return { result: { booked: true, when }, booked: { visitId: null, when } }
  }

  if (!convo) return { result: { booked: false, note: 'Booking is not available on this call. Take their preferred time instead.' } }
  const made = await bookSlot(db, ctx.id, tz, ctx.settings, date, time, details)
  if (!made) return { result: { booked: false, note: 'That time has just gone. Use check_availability and offer another.' } }
  // Changed their mind during the conversation: the earlier booking is let go, never two
  const moved = !!convo.visit_id
  if (convo.visit_id) await db.from('job_visits').update({ status: 'cancelled' }).eq('id', convo.visit_id).eq('business_id', ctx.id)
  convo.visit_id = made.visitId
  const when = spokenTime(made.startMs, tz)
  // Shows as booked straight away in the history; a call's report replaces the summary when it ends
  await db
    .from('receptionist_calls')
    .update({ visit_id: made.visitId, details, outcome: 'booked', summary: `Booked ${details.job || 'a visit'} for ${when}.`, updated_at: new Date().toISOString() })
    .eq('id', convo.id)

  const leadId = await recordEnquiry(
    db,
    ctx,
    convo,
    { outcome: 'booked', name: details.name, phone: details.phone, address: details.address, suburb: details.suburb, jobType: details.jobType, summary: details.job, preferredDate: date, preferredTime: time, moved },
    nowIn(tz).date,
    later,
  )
  if (leadId && leadId !== convo.lead_id) {
    convo.lead_id = leadId
    await db.from('receptionist_calls').update({ lead_id: leadId }).eq('id', convo.id)
  }
  return { result: { booked: true, when, note: 'It is in the calendar. Confirm the day and time to them.' }, booked: { visitId: made.visitId, when } }
}
