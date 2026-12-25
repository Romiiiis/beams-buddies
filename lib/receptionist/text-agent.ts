// The receptionist for text messages (and the test chat): Claude reads the business's instructions and the
// conversation, uses the same actions as the phone agent, and writes the reply. Server only.
import { buildInstructions, timeLine } from '@/lib/receptionist/prompt'
import type { BusinessContext } from '@/lib/receptionist/server'

export const receptionistModel = () => process.env.RECEPTIONIST_MODEL || 'claude-opus-5-6'
export const textReady = () => !!process.env.ANTHROPIC_API_KEY

const API = () => (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '')
const MAX_STEPS = 6

export type Turn = { role: 'user' | 'assistant'; text: string }
type Block = { type: string; [k: string]: unknown }
type Msg = { role: 'user' | 'assistant'; content: string | Block[] }

const str = (description: string) => ({ type: 'string', description })

export function textTools(autoBook: boolean) {
  const save = {
    name: 'save_enquiry',
    description: 'Save or update this enquiry so the business sees it. Call it as soon as you know what the person needs, and again when you learn more.',
    input_schema: {
      type: 'object',
      properties: {
        outcome: {
          type: 'string',
          enum: ['booking_request', 'quote_request', 'callback', 'urgent', 'enquiry', 'wrong_number', 'spam'],
          description: 'booking_request: wants a visit. quote_request: wants a price. callback: wants a person. urgent: urgent or unsafe. enquiry: only asking.',
        },
        summary: str('What they need, in one or two sentences'),
        pass_on: str('Only when the business needs to hear something new from them: a message for someone, a change or cancellation, or a question you could not answer. One or two sentences in their words. The business is told straight away. Leave it out otherwise, and do not repeat what was already passed on.'),
        name: str('Their name'),
        phone: str('A different number to call, only if they give one'),
        address: str('Street address'),
        suburb: str('Suburb'),
        job_type: { type: 'string', enum: ['installation', 'service', 'repair', 'quote', 'site_visit'] },
        preferred_date: str('YYYY-MM-DD'),
        preferred_time: str('24 hour HH:MM'),
      },
      required: ['outcome', 'summary'],
    },
  }
  const calendar = [
    {
      name: 'check_availability',
      description: 'Look up free appointment times in the calendar. Call this before offering any time.',
      input_schema: { type: 'object', properties: { date: str('Optional day to look from, YYYY-MM-DD') } },
    },
    {
      name: 'book_appointment',
      description: 'Book one of the free times from check_availability, once they have agreed and given their name and address.',
      input_schema: {
        type: 'object',
        properties: {
          date: str('YYYY-MM-DD'),
          time: str('HH:MM, 24 hour'),
          name: str('Their name'),
          phone: str('Only if different from the number they are texting from'),
          address: str('Street address'),
          suburb: str('Suburb'),
          job: str('What the job is'),
          job_type: { type: 'string', enum: ['installation', 'service', 'repair', 'quote', 'site_visit'] },
        },
        required: ['date', 'time', 'name', 'job'],
      },
    },
  ]
  return [save, ...(autoBook ? calendar : [])]
}

async function callModel(system: Block[], tools: unknown[], messages: Msg[]) {
  const model = receptionistModel()
  // Effort and server-side fallbacks exist on the current Opus, Sonnet and Fable models; Haiku differs
  const big = /^claude-(opus|sonnet|fable|mythos)-/.test(model)
  const res = await fetch(`${API()}/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY ?? '',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      ...(big ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      ...(big ? { output_config: { effort: 'low' }, fallbacks: 'default' } : {}),
      system,
      tools,
      messages,
    }),
    signal: AbortSignal.timeout(45000),
  })
  if (!res.ok) {
    console.error('receptionist model error', res.status, (await res.text().catch(() => '')).slice(0, 300))
    throw new Error(res.status === 429 || res.status === 529 ? 'busy' : 'model')
  }
  return (await res.json()) as { content: Block[]; stop_reason: string }
}

/** Earlier turns, oldest first, ending with the person's latest message. */
export function toMessages(history: Turn[]): Msg[] {
  const out: { role: Msg['role']; content: string }[] = []
  for (const h of history.slice(-30)) {
    const text = h.text.slice(0, 1600).trim()
    if (!text) continue
    const last = out[out.length - 1]
    if (last && last.role === h.role) last.content += `\n${text}`
    else out.push({ role: h.role, content: text })
  }
  while (out.length && out[0].role !== 'user') out.shift()
  return out
}

export async function textReply(o: {
  ctx: BusinessContext
  caller: string | null
  history: Turn[]
  runTool: (name: string, input: Record<string, unknown>) => Promise<Record<string, unknown>>
}): Promise<string> {
  const { ctx } = o
  const messages = toMessages(o.history)
  if (!messages.length) return ''
  const system: Block[] = [
    { type: 'text', text: buildInstructions({ channel: 'text', business: ctx.business, settings: ctx.settings, caller: o.caller }), cache_control: { type: 'ephemeral' } },
    { type: 'text', text: `# Right now\n${timeLine(ctx.business)}\nIf this is their first message, start by saying you are ${ctx.settings.assistant_name}, ${ctx.business.name || 'the business'}'s virtual assistant.` },
  ]
  const tools = textTools(ctx.settings.auto_book)
  const fallback = `Thanks for your message. ${ctx.business.name || 'The team'} will get back to you soon.`

  for (let step = 0; step < MAX_STEPS; step++) {
    const out = await callModel(system, tools, messages)
    if (out.stop_reason === 'refusal') return fallback
    messages.push({ role: 'assistant', content: out.content })
    const uses = out.content.filter(b => b.type === 'tool_use')
    if (out.stop_reason !== 'tool_use' || !uses.length) {
      return out.content.filter(b => b.type === 'text').map(b => String(b.text)).join('\n').trim()
    }
    const results: Block[] = []
    for (const use of uses) {
      let result: Record<string, unknown>
      try {
        result = await o.runTool(String(use.name), (use.input ?? {}) as Record<string, unknown>)
      } catch (error) {
        console.error('receptionist action failed', error)
        result = { error: 'That did not work. Say someone will get back to them.' }
      }
      results.push({ type: 'tool_result', tool_use_id: use.id, content: JSON.stringify(result).slice(0, 8000) })
    }
    messages.push({ role: 'user', content: results })
  }
  return fallback
}
