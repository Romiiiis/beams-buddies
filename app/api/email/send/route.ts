import { accessTokenFor, adminDb, EMAIL_TESTER, json, syncCustomer, whoIs, type Account } from '@/lib/email/accounts'
import { sendMail } from '@/lib/email/providers'

// Sends an email to a saved customer from the business's own connected mailbox. It can only ever write to the
// address saved on that customer, so it cannot be used to email anyone else.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/
export const maxDuration = 30

export async function POST(request: Request) {
  const who = await whoIs(request)
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (who.email !== EMAIL_TESTER) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const db = adminDb()
  if (!db) return json({ error: 'not_configured', message: 'Email is not set up yet.' }, 503)
  const b = await request.json().catch(() => ({}))
  const subject = typeof b.subject === 'string' ? b.subject.replace(/[\r\n]+/g, ' ').trim() : ''
  const text = typeof b.body === 'string' ? b.body.trim() : ''
  if (typeof b.customer_id !== 'string' || !UUID.test(b.customer_id)) return json({ error: 'bad_request', message: 'Invalid customer.' }, 400)
  if (!subject || subject.length > 300 || !text || text.length > 20000) return json({ error: 'bad_request', message: 'Add a subject (up to 300 characters) and a message (up to 20,000).' }, 400)

  const { data: customer } = await db.from('customers').select('id, email').eq('id', b.customer_id).eq('business_id', who.businessId).maybeSingle()
  const to = String((customer as any)?.email || '').trim()
  if (!customer || !EMAIL.test(to)) return json({ error: 'no_email', message: 'This customer has no valid email address saved.' }, 400)

  let q = db.from('email_accounts').select('id, business_id, provider, email').eq('business_id', who.businessId).eq('status', 'active')
  if (typeof b.account_id === 'string' && UUID.test(b.account_id)) q = q.eq('id', b.account_id)
  const { data: accounts } = await q.order('created_at').limit(1)
  const account = (accounts || [])[0] as Account | undefined
  if (!account) return json({ error: 'no_account', message: 'Connect a Gmail or Outlook account first (Settings, Email).' }, 400)

  // Replying: use the original message's thread and id so it stays in the same conversation
  let reply: { thread_id: string | null; provider_message_id: string; rfc_message_id: string | null } | null = null
  if (typeof b.reply_to === 'string' && UUID.test(b.reply_to)) {
    const { data } = await db.from('email_messages').select('thread_id, provider_message_id, rfc_message_id').eq('id', b.reply_to).eq('business_id', who.businessId).eq('customer_id', b.customer_id).eq('account_id', account.id).maybeSingle()
    reply = (data as any) || null
  }

  try {
    const access = await accessTokenFor(db, account)
    await sendMail(account.provider, {
      access, from: account.email, to, subject, text,
      replyToMessageId: reply?.provider_message_id, replyToRfcId: reply?.rfc_message_id || undefined, threadId: reply?.thread_id || undefined,
    })
  } catch {
    return json({ error: 'send_failed', message: 'The email could not be sent. If this keeps happening, reconnect the account in Settings.' }, 502)
  }
  // Pull the copy from Sent so it shows in the conversation (Outlook can take a moment to list it)
  await new Promise(r => setTimeout(r, 1200))
  await syncCustomer(db, who.businessId, { id: customer.id as string, email: to }).catch(() => null)
  return json({ ok: true, to })
}
