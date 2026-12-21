import { NextResponse } from 'next/server'
import { syncBilling } from '@/lib/billing-server'
import { serviceClient, signedIn } from '@/lib/push-server'

// The app asks this when it opens: catch up with Stripe for the signed-in business only.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const db = serviceClient()
  if (!db) return json({ error: 'not_configured' }, 503)
  const who = await signedIn(db, request)
  if (!who) return json({ error: 'unauthorized' }, 401)
  return json({ ok: true, ...(await syncBilling(db, who.businessId)) })
}
