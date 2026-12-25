// The "Try it" chat on the Receptionist page: the owner plays the customer. It reads the calendar but never books,
// files or sends anything, and says what it would have done.
import { json, loadBusiness, ownerRequest } from '@/lib/receptionist/server'
import { textReady, textReply, type Turn } from '@/lib/receptionist/text-agent'
import { calendarTool } from '@/lib/receptionist/conversation'
import { cleanSettings, OUTCOME_LABEL, plain, type Outcome } from '@/lib/receptionist/settings'

export const maxDuration = 60

const DAILY_TESTS = 100

export async function POST(request: Request) {
  if (!textReady()) return json({ error: 'not_configured', message: 'The test chat is not switched on yet. Jobuls needs to add its AI key.' }, 503)
  const who = await ownerRequest(request)
  if (who instanceof Response) return who

  let body: { messages?: unknown; settings?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'bad_request', message: 'Invalid request.' }, 400)
  }
  const history: Turn[] = (Array.isArray(body.messages) ? body.messages : [])
    .slice(-30)
    .map(m => ({ role: m?.role === 'assistant' ? ('assistant' as const) : ('user' as const), text: plain(m?.text, 1000) }))
    .filter(m => m.text)
  if (history[history.length - 1]?.role !== 'user') return json({ error: 'bad_request', message: 'Type a message first.' }, 400)

  const { data: used, error } = await who.admin.rpc('receptionist_count_test', { p_business: who.businessId })
  if (error) return json({ error: 'not_configured', message: 'The receptionist is not set up in the database yet.' }, 503)
  if (Number(used) > DAILY_TESTS) return json({ error: 'limit', message: 'That is the most test messages for today. Try again tomorrow.' }, 429)

  const ctx = await loadBusiness(who.admin, who.businessId)
  if (!ctx) return json({ error: 'bad_request', message: 'No business found.' }, 404)
  // Lets changes be tried before they are saved
  if (body.settings) ctx.settings = cleanSettings(body.settings)

  const actions: string[] = []
  try {
    const reply = await textReply({
      ctx,
      caller: null,
      history,
      runTool: async (name, input) => {
        if (name === 'save_enquiry') {
          const label = OUTCOME_LABEL[input.outcome as Outcome] ?? 'Enquiry'
          actions.push(`Leads: ${[label, plain(input.name, 80), plain(input.summary, 200)].filter(Boolean).join(' · ')}`)
          const passOn = plain(input.pass_on, 300)
          if (passOn) actions.push(`Message to you: ${passOn}`)
          return { saved: true }
        }
        const out = await calendarTool(who.admin, ctx, null, name, input, { dryRun: true })
        if (out.booked) actions.push(`Calendar: book ${out.booked.when}`)
        return out.result
      },
    })
    return json({ reply: reply || 'Sorry, I did not catch that. Could you say it again?', actions })
  } catch (e) {
    const busy = (e as Error)?.message === 'busy'
    return json({ error: 'model', message: busy ? 'The AI is busy right now. Try again in a moment.' : 'The AI could not answer. Please try again.' }, busy ? 429 : 502)
  }
}
