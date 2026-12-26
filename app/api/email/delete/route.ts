import { adminDb, emailAllowed, json, whoIs } from '@/lib/email/accounts'

// Removes emails from Jobuls only. The copy in the customer's Gmail or Outlook is never touched. The removed
// messages are remembered so the next sync does not bring them back.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const who = await whoIs(request, { team: true })
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (!emailAllowed(who)) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const db = adminDb()
  if (!db) return json({ error: 'not_configured', message: 'Email is not set up yet.' }, 503)
  const b = await request.json().catch(() => ({}))
  const ids: string[] = Array.isArray(b.message_ids) ? b.message_ids.filter((x: unknown): x is string => typeof x === 'string' && UUID.test(x)).slice(0, 500) : []
  if (!ids.length) return json({ error: 'bad_request', message: 'Nothing to delete.' }, 400)

  const { data: rows } = await db.from('email_messages').select('id, account_id, provider_message_id').eq('business_id', who.businessId).in('id', ids)
  const found = (rows || []) as { id: string; account_id: string; provider_message_id: string }[]
  if (!found.length) return json({ ok: true, deleted: 0 })
  const { error: e1 } = await db.from('email_deleted').upsert(
    found.map(r => ({ account_id: r.account_id, provider_message_id: r.provider_message_id, business_id: who.businessId })),
    { onConflict: 'account_id,provider_message_id' },
  )
  if (e1) return json({ error: 'failed', message: 'The emails could not be deleted.' }, 500)
  const { error: e2 } = await db.from('email_messages').delete().eq('business_id', who.businessId).in('id', found.map(r => r.id))
  if (e2) return json({ error: 'failed', message: 'The emails could not be deleted.' }, 500)
  return json({ ok: true, deleted: found.length })
}
