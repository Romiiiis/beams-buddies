import { NextResponse } from 'next/server'
import { applyPlan, billingRow, packChoice, type Choice } from '@/lib/billing-server'
import { serviceClient, signedIn } from '@/lib/push-server'
import { stripeApi, stripeConfigured } from '@/lib/stripe'
import { ADDONS, BUSINESS_CONTACT_MESSAGE, CUSTOM_SIZE, PLAN_NAMES, SIZES, addonMonthly, isAddonId, isCustomPrice, isPlanId, needsContact, planMonthly, type AddonId } from '@/lib/plan-pricing'

// A business that is already paying changes plan, team size, billing or add-ons. The existing Stripe subscription
// is updated, so Stripe takes the unused time off and charges only the difference to the card on file.
//   action "preview" -> what it would cost today, nothing is changed
//   action "apply"   -> make the change
// Prices are worked out here from lib/plan-pricing.ts, never taken from the browser.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

function readChoice(body: any): Choice | null {
  const plan = String(body?.plan || '')
  const size = Number(body?.size)
  let addons: string[] = Array.isArray(body?.addons) ? Array.from(new Set<string>(body.addons.map(String))) : []
  addons = addons.filter(a => !isCustomPrice(a, plan))
  if (!isPlanId(plan) || !Number.isInteger(size) || size < 0 || size >= CUSTOM_SIZE || !addons.every(isAddonId)) return null
  if (ADDONS.some(a => a.soon && addons.includes(a.id))) return null
  return { plan, size, billing: body?.billing === 'annual' ? 'annual' : 'monthly', addons }
}

// The lines of the new subscription: the plan first, then each add-on
function lines({ plan, size, billing, addons }: Choice) {
  const annual = billing === 'annual'
  const mult = annual ? 12 : 1
  return [
    { product: `jobuls_plan_${plan}_${size}`, name: `Jobuls ${PLAN_NAMES[plan]} (${SIZES[size].label})`, cents: Math.round(planMonthly(plan, size, annual) * mult * 100) },
    ...addons.map(a => ({ product: `jobuls_addon_${a}`, name: ADDONS.find(x => x.id === a)!.name, cents: Math.round(addonMonthly(a as AddonId, plan, annual) * mult * 100) })),
  ]
}

export async function POST(request: Request) {
  const db = serviceClient()
  if (!db || !stripeConfigured()) return json({ error: 'not_configured', message: 'Paying for a plan is not switched on yet.' }, 503)
  const who = await signedIn(db, request)
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  const body: any = await request.json().catch(() => null)
  const choice = readChoice(body)
  if (!choice) return json({ error: 'bad_request', message: 'Invalid request.' }, 400)
  const apply = body.action === 'apply'
  const { data: account } = await db.from('businesses').select('plan').eq('id', who.businessId).maybeSingle()
  if (needsContact(choice.plan, account?.plan)) return json({ error: 'contact_us', message: BUSINESS_CONTACT_MESSAGE }, 403)
  const trouble = json({ error: 'stripe', message: 'We could not check your subscription. Please try again.' }, 502)

  const row = await billingRow(db, who.businessId)
  if (!row?.stripe_subscription_id) return json({ mode: 'new' })
  const found = await stripeApi<any>('GET', `/subscriptions/${row.stripe_subscription_id}`)
  if (!found.ok) return found.status === 404 ? json({ mode: 'new' }) : trouble
  const sub = found.data
  // Stopped or unpaid subscriptions are replaced through checkout, where a new card can be entered
  if (!['active', 'trialing'].includes(sub.status)) return json({ mode: 'new' })

  const [{ data: biz }, { data: have }] = await Promise.all([
    db.from('businesses').select('plan, team_band, billing_interval').eq('id', who.businessId).single(),
    db.from('business_addons').select('addon').eq('business_id', who.businessId).eq('status', 'active').eq('source', 'stripe'),
  ])
  if (!biz) return trouble
  const current = (have || []).map(h => h.addon as string)
  const items: any[] = sub.items?.data || []
  const wanted = lines(choice)
  // An account moved to Business by hand can still be billed for its old plan, so it must be able to move to the Business price
  const billed = items.reduce((t, i) => t + Number(i.price?.unit_amount || 0) * Number(i.quantity || 1), 0)
  const oldPrice = choice.plan === 'business' && billed < wanted.reduce((t, l) => t + l.cents, 0)
  const same = !oldPrice && biz.plan === choice.plan && biz.team_band === SIZES[choice.size].band && biz.billing_interval === choice.billing && current.length === choice.addons.length && current.every(a => choice.addons.includes(a))
  const periodEnd = sub.current_period_end || items[0]?.current_period_end
  const info = { mode: 'change', same, current: { addons: current }, cancelling: !!(sub.cancel_at_period_end || sub.cancel_at), renewsAt: periodEnd ? new Date(periodEnd * 1000).toISOString() : null }
  if (same) return apply ? json({ ok: true }) : json(info)

  // The price shown is the price charged: applying reuses the moment the preview was worked out for
  const now = Math.floor(Date.now() / 1000)
  const prorationDate = apply ? Number(body.prorationDate) : now
  if (!Number.isInteger(prorationDate) || prorationDate > now + 60 || prorationDate < now - 1800) return json({ error: 'expired', message: 'This price is out of date. Refresh the page and try again.' }, 409)

  for (const line of wanted) {
    const made = await stripeApi<any>('POST', '/products', { id: line.product, name: line.name })
    if (!made.ok && made.data?.error?.code !== 'resource_already_exists') return trouble
  }
  const interval = choice.billing === 'annual' ? 'year' : 'month'
  const swap = [
    ...items.map(i => ({ id: i.id, deleted: true })),
    ...wanted.map(l => ({ quantity: 1, price_data: { currency: 'aud', product: l.product, unit_amount: l.cents, recurring: { interval } } })),
  ]

  if (!apply) {
    const preview = await stripeApi<any>('POST', '/invoices/create_preview', {
      customer: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id,
      subscription: sub.id,
      subscription_details: { items: swap, proration_behavior: 'always_invoice', proration_date: prorationDate },
    })
    if (!preview.ok) return json({ error: 'stripe', message: 'We could not work out the price. Please try again.' }, 502)
    return json({
      ...info,
      due: Math.max(0, preview.data.amount_due || 0) / 100,
      credit: Math.max(0, -(preview.data.total || 0)) / 100,
      renewAmount: wanted.reduce((t, l) => t + l.cents, 0) / 100,
      newPeriod: biz.billing_interval !== choice.billing,
      prorationDate,
    })
  }

  // If the card is declined, Stripe leaves the subscription exactly as it was
  const done = await stripeApi<any>('POST', `/subscriptions/${sub.id}`, {
    items: swap,
    proration_behavior: 'always_invoice',
    proration_date: prorationDate,
    payment_behavior: 'error_if_incomplete',
    cancel_at_period_end: false,
    metadata: { apply: packChoice(choice) },
  })
  if (!done.ok) {
    if (done.status === 402) return json({ error: 'card', message: 'Your card did not go through, so nothing has changed. Check the card or contact Jobuls.' }, 402)
    return json({ error: 'stripe', message: 'That did not work, so nothing has changed. Please try again.' }, 502)
  }
  if (await applyPlan(db, who.businessId, choice)) await stripeApi('POST', `/subscriptions/${sub.id}`, { 'metadata[apply]': '' })
  // Paid but not saved: check with Stripe again next time the app opens
  else await db.from('business_billing').update({ checked_at: null }).eq('business_id', who.businessId)
  return json({ ok: true })
}
