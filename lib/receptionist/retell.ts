// The voice service (Retell). One voice agent serves every business: at the start of each call Retell asks us
// who was rung, and we send back that business's instructions, greeting and tools. Server only.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { APP_URL } from '@/lib/brand'
import { OUTCOMES } from '@/lib/receptionist/settings'

const API = () => (process.env.RETELL_API_BASE || 'https://api.retellai.com').replace(/\/$/, '')

export const retellKey = () => process.env.RETELL_API_KEY || ''

/** Retell signs each request: "v=<milliseconds>,d=<hmac of body + milliseconds>". Old ones are refused. */
export function validRetellSignature(rawBody: string, header: string | null, apiKey: string, now = Date.now()): boolean {
  const m = /^v=(\d+),d=([0-9a-f]{64})$/i.exec(header || '')
  if (!m || !apiKey || Math.abs(now - Number(m[1])) > 5 * 60_000) return false
  const expected = createHmac('sha256', apiKey).update(rawBody + m[1]).digest()
  const given = Buffer.from(m[2], 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function retell<T = Record<string, unknown>>(path: string, method: 'GET' | 'POST' | 'PATCH', body?: unknown): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const res = await fetch(`${API()}${path}`, {
      method,
      headers: { Authorization: `Bearer ${retellKey()}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
    const data = (await res.json().catch(() => null)) as T | null
    if (!res.ok) console.error('retell', method, path, res.status, JSON.stringify(data).slice(0, 300))
    return { ok: res.ok, status: res.status, data }
  } catch (error) {
    console.error('retell', method, path, error)
    return { ok: false, status: 0, data: null }
  }
}

const toolUrl = () => `${APP_URL}/api/receptionist/tools`

const custom = (name: string, description: string, properties: Record<string, { type: string; description: string }>, required: string[], saying: string) => ({
  type: 'custom',
  name,
  description,
  url: toolUrl(),
  method: 'POST',
  parameters: { type: 'object', properties, required },
  speak_during_execution: true,
  execution_message_description: saying,
  speak_after_execution: true,
  timeout_ms: 12000,
})

const text = (description: string) => ({ type: 'string', description })

/** What the voice agent can do on one call, depending on what the business has switched on. */
export function voiceTools(o: { autoBook: boolean; transferTo: string | null }) {
  return [
    { type: 'end_call', name: 'end_call', description: 'End the call after saying goodbye, or for a wrong number or sales call.' },
    ...(o.autoBook
      ? [
          custom('check_availability', 'Look up free appointment times in the calendar. Always call this before offering a time.', { date: text('Optional day to look from, YYYY-MM-DD') }, [], 'Say you are just checking the calendar.'),
          custom(
            'book_appointment',
            'Book one of the free times from check_availability, once the caller has agreed and given their details.',
            {
              date: text('Day, YYYY-MM-DD'),
              time: text('Start time in 24 hour HH:MM'),
              name: text("Caller's name"),
              phone: text('Best phone number, only if different from the one they are calling from'),
              address: text('Street address'),
              suburb: text('Suburb'),
              job: text('What the job is, in a few words'),
              job_type: text('One of installation, service, repair, quote, site_visit'),
            },
            ['date', 'time', 'name', 'job'],
            'Say you are booking that in now.',
          ),
        ]
      : []),
    ...(o.transferTo
      ? [
          {
            type: 'transfer_call',
            name: 'transfer_call',
            description: 'Put an urgent caller through to the team, after they agree.',
            transfer_destination: { type: 'predefined', number: o.transferTo },
            transfer_option: { type: 'cold_transfer' },
          },
        ]
      : []),
  ]
}

export const ANALYSIS_FIELDS = [
  { type: 'system-presets', name: 'call_summary', description: 'Summarise the call in 1 to 3 short sentences, in plain English.' },
  {
    type: 'enum',
    name: 'outcome',
    description:
      'What should happen next. booked: a time was booked with book_appointment. booking_request: wants a visit but no time was booked. quote_request: wants a price or quote sent. urgent: urgent or unsafe. callback: asked for a person to call, wants to change or cancel a booking, left a message for someone, or was told the team would get back to them. enquiry: only asked questions. incomplete: hung up before saying what they need. wrong_number. spam: sales or robocall.',
    choices: [...OUTCOMES],
  },
  { type: 'string', name: 'customer_name', description: "Caller's name, or empty" },
  { type: 'string', name: 'phone_number', description: 'Best phone number if they gave one, or empty' },
  { type: 'string', name: 'address', description: 'Street address for the job, or empty' },
  { type: 'string', name: 'suburb', description: 'Suburb, or empty' },
  { type: 'enum', name: 'job_type', description: 'The kind of job', choices: ['installation', 'service', 'repair', 'quote', 'site_visit', 'unknown'] },
  { type: 'string', name: 'issue_summary', description: 'What the caller needs, in one or two sentences' },
  { type: 'string', name: 'preferred_date', description: 'The day they want, as YYYY-MM-DD, or empty' },
  { type: 'string', name: 'preferred_time', description: 'The time they want in 24 hour HH:MM, or empty (morning 09:00, afternoon 13:00)' },
  { type: 'string', name: 'pass_on', description: 'Only a message, special instruction, change or cancellation the team must hear that the other fields do not cover, in one or two sentences. Otherwise empty.' },
] as const

// Used only when no business is known: our server could not be reached as the phone rang (the voice service then
// answers anyway, with these), or the agent is tried from the Retell website. A real caller may hear them.
const FALLBACK_GREETING = "Thanks for calling. This call is recorded. I'm the virtual assistant. Can I take your name and what you need, so someone can call you back?"
const FALLBACK_PROMPT = `You are the virtual receptionist for a local trade business, and the business's details are not available right now. Speak in short, friendly Australian English and ask one question at a time. Never guess the business's name, prices, opening hours or free times. Take the caller's name, best phone number, suburb and what they need, then tell them someone will call them back. If anyone is in danger, or there is a gas smell, fire, or water near electrics, tell them to call 000 first.`

export const llmSettings = () => ({
  model_config: { type: 'cascading', primary: { model: 'gpt-5.6-luna', tier: 'fast' }, backup: { model: 'gpt-4.1', kick_in_timeout_ms: 1500 }, temperature: 0.2 },
  general_prompt: '{{system_prompt}}',
  begin_message: FALLBACK_GREETING,
  default_dynamic_variables: { system_prompt: FALLBACK_PROMPT },
  general_tools: voiceTools({ autoBook: false, transferTo: null }),
  start_speaker: 'agent',
})

export const agentSettings = (llmId: string) => ({
  agent_name: 'Jobuls receptionist',
  response_engine: { type: 'retell-llm', llm_id: llmId },
  voice_id: '11labs-Jenny',
  language: 'en-AU',
  interruption_sensitivity: 0.7,
  enable_dynamic_voice_speed: true,
  enable_dynamic_responsiveness: true,
  stt_mode: 'fast',
  handbook_config: { speech_normalization: {}, smart_matching: {} },
  end_call_after_silence_ms: 40000,
  max_call_duration_ms: 600000,
  data_storage_setting: 'everything',
  post_call_analysis_data: ANALYSIS_FIELDS,
  webhook_url: `${APP_URL}/api/receptionist/call-ended`,
  webhook_events: ['call_analyzed'],
})
