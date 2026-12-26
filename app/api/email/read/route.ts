import { adminDb, emailAllowed, json, whoIs } from '@/lib/email/accounts'

// Marks emails as read or unread (like Gmail or Outlook). Changes only Jobuls's own record, never the mailbox.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const who = await whoIs(request, { team: true })
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (!emailAllowed(who)) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const db = adminDb()
  if (!db) return json({ error: 'not_configured', message: 'Email is not set up yet.' }, 503)
  const b = await request.json().catch(() => ({}))
  const ids: string[] = Array.isArray(b.message_ids) ? b.message_ids.filter((x: unknown): x is string => typeof x === 'string' && UUID.test(x)).slice(0, 500) : []
  if (!ids.length || typeof b.read !== 'boolean') return json({ error: 'bad_request', message: 'Nothing to update.' }, 400)
  const { error } = await db.from('email_messages').update({ read_at: b.read ? new Date().toISOString() : null }).eq('business_id', who.businessId).in('id', ids)
  if (error) return json({ error: 'failed', message: 'Could not update the emails.' }, 500)
  return json({ ok: true })
}
