import { adminDb, emailAllowed, json, syncCustomer, whoIs } from '@/lib/email/accounts'

// Refreshes one customer's emails from the business's connected mailboxes.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const maxDuration = 30

export async function POST(request: Request) {
  const who = await whoIs(request, { team: true })
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (!emailAllowed(who)) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const db = adminDb()
  if (!db) return json({ error: 'not_configured', message: 'Email is not set up yet.' }, 503)
  const { customer_id } = await request.json().catch(() => ({}))
  if (typeof customer_id !== 'string' || !UUID.test(customer_id)) return json({ error: 'bad_request', message: 'Invalid customer.' }, 400)
  const { data: customer } = await db.from('customers').select('id, email').eq('id', customer_id).eq('business_id', who.businessId).maybeSingle()
  if (!customer) return json({ error: 'not_found', message: 'Customer not found.' }, 404)
  const email = String((customer as any).email || '').trim()
  if (!email) return json({ ok: true, seen: 0, problems: [], accounts: 0, no_email: true })
  const r = await syncCustomer(db, who.businessId, { id: customer.id as string, email })
  return json({ ok: r.problems.length === 0, ...r })
}
