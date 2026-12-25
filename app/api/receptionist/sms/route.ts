// A text to a receptionist number. Twilio calls this; we answer it in the background and send the reply.
import { after } from 'next/server'
import { APP_URL } from '@/lib/brand'
import { businessForNumber, canAnswer, json, serviceClient, type BusinessContext } from '@/lib/receptionist/server'
import { sendSms, validTwilioSignature } from '@/lib/receptionist/sms'
import { textReply, textReady, type Turn } from '@/lib/receptionist/text-agent'
import { calendarTool, CONVERSATION_COLUMNS } from '@/lib/receptionist/conversation'
import { bookedLead, forwardMessage, recordEnquiry, type Conversation } from '@/lib/receptionist/actions'
import { toE164 } from '@/lib/receptionist/phone'
import { nowIn } from '@/lib/receptionist/prompt'
import { OUTCOMES, plain, type Outcome } from '@/lib/receptionist/settings'
import type { SupabaseClient } from '@supabase/supabase-js'

export const maxDuration = 60

// Limits so that one number, or a flood of them, cannot run up a bill
const MESSAGES_PER_CONVERSATION = 25
const CONVERSATIONS_PER_DAY = 100
const THREAD_HOURS = 48

type Message = { role: 'user' | 'assistant'; text: string; at: string; id?: string }

const emptyReply = () => new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { headers: { 'Content-Type': 'text/xml' } })

export async function POST(request: Request) {
  const token = process.env.TWILIO_AUTH_TOKEN
  if (!token || !serviceClient()) return json({ error: 'not_configured' }, 503)
  const params = new URLSearchParams(await request.text())
  const signature = request.headers.get('x-twilio-signature')
  // Twilio signs the public address it was given, which a proxy can change
  if (![`${APP_URL}/api/receptionist/sms`, request.url].some(url => validTwilioSignature(url, params, signature, token))) return json({ error: 'unauthorized' }, 403)

  const from = toE164(params.get('From'))
  const to = params.get('To')
  const body = plain(params.get('Body'), 1600)
  const sid = params.get('MessageSid') || crypto.randomUUID()
  if (from && body && !/^(stop|stopall|unsubscribe)$/i.test(body)) after(() => answer(from, to, body, sid))
  return emptyReply()
}

async function thread(db: SupabaseClient, ctx: BusinessContext, from: string): Promise<(Conversation & { messages: Message[] }) | null> {
  const since = new Date(Date.now() - THREAD_HOURS * 3600000).toISOString()
  const { data: open } = await db
    .from('receptionist_calls')
    .select(`${CONVERSATION_COLUMNS}, messages`)
    .eq('business_id', ctx.id)
    .eq('channel', 'text')
    .eq('caller_number', from)
    .gte('updated_at', since)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (open) return open as unknown as Conversation & { messages: Message[] }
  const day = new Date(Date.now() - 86400000).toISOString()
  const { count } = await db.from('receptionist_calls').select('id', { count: 'exact', head: true }).eq('business_id', ctx.id).eq('channel', 'text').gte('started_at', day)
  if ((count ?? 0) >= CONVERSATIONS_PER_DAY) return null
  const { data } = await db.from('receptionist_calls').insert({ business_id: ctx.id, channel: 'text', caller_number: from }).select(`${CONVERSATION_COLUMNS}, messages`).single()
  return data as unknown as (Conversation & { messages: Message[] }) | null
}

async function answer(from: string, to: string | null, body: string, sid: string) {
  const db = serviceClient()!
  try {
    const ctx = await businessForNumber(db, to)
    if (!ctx?.number || !(await canAnswer(db, ctx))) return
    // The owner replying to an alert is not a customer, and two receptionists must never talk to each other
    if (from === ctx.settings.owner_mobile) return
    const { data: ours } = await db.from('receptionist_numbers').select('phone_number').eq('phone_number', from).maybeSingle()
    if (ours) return

    const open = await thread(db, ctx, from)
    if (!open || open.messages.filter(m => m.role === 'user').length >= MESSAGES_PER_CONVERSATION) return
    if (open.messages.some(m => m.id === sid)) return
    await db.rpc('receptionist_append_message', { p_id: open.id, p_message: { role: 'user', text: body, at: new Date().toISOString(), id: sid } })

    // Several texts sent in a row get one answer: wait a moment and let the newest one reply to them all
    await new Promise(resolve => setTimeout(resolve, Number(process.env.RECEPTIONIST_SMS_WAIT_MS ?? 4000)))
    const { data: latest } = await db.from('receptionist_calls').select(`${CONVERSATION_COLUMNS}, messages`).eq('id', open.id).single()
    if (!latest) return
    const convo = latest as unknown as Conversation & { messages: Message[] }
    if ([...convo.messages].reverse().find(m => m.role === 'user')?.id !== sid) return

    const today = nowIn(ctx.business.timezone).date
    // Looked up before answering: someone already booked in may be writing to change or cancel it
    const booked = await bookedLead(db, ctx, from)
    const save = async (outcome: Outcome, input: Record<string, unknown>) => {
      const leadId = await recordEnquiry(
        db,
        ctx,
        convo,
        {
          outcome,
          name: String(input.name ?? ''),
          phone: String(input.phone ?? ''),
          address: String(input.address ?? ''),
          suburb: String(input.suburb ?? ''),
          jobType: String(input.job_type ?? ''),
          summary: String(input.summary ?? ''),
          preferredDate: String(input.preferred_date ?? ''),
          preferredTime: String(input.preferred_time ?? ''),
          passOn: String(input.pass_on ?? ''),
        },
        today,
      )
      convo.lead_id = leadId
      await db.from('receptionist_calls').update({ lead_id: leadId, outcome: convo.visit_id ? 'booked' : outcome, summary: plain(input.summary, 1000) }).eq('id', convo.id)
    }

    let reply = ''
    try {
      if (!textReady()) throw new Error('no AI key')
      reply = await textReply({
        ctx,
        caller: from,
        history: convo.messages.map((m): Turn => ({ role: m.role, text: m.text })),
        runTool: async (name, input) => {
          if (name !== 'save_enquiry') return (await calendarTool(db, ctx, convo, name, input)).result
          const outcome = (OUTCOMES as readonly string[]).includes(String(input.outcome)) ? (input.outcome as Outcome) : 'enquiry'
          await save(outcome, input)
          return { saved: true }
        },
      })
    } catch (error) {
      // Nothing is lost if the AI is unavailable: the message goes to Leads for a person to answer
      console.error('receptionist: could not write a reply', error)
      await save('callback', { summary: `Texted: ${body}`, pass_on: body })
      return
    }
    if (booked && !convo.told) {
      // Everything sent since our last reply, so nothing is lost when several texts arrive together
      const ours = convo.messages.map(m => m.role).lastIndexOf('assistant')
      await forwardMessage(db, ctx, convo, booked, convo.messages.slice(ours + 1).map(m => m.text).join(' '))
    }
    if (!reply) return
    await db.rpc('receptionist_append_message', { p_id: convo.id, p_message: { role: 'assistant', text: reply, at: new Date().toISOString() } })
    await sendSms(db, ctx.id, ctx.number, from, reply)
  } catch (error) {
    console.error('receptionist: text handling failed', error)
  }
}
