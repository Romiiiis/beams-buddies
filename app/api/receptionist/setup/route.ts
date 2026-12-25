// Jobuls owner only. GET says which services are connected. POST creates (or updates) the one voice agent that
// answers for every business, once the Retell key has been added.
import { json, ownerRequest, type Owner } from '@/lib/receptionist/server'
import { agentSettings, llmSettings, retell, retellKey } from '@/lib/receptionist/retell'
import { twilioReady } from '@/lib/receptionist/sms'
import { receptionistModel, textReady } from '@/lib/receptionist/text-agent'

export const maxDuration = 45

async function adminOnly(request: Request): Promise<Owner | Response> {
  const who = await ownerRequest(request, { needsAddon: false })
  if (who instanceof Response) return who
  const { data } = await who.asUser.rpc('is_platform_admin')
  return data === true ? who : json({ error: 'forbidden', message: 'Only the Jobuls owner can do this.' }, 403)
}

async function status(who: Owner) {
  const { data } = await who.admin.from('receptionist_platform').select('agent_id').eq('id', 1).maybeSingle()
  return {
    retell: !!retellKey(),
    agent: !!data?.agent_id,
    twilio: twilioReady(),
    trunk: !!process.env.TWILIO_TERMINATION_URI,
    ai: textReady(),
    model: receptionistModel(),
  }
}

export async function GET(request: Request) {
  const who = await adminOnly(request)
  return who instanceof Response ? who : json(await status(who))
}

export async function POST(request: Request) {
  const who = await adminOnly(request)
  if (who instanceof Response) return who
  if (!retellKey()) return json({ error: 'not_configured', message: 'Add RETELL_API_KEY in Vercel first, then redeploy.' }, 503)

  const { data: saved } = await who.admin.from('receptionist_platform').select('llm_id, agent_id').eq('id', 1).maybeSingle()
  const fail = (what: string) => json({ error: 'retell', message: `Retell would not ${what}. Check the key, then try again.` }, 502)

  // Keep the same agent where possible, so numbers already connected to it keep working
  let llmId = saved?.llm_id as string | undefined
  if (llmId) {
    const updated = await retell(`/update-retell-llm/${llmId}`, 'PATCH', llmSettings())
    if (!updated.ok) llmId = undefined
  }
  if (!llmId) {
    const made = await retell<{ llm_id?: string }>('/create-retell-llm', 'POST', llmSettings())
    if (!made.ok || !made.data?.llm_id) return fail('create the script')
    llmId = made.data.llm_id
  }

  let agentId = saved?.agent_id as string | undefined
  if (agentId) {
    const updated = await retell(`/update-agent/${agentId}`, 'PATCH', agentSettings(llmId))
    if (!updated.ok) agentId = undefined
  }
  const recreated = !agentId && !!saved?.agent_id
  if (!agentId) {
    const made = await retell<{ agent_id?: string }>('/create-agent', 'POST', agentSettings(llmId))
    if (!made.ok || !made.data?.agent_id) return fail('create the voice agent')
    agentId = made.data.agent_id
  }

  const { error } = await who.admin.from('receptionist_platform').upsert({ id: 1, llm_id: llmId, agent_id: agentId, updated_at: new Date().toISOString() })
  if (error) return json({ error: 'database', message: error.message }, 500)
  return json({ ...(await status(who)), message: recreated ? 'A new voice agent was made. Save each business number again to connect it.' : 'The voice agent is ready.' })
}
