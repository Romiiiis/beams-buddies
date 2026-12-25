// What happens after a call or text: the enquiry is filed in Leads, the owner is told, and the customer gets a
// confirmation. Server only.
import type { SupabaseClient } from '@supabase/supabase-js'
import { APP_URL } from '@/lib/brand'
import { pushConfig, sendPush, type PushMessage } from '@/lib/push-server'
import { sendSms } from '@/lib/receptionist/sms'
import { isAuMobile, showPhone, toE164 } from '@/lib/receptionist/phone'
import { spokenTime } from '@/lib/receptionist/calendar'
import { ACTIONABLE, plain, type Outcome } from '@/lib/receptionist/settings'
import type { BusinessContext } from '@/lib/receptionist/server'

export type Enquiry = {
  outcome: Outcome
  name?: string
  phone?: string
  address?: string
  suburb?: string
  jobType?: string
  summary?: string
  preferredDate?: string
  preferredTime?: string
  /** The voice receptionist handed the caller to the owner’s phone */
  putThrough?: boolean
}

export type Conversation = {
  id: string
  channel: 'call' | 'text'
  caller_number: string
  lead_id: string | null
  visit_id: string | null
}

const JOB_TYPES = ['installation', 'service', 'repair', 'quote', 'site_visit']
const UNKNOWN_NAME: Record<Conversation['channel'], string> = { call: 'Unknown caller', text: 'Text enquiry' }
// A lead only moves forward; a later message never turns a booking back into a question
const RANK: Record<string, number> = { incomplete: 1, maybe: 2, pending: 3, booked: 4, converted: 5 }

const statusFor = (outcome: Outcome) => (outcome === 'booked' ? 'booked' : outcome === 'enquiry' ? 'maybe' : outcome === 'incomplete' ? 'incomplete' : 'pending')

/** A day in the past is almost always the wrong year heard or guessed: move it to the next time that day comes round. */
export function futureDate(value: unknown, today: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? '').trim())
  if (!m) return null
  const [, , mm, dd] = m
  const valid = (y: number) => {
    const d = new Date(Date.UTC(y, +mm - 1, +dd))
    return d.getUTCMonth() === +mm - 1 ? `${y}-${mm}-${dd}` : null
  }
  const given = valid(+m[1])
  if (given && given >= today && +m[1] <= +today.slice(0, 4) + 1) return given
  const year = +today.slice(0, 4)
  const thisYear = valid(year)
  return thisYear && thisYear >= today ? thisYear : valid(year + 1)
}

export const clockTime = (value: unknown): string | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim())
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

function fieldsOf(e: Enquiry, convo: Conversation, today: string) {
  const phone = toE164(e.phone) ? showPhone(e.phone) : convo.caller_number ? showPhone(convo.caller_number) : ''
  const out: Record<string, string> = {}
  const set = (key: string, value: string | null | undefined) => {
    if (value) out[key] = value
  }
  set('customer_name', plain(e.name, 120))
  set('phone_number', phone)
  set('address', plain(e.address, 200))
  set('suburb', plain(e.suburb, 80))
  set('job_type', JOB_TYPES.includes(String(e.jobType)) ? String(e.jobType) : null)
  set('issue_summary', plain(e.summary, 1000))
  set('preferred_date', futureDate(e.preferredDate, today))
  set('preferred_start_time', clockTime(e.preferredTime))
  return out
}

function whenWords(lead: Record<string, unknown>) {
  const date = String(lead.preferred_date || '')
  if (!date) return ''
  const day = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date.slice(0, 10)}T00:00:00Z`)).replace(',', '')
  const time = String(lead.preferred_start_time || '').slice(0, 5)
  return time ? `${day} ${time}` : day
}

export function ownerText(outcome: Outcome, lead: Record<string, unknown>, bookedFor: string | null, putThrough = false): string {
  const who = [lead.customer_name, lead.phone_number].filter(Boolean).join(', ')
  const where = [lead.address, lead.suburb].filter(Boolean).join(', ')
  const what = plain(lead.issue_summary, 200)
  const wants = whenWords(lead)
  const head =
    outcome === 'urgent' ? (putThrough ? 'Urgent call put through to you, ring back if you missed it' : 'URGENT, call back now') : outcome === 'booked' ? 'New booking' : outcome === 'quote_request' ? 'Quote needed' : outcome === 'booking_request' ? 'Booking request, please confirm' : 'Call back needed'
  return [
    `${head}: ${who}.`,
    bookedFor ? `Booked ${bookedFor}.` : wants ? `Wants ${wants}.` : '',
    what ? `${what}${/[.!?]$/.test(what) ? '' : '.'}` : '',
    where ? `${where}.` : '',
    `${APP_URL}/dashboard/leads?open=${lead.id}`,
  ]
    .filter(Boolean)
    .join(' ')
}

export function customerText(outcome: Outcome, business: string, name: string, bookedFor: string | null, wants: string): string {
  const first = name && !Object.values(UNKNOWN_NAME).includes(name) ? name.split(/\s+/)[0] : 'there'
  const from = business || 'us'
  if (outcome === 'booked' && bookedFor) return `Hi ${first}, you're booked with ${from} on ${bookedFor}. Need to change it? Just reply to this text.`
  if (outcome === 'urgent') return `Hi ${first}, it's ${from}. We've marked this as urgent and will call you as soon as we can. If anyone is in danger, call 000.`
  if (outcome === 'quote_request') return `Hi ${first}, thanks for calling ${from}. We'll be in touch with your quote. Reply to this text if you want to add anything.`
  if (outcome === 'booking_request') return `Hi ${first}, thanks for calling ${from}. We've noted you'd like ${wants || 'a visit'} and will be in touch to confirm the time.`
  return `Hi ${first}, thanks for calling ${from}. Someone will be in touch soon.`
}

export async function notifyBusiness(db: SupabaseClient, businessId: string, message: PushMessage) {
  try {
    const config = await pushConfig(db)
    if (!config) return
    const { data: devices } = await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('business_id', businessId)
    await sendPush(db, config, devices || [], message)
  } catch (error) {
    console.error('receptionist: notification failed', error)
  }
}

async function alert(db: SupabaseClient, ctx: BusinessContext, convo: Conversation, outcome: Outcome, lead: Record<string, unknown>, how: { inserted: boolean; putThrough?: boolean }) {
  const s = ctx.settings
  const tz = ctx.business.timezone
  let bookedFor: string | null = null
  if (outcome === 'booked' && lead.visit_id) {
    const { data: visit } = await db.from('job_visits').select('start_at').eq('id', lead.visit_id as string).maybeSingle()
    if (visit?.start_at) bookedFor = spokenTime(Date.parse(visit.start_at as string), tz)
  }

  // A new "to call back" enquiry already sends a phone notification from the database itself
  if (!how.inserted || lead.status !== 'pending') {
    const title = outcome === 'urgent' ? `Urgent: call ${lead.customer_name}` : outcome === 'booked' ? `${lead.customer_name} is booked in` : `New enquiry from ${lead.customer_name}`
    await notifyBusiness(db, ctx.id, { title, body: bookedFor || plain(lead.issue_summary, 120) || 'Open Leads', url: `/dashboard/leads?open=${lead.id}`, tag: `lead:${lead.id}` })
  }

  const from = ctx.number || ''
  if (s.sms_owner && s.owner_mobile && from) await sendSms(db, ctx.id, from, s.owner_mobile, ownerText(outcome, lead, bookedFor, how.putThrough))

  // Someone texting already has their answer in the conversation
  const caller = toE164(convo.caller_number)
  const phone = toE164(lead.phone_number) ?? caller
  if (convo.channel === 'call' && s.sms_customer && from && phone && isAuMobile(phone) && phone !== s.owner_mobile && phone !== from) {
    await sendSms(db, ctx.id, from, phone, customerText(outcome, ctx.business.name, String(lead.customer_name || ''), bookedFor, whenWords(lead)))
  }
}

/**
 * Creates or updates the one lead that belongs to this conversation. Returns its id. Texts and notifications can be
 * handed to `later` so a live phone call is not kept waiting for them.
 */
export async function recordEnquiry(
  db: SupabaseClient,
  ctx: BusinessContext,
  convo: Conversation,
  e: Enquiry,
  today: string,
  later?: (task: () => Promise<void>) => void,
): Promise<string | null> {
  const tell = async (outcome: Outcome, lead: Record<string, unknown>, inserted: boolean) => {
    const task = () => alert(db, ctx, convo, outcome, lead, { inserted, putThrough: e.putThrough })
    if (later) later(task)
    else await task()
  }
  const existing = convo.lead_id
    ? (await db.from('leads').select('id, customer_name, phone_number, address, suburb, job_type, issue_summary, preferred_date, preferred_start_time, status, urgent, visit_id').eq('id', convo.lead_id).eq('business_id', ctx.id).maybeSingle()).data
    : null

  if (e.outcome === 'wrong_number' || e.outcome === 'spam') {
    if (existing && existing.status !== 'converted' && existing.status !== 'booked') {
      await db.from('leads').update({ status: 'wrong_number' }).eq('id', existing.id)
    }
    return existing?.id ?? null
  }

  const fields = fieldsOf(e, convo, today)
  const outcome: Outcome = convo.visit_id ? 'booked' : e.outcome
  const wantsStatus = statusFor(outcome)
  const urgent = e.outcome === 'urgent'

  if (existing) {
    const status = (RANK[existing.status as string] ?? 0) >= RANK[wantsStatus] ? (existing.status as string) : wantsStatus
    const patch = { ...fields, status, urgent: existing.urgent || urgent, ...(convo.visit_id ? { visit_id: convo.visit_id } : {}) }
    const { error } = await db.from('leads').update(patch).eq('id', existing.id)
    if (error) throw new Error(`lead update failed: ${error.message}`)
    const lead = { ...existing, ...patch }
    const movedUp = RANK[status] >= RANK.pending && (RANK[existing.status as string] ?? 0) < RANK.pending
    const nowBooked = status === 'booked' && existing.status !== 'booked'
    const nowUrgent = urgent && !existing.urgent
    if (movedUp || nowBooked || nowUrgent) {
      await tell(nowUrgent ? 'urgent' : status === 'booked' ? 'booked' : outcome, lead, false)
    }
    return existing.id as string
  }

  const row = {
    customer_name: UNKNOWN_NAME[convo.channel],
    ...fields,
    business_id: ctx.id,
    status: wantsStatus,
    urgent,
    source: convo.channel === 'call' ? 'receptionist_call' : 'receptionist_text',
    visit_id: convo.visit_id,
  }
  const { data, error } = await db.from('leads').insert(row).select('id').single()
  if (error || !data) throw new Error(`lead insert failed: ${error?.message}`)
  if (ACTIONABLE.includes(outcome)) await tell(outcome, { ...row, id: data.id }, true)
  return data.id as string
}
