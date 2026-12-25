import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { SITE_URL } from '@/lib/booking-token'
import { stripeApi, stripeConfigured } from '@/lib/stripe'
import { billingRow } from '@/lib/billing-server'
import { ADDONS, BUSINESS_CONTACT_MESSAGE, CUSTOM_SIZE, PLAN_NAMES, SIZES, addonMonthly, isAddonId, isCustomPrice, isPlanId, needsContact, planMonthly } from '@/lib/plan-pricing'

// A signed-in business owner pays for a plan (and add-ons) with Stripe Checkout, as a subscription.
// Prices are worked out here from lib/plan-pricing.ts, never taken from the browser.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  if (!stripeConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'not_configured', message: 'Paying for a plan is not switched on yet. Please contact Jobuls and we will set you up.' }, 503)
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)

  let body: any
  try { body = await request.json() } catch { return json({ error: 'bad_request', message: 'Invalid request.' }, 400) }
  const plan = String(body?.plan || '')
  const size = Number(body?.size)
  const annual = body?.billing === 'annual'
  const addons: string[] = Array.isArray(body?.addons) ? Array.from(new Set(body.addons.map(String))) : []
  // An add-on with a custom price on this plan is arranged by hand, so it is never charged here
  addons.splice(0, addons.length, ...addons.filter(a => !isCustomPrice(a, String(body?.plan))))
  if (!isPlanId(plan) || !Number.isInteger(size) || size < 0 || size >= CUSTOM_SIZE || !addons.every(isAddonId)) return json({ error: 'bad_request', message: 'Invalid request.' }, 400)
  // Add-ons that are not built yet are never sold, whatever the browser sends
  const unbuilt = ADDONS.find(a => a.soon && addons.includes(a.id))
  if (unbuilt) return json({ error: 'coming_soon', message: `${unbuilt.name} is coming soon and cannot be bought yet.` }, 400)

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: auth, error: authError } = await anon.auth.getUser(token)
  if (authError || !auth.user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  const { data: userRow } = await anon.from('users').select('business_id').eq('id', auth.user.id).single()
  if (!userRow?.business_id) return json({ error: 'forbidden', message: 'No business found for this account.' }, 403)
  const { data: current } = await anon.from('businesses').select('plan').eq('id', userRow.business_id).maybeSingle()
  if (needsContact(plan, current?.plan)) return json({ error: 'contact_us', message: BUSINESS_CONTACT_MESSAGE }, 403)

  const interval = annual ? 'year' : 'month'
  const mult = annual ? 12 : 1
  const line = (name: string, monthly: number, i: number) => ({
    [`line_items[${i}][quantity]`]: 1,
    [`line_items[${i}][price_data][currency]`]: 'aud',
    [`line_items[${i}][price_data][unit_amount]`]: Math.round(monthly * mult * 100),
    [`line_items[${i}][price_data][recurring][interval]`]: interval,
    [`line_items[${i}][price_data][product_data][name]`]: name,
  })
  let params: Record<string, unknown> = {
    mode: 'subscription',
    client_reference_id: userRow.business_id,
    success_url: `${SITE_URL}/dashboard/checkout?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}/dashboard/checkout?plan=${plan}&size=${size}&billing=${annual ? 'annual' : 'monthly'}`,
    'metadata[business_id]': userRow.business_id,
    'metadata[plan]': plan,
    'metadata[size]': size,
    'metadata[billing]': annual ? 'annual' : 'monthly',
    'metadata[addons]': addons.join(','),
    'subscription_data[metadata][business_id]': userRow.business_id,
  }
  params = { ...params, ...line(`Jobuls ${PLAN_NAMES[plan]} (${SIZES[size].label})`, planMonthly(plan, size, annual), 0) }
  addons.forEach((a, i) => { params = { ...params, ...line(ADDONS.find(x => x.id === a)!.name, addonMonthly(a as any, plan, annual), i + 1) } })

  // The line items above are already flat keys, so send them straight to Stripe
  const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const known = await billingRow(db, userRow.business_id)
  // A business already paying has its subscription changed instead, so it is never charged for two
  if (known?.stripe_subscription_id) {
    const sub = await stripeApi<any>('GET', `/subscriptions/${known.stripe_subscription_id}`)
    if (sub.ok && ['active', 'trialing'].includes(sub.data.status)) return json({ error: 'has_subscription', message: 'You already have a subscription. Refresh this page to change it.' }, 409)
    if (!sub.ok && sub.status !== 404) return json({ error: 'stripe', message: 'Checkout could not start. Please try again.' }, 502)
  }
  if (known?.stripe_customer_id) params.customer = known.stripe_customer_id
  const res = await stripeApi<any>('POST', '/checkout/sessions', params)
  if (!res.ok || !res.data?.url) return json({ error: 'stripe', message: res.data?.error?.message || 'Checkout could not start. Please try again.' }, 502)
  const { error: saveError } = await db.from('business_billing').upsert({ business_id: userRow.business_id, pending_session_id: res.data.id, pending_at: new Date().toISOString() })
  if (saveError) return json({ error: 'failed', message: 'Checkout could not start. Please try again.' }, 500)
  return json({ ok: true, url: res.data.url })
}
