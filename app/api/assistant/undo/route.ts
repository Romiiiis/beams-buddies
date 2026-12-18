import { json, signedIn } from '@/lib/assistant-server'
import type { AssistantAction } from '@/lib/assistant-tools'

// Undoes one change the assistant made. The change is read back from the saved run (never from the page), so only
// what the assistant itself did can be undone: a created record is removed again, an edited one gets its old values back.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TABLES = new Set(['customers', 'jobs', 'quotes', 'invoices', 'job_visits', 'leads', 'service_records'])

export async function POST(request: Request) {
  const who = await signedIn(request)
  if (who instanceof Response) return who
  let body: any
  try {
    body = await request.json()
  } catch {
    return json({ error: 'bad_request', message: 'Invalid request.' }, 400)
  }
  const runId = String(body?.run_id || '')
  const actionId = String(body?.action_id || '')
  if (!UUID.test(runId) || !UUID.test(actionId)) return json({ error: 'bad_request', message: 'Invalid request.' }, 400)

  const { data: run } = await who.db.from('assistant_runs').select('id, actions').eq('id', runId).eq('business_id', who.businessId).maybeSingle()
  const actions = ((run?.actions as AssistantAction[]) || []) as AssistantAction[]
  const action = actions.find(a => a.id === actionId)
  if (!run || !action) return json({ error: 'not_found', message: 'That change was not found.' }, 404)
  if (action.undone) return json({ error: 'done', message: 'That change has already been undone.' }, 409)
  if (!TABLES.has(action.table) || !UUID.test(action.row_id)) return json({ error: 'bad_request', message: 'That change cannot be undone here.' }, 400)

  // service_records belong to a job rather than carrying a business_id, so they are reached through the job
  const scoped = <T extends { eq: (c: string, v: string) => T }>(q: T) => (action.table === 'service_records' ? q : q.eq('business_id', who.businessId))

  if (action.kind === 'update') {
    const before = action.before && typeof action.before === 'object' ? action.before : null
    if (!before || Object.keys(before).length === 0) return json({ error: 'bad_request', message: 'There is nothing to restore.' }, 400)
    const { error } = await scoped(who.db.from(action.table).update(before).eq('id', action.row_id))
    if (error) return json({ error: 'failed', message: `It could not be undone: ${error.message}` }, 500)
  } else {
    // Do not remove something that has since been built on
    const busy = async (table: string, col: string) => {
      const { count } = await who.db.from(table).select('id', { count: 'exact', head: true }).eq(col, action.row_id)
      return (count ?? 0) > 0
    }
    if (action.table === 'customers') {
      for (const [t, c] of [['jobs', 'customer_id'], ['quotes', 'customer_id'], ['invoices', 'customer_id'], ['job_visits', 'customer_id']] as const) {
        if (await busy(t, c)) return json({ error: 'in_use', message: 'This customer now has jobs, quotes, invoices or visits, so it was left in place. Remove it from the Customers page if you still want it gone.' }, 409)
      }
    }
    if (action.table === 'jobs') {
      for (const [t, c] of [['invoices', 'job_id'], ['quotes', 'job_id'], ['job_visits', 'job_id']] as const) {
        if (await busy(t, c)) return json({ error: 'in_use', message: 'This job now has invoices, quotes or visits, so it was left in place.' }, 409)
      }
    }
    if (action.table === 'invoices' || action.table === 'quotes') {
      const { data: doc } = await who.db.from(action.table).select('status').eq('id', action.row_id).eq('business_id', who.businessId).maybeSingle()
      if (doc && doc.status !== 'draft') return json({ error: 'in_use', message: `This ${action.table === 'invoices' ? 'invoice' : 'quote'} has since been sent or changed, so it was left in place.` }, 409)
    }
    const { error } = await scoped(who.db.from(action.table).delete().eq('id', action.row_id))
    if (error) return json({ error: 'failed', message: `It could not be undone: ${error.message}` }, 500)
  }

  const next = actions.map(a => (a.id === actionId ? { ...a, undone: true } : a))
  await who.db.from('assistant_runs').update({ actions: next }).eq('id', runId).eq('business_id', who.businessId)
  return json({ ok: true })
}
