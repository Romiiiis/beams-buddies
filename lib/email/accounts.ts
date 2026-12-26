// Server-side only. Shared helpers for the email routes: who is calling, the service-role database, and keeping
// mailbox tokens fresh. Tokens are decrypted only here, in memory, and never sent to the browser.
import { createClient } from '@supabase/supabase-js'
import { decryptToken, encryptToken } from '@/lib/email/crypto'
import { fetchCustomerMessages, refreshTokens, type Provider } from '@/lib/email/providers'

export const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

export function adminDb() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return null
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', key, { auth: { persistSession: false, autoRefreshToken: false } })
}
export type Db = NonNullable<ReturnType<typeof adminDb>>

/** The signed-in person behind a request, and the business they belong to. Email is a test feature: only the test account passes. */
export const EMAIL_TESTER = 'ramizarib@hotmail.com'

/** Email is open to the test account, and to any business while it is on its free trial. */
export function emailAllowed(who: { email: string; onTrial?: boolean }): boolean {
  return who.email === EMAIL_TESTER || who.onTrial === true
}

/** team: also let in a team member who was given "Marketing and customer emails". Connecting a mailbox leaves it off. */
export async function whoIs(request: Request, { team = false } = {}): Promise<{ userId: string; businessId: string; email: string; onTrial: boolean } | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    global: { headers: { Authorization: 'Bearer ' + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await anon.auth.getUser(token)
  if (error || !data.user) return null
  const { data: row } = await anon.from('users').select('business_id').eq('id', data.user.id).maybeSingle()
  const businessId = (row?.business_id as string | undefined) || (team ? ((await anon.rpc('team_business', { p_any: ['messaging'] })).data as string | null) : null)
  if (!businessId) return null
  // Email is open to the test account and to any business on its free trial
  const { data: biz } = await anon.from('businesses').select('trial_ends_at').eq('id', businessId).maybeSingle()
  const trialEnds = (biz as { trial_ends_at?: string | null } | null)?.trial_ends_at
  return { userId: data.user.id, businessId, email: String(data.user.email || '').trim().toLowerCase(), onTrial: !!trialEnds && new Date(trialEnds).getTime() > Date.now() }
}

export type Account = { id: string; business_id: string; provider: Provider; email: string }

/** A working access token for the account, refreshed if it is about to expire. Marks the account if sign-in has lapsed. */
export async function accessTokenFor(db: Db, account: Account): Promise<string> {
  const { data: sec } = await db.from('email_account_secrets').select('access_token, refresh_token, expires_at').eq('account_id', account.id).maybeSingle()
  if (!sec?.refresh_token) throw new Error('no_token')
  const stillGood = sec.access_token && sec.expires_at && new Date(sec.expires_at).getTime() - Date.now() > 60000
  if (stillGood) return decryptToken(sec.access_token as string)
  try {
    const t = await refreshTokens(account.provider, decryptToken(sec.refresh_token as string))
    await db.from('email_account_secrets').update({
      access_token: encryptToken(t.access_token),
      ...(t.refresh_token ? { refresh_token: encryptToken(t.refresh_token) } : {}),
      expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    }).eq('account_id', account.id)
    return t.access_token
  } catch (e) {
    await db.from('email_accounts').update({ status: 'needs_reconnect' }).eq('id', account.id)
    throw e
  }
}

/** Pull the latest messages for one customer from every connected mailbox and save them. Returns how many were checked. */
export async function syncCustomer(db: Db, businessId: string, customer: { id: string; email: string }) {
  const { data: accounts } = await db.from('email_accounts').select('id, business_id, provider, email').eq('business_id', businessId).eq('status', 'active')
  const problems: string[] = []
  let seen = 0
  for (const account of (accounts || []) as Account[]) {
    try {
      const access = await accessTokenFor(db, account)
      const msgs = await fetchCustomerMessages(account.provider, access, account.email, customer.email)
      seen += msgs.length
      // Skip anything the business has deleted from Jobuls
      const { data: gone } = msgs.length ? await db.from('email_deleted').select('provider_message_id').eq('account_id', account.id).in('provider_message_id', msgs.map(m => m.id)) : { data: [] }
      const removed = new Set(((gone || []) as { provider_message_id: string }[]).map(g => g.provider_message_id))
      const keep = msgs.filter(m => !removed.has(m.id))
      if (keep.length) {
        await db.from('email_messages').upsert(
          keep.map(m => ({
            business_id: businessId, account_id: account.id, customer_id: customer.id, provider_message_id: m.id, thread_id: m.threadId,
            direction: m.direction, from_email: m.fromEmail, from_name: m.fromName, to_emails: m.to, subject: m.subject,
            snippet: m.snippet, body_text: m.text, sent_at: m.sentAt.toISOString(), is_spam: m.spam, rfc_message_id: m.rfcId || null,
          })),
          // Update rather than skip, so a message that moves in or out of Spam is shown correctly
          { onConflict: 'account_id,provider_message_id' },
        )
      }
      await db.from('email_accounts').update({ last_synced_at: new Date().toISOString() }).eq('id', account.id)
    } catch (e) {
      problems.push(`${account.email}: ${e instanceof Error ? e.message : 'failed'}`)
    }
  }
  return { seen, problems, accounts: (accounts || []).length }
}
