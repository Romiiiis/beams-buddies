// The voice service calls this the moment a receptionist number rings. We work out which business was rung and
// send back that business's instructions, greeting and abilities for this one call.
import { businessForNumber, canAnswer, json, serviceClient } from '@/lib/receptionist/server'
import { retellKey, validRetellSignature, voiceTools } from '@/lib/receptionist/retell'
import { buildVoicePrompt, greetingFor } from '@/lib/receptionist/prompt'
import { toE164 } from '@/lib/receptionist/phone'

export const maxDuration = 15

// A flood of calls must not run up a bill
const DAILY_CALLS = 200

export async function POST(request: Request) {
  const key = retellKey()
  const db = serviceClient()
  if (!key || !db) return json({ error: 'not_configured' }, 503)
  const raw = await request.text()
  if (!validRetellSignature(raw, request.headers.get('x-retell-signature'), key)) return json({ error: 'unauthorized' }, 401)

  let payload: { event?: string; call_inbound?: { from_number?: string; to_number?: string } }
  try {
    payload = JSON.parse(raw)
  } catch {
    return json({ error: 'bad_request' }, 400)
  }
  if (payload.event !== 'call_inbound') return json({})

  // Unknown number, switched off, or no add-on: the call is declined rather than answered for the wrong business
  const decline = () => json({ call_inbound: { reject: true } })
  const call = payload.call_inbound ?? {}
  const ctx = await businessForNumber(db, call.to_number)
  if (!ctx || !(await canAnswer(db, ctx))) return decline()

  const since = new Date(Date.now() - 86400000).toISOString()
  const { count } = await db.from('receptionist_calls').select('id', { count: 'exact', head: true }).eq('business_id', ctx.id).eq('channel', 'call').gte('started_at', since)
  if ((count ?? 0) >= DAILY_CALLS) return decline()

  const s = ctx.settings
  const caller = toE164(call.from_number)
  const transferTo = s.transfer_urgent && s.owner_mobile && s.owner_mobile !== caller ? s.owner_mobile : null

  return json({
    call_inbound: {
      dynamic_variables: { system_prompt: buildVoicePrompt({ business: ctx.business, settings: s, caller }) },
      agent_override: {
        retell_llm: { begin_message: greetingFor(ctx.business, s), general_tools: voiceTools({ autoBook: s.auto_book, transferTo }) },
        // Helps the voice service hear the business's own words correctly
        agent: { boosted_keywords: [ctx.business.name, s.assistant_name, ...s.services.map(x => x.name)].filter(Boolean).slice(0, 30) },
      },
      metadata: { business_id: ctx.id },
    },
  })
}
