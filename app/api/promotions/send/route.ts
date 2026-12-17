import { createClient } from '@supabase/supabase-js'
import { checkFeature, lockedMessage } from '@/lib/entitlements'
import { NextResponse } from 'next/server'
import { senderFrom } from '@/lib/automation-email'
import { hasCampaignPlaceholder, renderPromoCampaign, renderPromoCampaignText, sanitizePromoCampaign } from '@/lib/promo-campaign'
import { unsubscribeApiUrl, unsubscribeConfigured, unsubscribePageUrl, unsubscribeToken } from '@/lib/unsubscribe-token'

// Sends one promotion to many customers. Three modes:
//   count - nothing is sent; says who would get it and who is skipped
//   test  - sends one copy to the signed-in person only
//   send  - sends to the audience. The caller must pass back the count it was shown ("expected"), so a list that
//           changed in the meantime is never sent without a fresh look.
// Promotions are only sent to customers who have a valid email and have not unsubscribed. Account-only, like the
// rest of the promotional email feature.

export const maxDuration = 60

const PROMO_EDITOR_EMAIL = 'ramizarib@hotmail.com'
const MAX_PER_SEND = 500
const BATCH = 100
const DEFAULT_SEND_DOMAIN = 'mail.jobyra.app'
const DOMAIN = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const displayName = (n: string) => n.replace(/[\r\n<>"\\]/g, '').trim().slice(0, 80) || 'Jobyra'

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  let p: Record<string, any>
  try { p = await request.json() } catch { return json({ error: 'bad_request', message: 'Invalid request.' }, 400) }

  const mode = p.mode
  if (mode !== 'count' && mode !== 'test' && mode !== 'send') return json({ error: 'bad_request', message: 'Invalid action.' }, 400)

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    global: { headers: { Authorization: 'Bearer ' + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: auth, error: authError } = await db.auth.getUser(token)
  if (authError || !auth.user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  const myEmail = String(auth.user.email || '').trim().toLowerCase()
  if (myEmail !== PROMO_EDITOR_EMAIL) return json({ error: 'forbidden', message: 'Promotional emails are not enabled for this account.' }, 403)

  const { data: userRow } = await db.from('users').select('business_id').eq('id', auth.user.id).single()
  if (!userRow?.business_id) return json({ error: 'forbidden', message: 'No business found for this account.' }, 403)
  const businessId = userRow.business_id as string
  if (!(await checkFeature(db, businessId, 'marketing_emails'))) return json({ error: 'feature_locked', message: lockedMessage('marketing_emails') }, 403)

  // Who would receive it
  const audience = p.audience?.type === 'selected' ? 'selected' : 'all'
  const ids: string[] = audience === 'selected' && Array.isArray(p.audience?.ids) ? p.audience.ids.filter((x: unknown) => typeof x === 'string' && UUID.test(x)) : []
  if (audience === 'selected' && (ids.length === 0 || ids.length > 2000)) return json({ error: 'bad_request', message: 'Choose at least one customer.' }, 400)

  let rows: { id: string; first_name: string | null; email: string | null; marketing_unsubscribed_at: string | null }[] = []
  for (let from = 0; from < 10000; from += 1000) {
    let q = db.from('customers').select('id, first_name, email, marketing_unsubscribed_at').eq('business_id', businessId).order('id').range(from, from + 999)
    if (audience === 'selected') q = q.in('id', ids)
    const { data, error } = await q
    if (error) {
      const missing = /marketing_unsubscribed_at/.test(error.message)
      return json({ error: 'db', message: missing ? 'Promotion sending needs one database update first (the unsubscribe column). It has not been applied yet.' : 'Could not load customers.' }, 500)
    }
    rows = rows.concat((data || []) as any)
    if (!data || data.length < 1000) break
  }

  const seen = new Set<string>()
  const eligible: typeof rows = []
  const skipped = { noEmail: 0, unsubscribed: 0, duplicate: 0 }
  for (const r of rows) {
    const email = String(r.email || '').trim()
    if (!EMAIL.test(email)) { skipped.noEmail++; continue }
    if (r.marketing_unsubscribed_at) { skipped.unsubscribed++; continue }
    const key = email.toLowerCase()
    if (seen.has(key)) { skipped.duplicate++; continue }
    seen.add(key)
    eligible.push({ ...r, email })
  }
  if (mode === 'count') return json({ ok: true, eligible: eligible.length, skipped, over_limit: eligible.length > MAX_PER_SEND, limit: MAX_PER_SEND })

  // The email itself
  const { data: business } = await db.from('businesses').select('name, phone, email, logo_url, email_domain, email_domain_verified').eq('id', businessId).single()
  const content = sanitizePromoCampaign(p.promo_content)
  if (!content) return json({ error: 'bad_request', message: 'The promotion is not valid. Check the wording and try again.' }, 400)
  if (hasCampaignPlaceholder(content)) return json({ error: 'unfinished_offer', message: 'Replace the bracketed offer amount and date before sending.' }, 400)
  const subject = content.subject.replace(/[\r\n]+/g, ' ').trim()
  const sender = senderFrom(business)

  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return json({ error: 'not_configured', message: 'Email sending is not set up yet.' }, 503)
  if (!unsubscribeConfigured()) return json({ error: 'not_configured', message: 'Unsubscribe links are not set up yet (BOOKING_SECRET or CRON_SECRET is missing), so promotions cannot be sent.' }, 503)

  const ownDomain = String((business as any)?.email_domain || '').trim().toLowerCase()
  const sendDomain = (business as any)?.email_domain_verified && DOMAIN.test(ownDomain) ? ownDomain : DEFAULT_SEND_DOMAIN
  const replyTo = EMAIL.test(String(sender.email || '').trim()) ? String(sender.email).trim() : undefined
  const from = displayName(sender.name || '') + ' <contact@' + sendDomain + '>'

  const build = (to: string, customerId: string | null) => {
    const t = customerId ? unsubscribeToken(customerId) : undefined
    const unsubscribeUrl = t ? unsubscribePageUrl(t) : undefined
    return {
      from, to: [to], ...(replyTo ? { reply_to: replyTo } : {}), subject,
      html: renderPromoCampaign({ ...content, subject }, sender, { assetOrigin: 'https://jobyra.app', unsubscribeUrl }),
      text: renderPromoCampaignText({ ...content, subject }, sender, unsubscribeUrl),
      ...(t ? { headers: { 'List-Unsubscribe': `<${unsubscribeApiUrl(t)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
    }
  }

  if (mode === 'test') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...build(String(auth.user.email), null), subject: '[Test] ' + subject }),
    }).catch(() => null)
    if (!res || !res.ok) return json({ error: 'send_failed', message: 'The test email could not be sent.' }, 502)
    return json({ ok: true, to: auth.user.email })
  }

  // mode === 'send'
  if (eligible.length === 0) return json({ error: 'no_recipients', message: 'There is nobody to send this to.' }, 400)
  if (eligible.length > MAX_PER_SEND) return json({ error: 'too_many', message: `That is ${eligible.length} people. Send to at most ${MAX_PER_SEND} at a time by choosing customers.` }, 400)
  if (Number(p.expected) !== eligible.length) return json({ error: 'changed', message: `The list changed (now ${eligible.length} people). Review it and confirm again.` }, 409)

  let sent = 0
  let failed = 0
  for (let i = 0; i < eligible.length; i += BATCH) {
    const chunk = eligible.slice(i, i + BATCH)
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(chunk.map(c => build(c.email as string, c.id))),
    }).catch(() => null)
    if (res && res.ok) sent += chunk.length
    else { failed += chunk.length; console.error('Promotion batch failed:', res?.status) }
  }

  await db.from('promo_campaigns').insert({ business_id: businessId, kind: String(p.kind || 'promotion').slice(0, 40), subject: subject.slice(0, 300), audience, recipient_count: sent, failed_count: failed, sent_by: auth.user.id })
  return json({ ok: failed === 0, sent, failed, message: failed ? `${sent} sent, ${failed} could not be sent.` : undefined })
}
