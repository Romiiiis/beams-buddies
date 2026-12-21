import { NextResponse } from 'next/server'
import { billingRow } from '@/lib/billing-server'
import { serviceClient, signedIn } from '@/lib/push-server'
import { stripeApi, stripeConfigured } from '@/lib/stripe'

// Cancel (or keep) the signed-in business's own subscription. Cancelling takes effect at the end of the
// period already paid for, so nothing is lost early and it can be undone until then.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function mine(request: Request) {
  const db = serviceClient()
  if (!db || !stripeConfigured()) return { error: json({ error: 'not_configured' }, 503) }
  const who = await signedIn(db, request)
  if (!who) return { error: json({ error: 'unauthorized', message: 'Please sign in again.' }, 401) }
  const row = await billingRow(db, who.businessId)
  return { subscription: row?.stripe_subscription_id || null }
}

function describe(sub: any) {
  if (!sub || ['canceled', 'incomplete_expired'].includes(sub.status)) return { subscribed: false }
  const end = sub.cancel_at || sub.current_period_end || sub.items?.data?.[0]?.current_period_end || null
  return { subscribed: true, cancelling: !!(sub.cancel_at_period_end || sub.cancel_at), endsAt: end ? new Date(end * 1000).toISOString() : null }
}

export async function GET(request: Request) {
  const m = await mine(request)
  if (m.error) return m.error
  if (!m.subscription) return json({ subscribed: false })
  const r = await stripeApi<any>('GET', `/subscriptions/${m.subscription}`)
  if (!r.ok) return json({ error: 'stripe', message: 'We could not check your subscription.' }, 502)
  return json(describe(r.data))
}

export async function POST(request: Request) {
  const m = await mine(request)
  if (m.error) return m.error
  if (!m.subscription) return json({ error: 'none', message: 'There is no subscription to cancel.' }, 400)
  const keep = (await request.json().catch(() => null))?.keep === true
  const r = await stripeApi<any>('POST', `/subscriptions/${m.subscription}`, { cancel_at_period_end: !keep })
  if (!r.ok) return json({ error: 'stripe', message: 'That did not work. Please try again.' }, 502)
  return json(describe(r.data))
}
