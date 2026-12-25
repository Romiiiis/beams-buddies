// Jobuls owner only. Gives a business its receptionist number and, where the keys are set, connects that number to
// the voice agent and to the text handler. The number itself is bought in Twilio by the owner; nothing is bought here.
import { APP_URL } from '@/lib/brand'
import { json, ownerRequest } from '@/lib/receptionist/server'
import { retell, retellKey } from '@/lib/receptionist/retell'
import { twilioAuth, twilioReady, twilioUrl } from '@/lib/receptionist/sms'
import { toE164 } from '@/lib/receptionist/phone'

export const maxDuration = 45

type Step = { label: string; ok: boolean; note: string }

async function connectVoice(number: string, agentId: string, nickname: string): Promise<Step> {
  const inbound = { inbound_webhook_url: `${APP_URL}/api/receptionist/inbound`, inbound_agents: [{ agent_id: agentId, weight: 1 }], nickname }
  const updated = await retell(`/update-phone-number/${encodeURIComponent(number)}`, 'PATCH', inbound)
  if (updated.ok) return { label: 'Phone calls', ok: true, note: 'Connected' }
  const uri = process.env.TWILIO_TERMINATION_URI
  if (!uri) return { label: 'Phone calls', ok: false, note: 'Add TWILIO_TERMINATION_URI (from your Twilio SIP trunk), then save again.' }
  const imported = await retell('/import-phone-number', 'POST', {
    phone_number: number,
    termination_uri: uri,
    ...(process.env.TWILIO_SIP_USERNAME ? { sip_trunk_auth_username: process.env.TWILIO_SIP_USERNAME, sip_trunk_auth_password: process.env.TWILIO_SIP_PASSWORD ?? '' } : {}),
    ...inbound,
  })
  return imported.ok ? { label: 'Phone calls', ok: true, note: 'Connected' } : { label: 'Phone calls', ok: false, note: 'Retell would not add this number. Check it is on your Twilio trunk.' }
}

async function connectTwilio(number: string): Promise<Step> {
  const fail = (note: string): Step => ({ label: 'Text messages', ok: false, note })
  try {
    const headers = { Authorization: twilioAuth() }
    const found = await fetch(`${twilioUrl('/IncomingPhoneNumbers.json')}?PhoneNumber=${encodeURIComponent(number)}`, { headers, signal: AbortSignal.timeout(10000) })
    const sid = found.ok ? (await found.json()).incoming_phone_numbers?.[0]?.sid : null
    if (!sid) return fail('This number is not in your Twilio account.')
    const set = await fetch(twilioUrl(`/IncomingPhoneNumbers/${sid}.json`), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ SmsUrl: `${APP_URL}/api/receptionist/sms`, SmsMethod: 'POST' }).toString(),
      signal: AbortSignal.timeout(10000),
    })
    if (!set.ok) return fail('Twilio would not set the text address.')
    const trunk = process.env.TWILIO_TRUNK_SID
    if (trunk) {
      // Already on the trunk answers with an error, which is fine
      await fetch(`${process.env.TWILIO_TRUNKING_BASE || 'https://trunking.twilio.com'}/v1/Trunks/${trunk}/PhoneNumbers`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ PhoneNumberSid: sid }).toString(),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null)
    }
    return { label: 'Text messages', ok: true, note: 'Connected' }
  } catch {
    return fail('Twilio could not be reached.')
  }
}

export async function POST(request: Request) {
  const who = await ownerRequest(request, { needsAddon: false })
  if (who instanceof Response) return who
  const { data: isAdmin } = await who.asUser.rpc('is_platform_admin')
  if (isAdmin !== true) return json({ error: 'forbidden', message: 'Only the Jobuls owner can do this.' }, 403)

  const body = await request.json().catch(() => null)
  const businessId = String(body?.businessId ?? '')
  const typed = String(body?.number ?? '').trim()
  const number = typed ? toE164(typed) : ''
  if (!/^[0-9a-f-]{36}$/i.test(businessId) || number === null) return json({ error: 'bad_request', message: 'Enter a full phone number, like 0412 345 678.' }, 400)

  // The database checks again that this is the owner, and that the number is free
  const { error } = await who.asUser.rpc('admin_set_receptionist_number', { p_business: businessId, p_number: number })
  if (error) return json({ error: 'database', message: error.message }, 400)

  const steps: Step[] = []
  if (number) {
    const [{ data: platform }, { data: business }] = await Promise.all([
      who.admin.from('receptionist_platform').select('agent_id').eq('id', 1).maybeSingle(),
      who.admin.from('businesses').select('name').eq('id', businessId).maybeSingle(),
    ])
    if (!retellKey()) steps.push({ label: 'Phone calls', ok: false, note: 'Saved. Retell is not connected yet.' })
    else if (!platform?.agent_id) steps.push({ label: 'Phone calls', ok: false, note: 'Saved. Set up the voice agent first, then save the number again.' })
    else steps.push(await connectVoice(number, platform.agent_id as string, String(business?.name || 'Jobuls business').slice(0, 80)))
    steps.push(twilioReady() ? await connectTwilio(number) : { label: 'Text messages', ok: false, note: 'Saved. Twilio is not connected yet.' })
  }
  return json({ number, steps })
}
