// Text messages through Twilio. Without Twilio keys nothing is sent, so everything else can be tried first.
// Server only.
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

const API = () => (process.env.TWILIO_API_BASE || 'https://api.twilio.com').replace(/\/$/, '')

export const twilioReady = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN)

export const twilioAuth = () => `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`

export const twilioUrl = (path: string) => `${API()}/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}${path}`

/** Plain punctuation keeps a text to the cheaper 160 character kind. */
export function smsText(body: string): string {
  return body
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s*[\u2013\u2014]\s*/g, ' - ')
    .replace(/\u2026/g, '...')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, 1200)
}

export const smsParts = (body: string) => {
  const simple = /^[\x20-\x7E\n\r]*$/.test(body)
  const [one, many] = simple ? [160, 153] : [70, 67]
  return body.length <= one ? 1 : Math.ceil(body.length / many)
}

export type SmsResult = 'sent' | 'off' | 'failed'

export async function sendSms(db: SupabaseClient, businessId: string, from: string, to: string, body: string): Promise<SmsResult> {
  const message = smsText(body)
  if (!message || !from || !to) return 'failed'
  if (!twilioReady()) {
    console.log('receptionist: text not sent, Twilio is not connected')
    return 'off'
  }
  try {
    const res = await fetch(twilioUrl('/Messages.json'), {
      method: 'POST',
      headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ From: from, To: to, Body: message }).toString(),
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) {
      console.error('receptionist: text failed', res.status, (await res.text().catch(() => '')).slice(0, 300))
      return 'failed'
    }
    await db.rpc('receptionist_count_sms', { p_business: businessId, p_count: smsParts(message) })
    return 'sent'
  } catch (error) {
    console.error('receptionist: text failed', error)
    return 'failed'
  }
}

/** Twilio signs the address it called plus the form fields, in name order. */
export function validTwilioSignature(url: string, params: URLSearchParams, signature: string | null, authToken: string): boolean {
  if (!signature || !authToken) return false
  const data = [...new Set(params.keys())].sort().reduce((all, key) => all + params.getAll(key).map(v => key + v).join(''), url)
  const expected = Buffer.from(createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64'))
  const given = Buffer.from(signature)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
