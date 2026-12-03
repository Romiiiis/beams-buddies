import { adminDb, EMAIL_TESTER, json, whoIs } from '@/lib/email/accounts'
import { decryptToken } from '@/lib/email/crypto'

// Disconnects a mailbox: asks Google to revoke access (best effort), then deletes the account, its encrypted
// tokens and the emails saved from it.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const who = await whoIs(request)
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (who.email !== EMAIL_TESTER) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const db = adminDb()
  if (!db) return json({ error: 'not_configured', message: 'Email is not set up yet.' }, 503)
  const { account_id } = await request.json().catch(() => ({}))
  if (typeof account_id !== 'string' || !UUID.test(account_id)) return json({ error: 'bad_request', message: 'Invalid account.' }, 400)
  const { data: acct } = await db.from('email_accounts').select('id, provider').eq('id', account_id).eq('business_id', who.businessId).maybeSingle()
  if (!acct) return json({ error: 'not_found', message: 'Account not found.' }, 404)
  if ((acct as any).provider === 'google') {
    try {
      const { data: sec } = await db.from('email_account_secrets').select('refresh_token').eq('account_id', account_id).maybeSingle()
      if (sec?.refresh_token) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: decryptToken(sec.refresh_token as string) }) })
    } catch { /* revoking is a courtesy; the account is removed regardless */ }
  }
  const { error } = await db.from('email_accounts').delete().eq('id', account_id).eq('business_id', who.businessId)
  if (error) return json({ error: 'failed', message: 'Could not disconnect. Please try again.' }, 500)
  return json({ ok: true })
}
