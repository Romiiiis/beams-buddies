import type { SupabaseClient } from '@supabase/supabase-js'
import { stripeApi, stripeConfigured } from '@/lib/stripe'
import { SIZES, isAddonId, isPlanId, type PlanId } from '@/lib/plan-pricing'

// Keeps a business's plan in step with what Stripe says. Stripe is always asked directly, so nothing sent by a
// browser or an incoming webhook is trusted. Used by the return from checkout, the app opening, the daily job
// and the billing webhook.

/** How long a failing card keeps working while the owner fixes it. */
export const PAST_DUE_GRACE_DAYS = 7

type Billing = {
  business_id: string
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  pending_session_id: string | null
  pending_at: string | null
  past_due_since: string | null
  checked_at: string | null
}

export async function billingRow(db: SupabaseClient, businessId: string): Promise<Billing | null> {
  const { data } = await db.from('business_billing').select('*').eq('business_id', businessId).maybeSingle()
  return data as Billing | null
}

const idOf = (v: any): string => (typeof v === 'string' ? v : v?.id || '')

/** What a business is buying. */
export type Choice = { plan: PlanId; size: number; billing: 'annual' | 'monthly'; addons: string[] }

/** Put a paid-for choice onto the business: its plan, team size, billing and add-ons. */
export async function applyPlan(db: SupabaseClient, businessId: string, { plan, size, billing, addons }: Choice): Promise<boolean> {
  const { error } = await db.from('businesses').update({ plan, team_band: SIZES[size].band, billing_interval: billing, plan_status: 'active', trial_ends_at: null }).eq('id', businessId)
  if (error) return false
  const { data: have } = await db.from('business_addons').select('id, addon, source').eq('business_id', businessId).eq('status', 'active')
  for (const addon of addons) {
    if (!(have || []).some(h => h.addon === addon)) await db.from('business_addons').insert({ business_id: businessId, addon, status: 'active', source: 'stripe', note: 'Paid by card (Stripe)' })
  }
  const dropped = (have || []).filter(h => h.source === 'stripe' && !addons.includes(h.addon)).map(h => h.id)
  if (dropped.length) await db.from('business_addons').update({ status: 'cancelled' }).in('id', dropped)
  return true
}

// A plan change that has been charged but not yet saved here is noted on the Stripe subscription, so it is never lost.
export const packChoice = (c: Choice) => [c.plan, c.size, c.billing, c.addons.join(',')].join('|')

export function unpackChoice(text: unknown): Choice | null {
  const [plan, size, billing, addons] = String(text || '').split('|')
  const list = (addons || '').split(',').filter(Boolean)
  if (!isPlanId(plan) || !SIZES[Number(size)] || !list.every(isAddonId)) return null
  return { plan, size: Number(size), billing: billing === 'annual' ? 'annual' : 'monthly', addons: list }
}

/** Switch on the plan a finished checkout paid for. Safe to run any number of times. */
export async function activateSession(db: SupabaseClient, businessId: string, session: any): Promise<'on' | 'unpaid' | 'bad' | 'failed'> {
  if (session?.metadata?.business_id !== businessId) return 'bad'
  if (session.status !== 'complete' || session.payment_status !== 'paid') return 'unpaid'
  const plan = String(session.metadata?.plan || '')
  const size = Number(session.metadata?.size)
  const addons = String(session.metadata?.addons || '').split(',').filter(Boolean)
  if (!isPlanId(plan) || !SIZES[size] || !addons.every(isAddonId)) return 'bad'
  const subscription = idOf(session.subscription)
  if (!subscription) return 'bad'

  const row = await billingRow(db, businessId)
  const previous = row?.stripe_subscription_id
  const done = { business_id: businessId, pending_session_id: null, pending_at: null }
  // Already switched on: an old return link must never turn a cancelled plan back on
  if (row?.stripe_subscription_id === subscription) {
    await db.from('business_billing').upsert(done)
    return 'on'
  }
  const sub = await stripeApi<any>('GET', `/subscriptions/${subscription}`)
  if (!sub.ok) return 'failed'
  if (!['active', 'trialing'].includes(sub.data.status)) return 'unpaid'

  const billing = session.metadata?.billing === 'annual' ? 'annual' : 'monthly'
  if (!(await applyPlan(db, businessId, { plan, size, billing, addons }))) return 'failed'

  await db.from('business_billing').upsert({ ...done, stripe_subscription_id: subscription, stripe_customer_id: idOf(session.customer) || row?.stripe_customer_id || null, past_due_since: null, checked_at: new Date().toISOString() })
  // A new subscription replaces one that had stopped or could not be paid; end the old one so it is never charged too.
  // (A healthy subscription is changed in place by /api/billing/change, so the customer keeps their unused time.)
  if (previous) await stripeApi('DELETE', `/subscriptions/${previous}`).catch(() => null)
  return 'on'
}

/** Catch up with Stripe. Returns a link to pay the outstanding invoice when the last payment failed. */
export async function syncBilling(db: SupabaseClient, businessId: string, force = false): Promise<{ changed: boolean; pastDue: boolean; payUrl: string | null }> {
  const out = { changed: false, pastDue: false, payUrl: null as string | null }
  if (!stripeConfigured()) return out
  let row = await billingRow(db, businessId)
  if (!row) return out

  // A payment made without coming back to Jobuls
  if (row.pending_session_id) {
    const r = await stripeApi<any>('GET', `/checkout/sessions/${row.pending_session_id}`)
    if (r.ok && (await activateSession(db, businessId, r.data)) === 'on') { out.changed = true; row = await billingRow(db, businessId) }
    else if (r.ok && r.data.status === 'expired') await db.from('business_billing').update({ pending_session_id: null, pending_at: null }).eq('business_id', businessId)
  }

  if (!row?.stripe_subscription_id) return out
  const fresh = row.checked_at && Date.now() - new Date(row.checked_at).getTime() < 3600000
  // While a payment is failing, look every time so paying it unlocks straight away
  if (!force && fresh && !row.past_due_since) return out

  const r = await stripeApi<any>('GET', `/subscriptions/${row.stripe_subscription_id}?expand[]=latest_invoice`)
  if (!r.ok) return out
  const owed = unpackChoice(r.data.metadata?.apply)
  if (owed && (await applyPlan(db, businessId, owed))) {
    await stripeApi('POST', `/subscriptions/${row.stripe_subscription_id}`, { 'metadata[apply]': '' })
    out.changed = true
  }
  const status = String(r.data.status)
  const now = new Date().toISOString()
  let planStatus: 'active' | 'past_due' | 'cancelled'
  let since: string | null = null
  if (status === 'active' || status === 'trialing') planStatus = 'active'
  else if (status === 'past_due') {
    since = row.past_due_since || now
    planStatus = Date.now() - new Date(since).getTime() > PAST_DUE_GRACE_DAYS * 86400000 ? 'cancelled' : 'past_due'
  } else if (['unpaid', 'canceled', 'incomplete_expired', 'paused'].includes(status)) planStatus = 'cancelled'
  else return out

  if (status === 'past_due' || status === 'unpaid') {
    out.pastDue = true
    out.payUrl = r.data.latest_invoice?.hosted_invoice_url || null
  }
  const { data: biz } = await db.from('businesses').select('plan_status').eq('id', businessId).single()
  if (biz && biz.plan_status !== planStatus) {
    const { error } = await db.from('businesses').update({ plan_status: planStatus }).eq('id', businessId)
    if (error) return out
    out.changed = true
  }
  await db.from('business_billing').update({ past_due_since: since, checked_at: now }).eq('business_id', businessId)
  return out
}
