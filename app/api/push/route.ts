import { NextResponse } from 'next/server'
import { isPushEndpoint, pushConfig, serviceClient, signedIn } from '@/lib/push-server'

// Turning notifications on and off for one device.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** The public half of the signing pair, which a device needs before it can subscribe. */
export async function GET(request: Request) {
  const db = serviceClient()
  if (!db || !(await signedIn(db, request))) return json({ error: 'unauthorized' }, 401)
  const config = await pushConfig(db)
  return config ? json({ publicKey: config.public_key }) : json({ error: 'not_configured' }, 503)
}

export async function POST(request: Request) {
  const db = serviceClient()
  const user = db && (await signedIn(db, request))
  if (!db || !user) return json({ error: 'unauthorized' }, 401)
  const sub = (await request.json().catch(() => null))?.subscription
  const { p256dh, auth } = sub?.keys || {}
  if (!isPushEndpoint(sub?.endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) {
    return json({ error: 'bad_request' }, 400)
  }
  // One row per device: signing in as someone else on the same phone moves it to them
  const { error } = await db
    .from('push_subscriptions')
    .upsert({ endpoint: sub.endpoint, p256dh, auth, user_id: user.userId, business_id: user.businessId }, { onConflict: 'endpoint' })
  return error ? json({ error: 'failed' }, 500) : json({ ok: true })
}

export async function DELETE(request: Request) {
  const db = serviceClient()
  const user = db && (await signedIn(db, request))
  if (!db || !user) return json({ error: 'unauthorized' }, 401)
  const endpoint = (await request.json().catch(() => null))?.endpoint
  if (!isPushEndpoint(endpoint)) return json({ error: 'bad_request' }, 400)
  const { error } = await db.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', user.userId)
  return error ? json({ error: 'failed' }, 500) : json({ ok: true })
}
