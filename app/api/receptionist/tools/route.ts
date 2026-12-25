// The voice agent calls this in the middle of a call to look up free times or book one.
import { after } from 'next/server'
import { businessForNumber, canAnswer, json, loadBusiness, serviceClient } from '@/lib/receptionist/server'
import { retellKey, validRetellSignature } from '@/lib/receptionist/retell'
import { calendarTool, callConversation } from '@/lib/receptionist/conversation'

export const maxDuration = 30

type Payload = { name?: string; args?: Record<string, unknown>; call?: { call_id?: string; from_number?: string; to_number?: string; start_timestamp?: number; metadata?: { business_id?: string } } }

export async function POST(request: Request) {
  const key = retellKey()
  const db = serviceClient()
  if (!key || !db) return json({ error: 'not_configured' }, 503)
  const raw = await request.text()
  if (!validRetellSignature(raw, request.headers.get('x-retell-signature'), key)) return json({ error: 'unauthorized' }, 401)

  let payload: Payload
  try {
    payload = JSON.parse(raw)
  } catch {
    return json({ error: 'bad_request' }, 400)
  }
  const call = payload.call ?? {}
  const unavailable = json({ error: 'Booking is not available right now. Take their preferred day and time instead.' })
  const ctx = call.metadata?.business_id ? await loadBusiness(db, call.metadata.business_id) : await businessForNumber(db, call.to_number)
  if (!ctx || !call.call_id || !(await canAnswer(db, ctx))) return unavailable

  try {
    const convo = await callConversation(db, ctx, call.call_id, call.from_number ?? '', call.start_timestamp)
    const out = await calendarTool(db, ctx, convo, String(payload.name ?? ''), payload.args ?? {}, { later: task => after(task) })
    return json(out.result)
  } catch (error) {
    console.error('receptionist tool failed', error)
    return unavailable
  }
}
