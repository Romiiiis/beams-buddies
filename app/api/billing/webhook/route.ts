import { NextResponse } from 'next/server'
import { syncBilling } from '@/lib/billing-server'
import { serviceClient } from '@/lib/push-server'

// Stripe calls this when a subscription changes, so cancellations and failed cards show straight away.
// The body is only used to find which of OUR businesses to re-check; the state itself is then read from
// Stripe, so a made-up request can change nothing.

export async function POST(request: Request) {
  const db = serviceClient()
  if (!db) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  const event: any = await request.json().catch(() => null)
  const object = event?.data?.object
  const type = String(event?.type || '')
  let column = ''
  let value = ''
  if (type.startsWith('customer.subscription.')) { column = 'stripe_subscription_id'; value = String(object?.id || '') }
  else if (type.startsWith('invoice.')) { column = 'stripe_customer_id'; value = String(object?.customer || '') }
  else if (type.startsWith('checkout.session.')) { column = 'pending_session_id'; value = String(object?.id || '') }
  if (!column || !/^[A-Za-z0-9_]+$/.test(value)) return NextResponse.json({ received: true })
  const { data } = await db.from('business_billing').select('business_id').eq(column, value).limit(1)
  if (data?.[0]) await syncBilling(db, data[0].business_id, true)
  return NextResponse.json({ received: true })
}
