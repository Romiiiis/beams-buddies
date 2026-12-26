import { adminDb, emailAllowed, json, syncCustomer, whoIs } from '@/lib/email/accounts'

// Refreshes the Inbox: checks the connected mailboxes for mail to or from the business's saved customers (the 60 most
// recently added with an email address), a few at a time.

export const maxDuration = 60

export async function POST(request: Request) {
  const who = await whoIs(request, { team: true })
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (!emailAllowed(who)) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const db = adminDb()
  if (!db) return json({ error: 'not_configured', message: 'Email is not set up yet.' }, 503)

  const { count } = await db.from('email_accounts').select('id', { count: 'exact', head: true }).eq('business_id', who.businessId).eq('status', 'active')
  if (!count) return json({ ok: true, accounts: 0, checked: 0, problems: [] })

  // quick = a light pass for the screen's automatic refresh: only the customers with the most recent conversations
  const body = await request.json().catch(() => ({}))
  let customers: { id: string; email: string | null }[] | null
  if (body && body.quick === true) {
    const { data: recent } = await db.from('email_messages').select('customer_id').eq('business_id', who.businessId).order('sent_at', { ascending: false }).limit(80)
    const ids = Array.from(new Set((recent || []).map(r => (r as { customer_id: string }).customer_id))).slice(0, 12)
    const res = ids.length ? await db.from('customers').select('id, email').eq('business_id', who.businessId).in('id', ids) : { data: [] }
    customers = (res.data || []) as { id: string; email: string | null }[]
  } else {
    const res =  await db.from('customers').select('id, email').eq('business_id', who.businessId).not('email', 'is', null).neq('email', '').order('created_at', { ascending: false }).limit(60)
    customers = (res.data || []) as { id: string; email: string | null }[]
  }
  const list = (customers || []).filter(c => String((c as any).email || '').includes('@')) as { id: string; email: string }[]
  const problems = new Set<string>()
  for (let i = 0; i < list.length; i += 4) {
    const results = await Promise.all(list.slice(i, i + 4).map(c => syncCustomer(db, who.businessId, { id: c.id, email: String(c.email).trim() }).catch(() => null)))
    for (const r of results) r?.problems.forEach(p => problems.add(p))
  }
  return json({ ok: problems.size === 0, accounts: count, checked: list.length, problems: Array.from(problems) })
}
