import { NextResponse } from 'next/server'
import { isPushEndpoint, pushConfig, sendPush, serviceClient, signedIn } from '@/lib/push-server'

// "Send a test" next to the notifications switch: one message to the device asking for it.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const db = serviceClient()
  const user = db && (await signedIn(db, request))
  if (!db || !user) return json({ error: 'unauthorized' }, 401)
  const endpoint = (await request.json().catch(() => null))?.endpoint
  if (!isPushEndpoint(endpoint)) return json({ error: 'bad_request' }, 400)
  const [config, { data }] = await Promise.all([
    pushConfig(db),
    db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('endpoint', endpoint).eq('user_id', user.userId),
  ])
  if (!config) return json({ error: 'not_configured' }, 503)
  const sent = await sendPush(db, config, data || [], { title: 'Jobyra', body: 'Notifications are on for this device.', url: '/dashboard', tag: 'test' })
  return sent ? json({ ok: true }) : json({ error: 'failed' }, 502)
}
