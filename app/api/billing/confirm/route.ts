import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { stripeApi, stripeConfigured } from '@/lib/stripe'
import { activateSession } from '@/lib/billing-server'

// The customer comes back from Stripe with a session id. We ask Stripe whether it was paid and, if so, switch the
// plan and add-ons on straight away. Safe to run twice. Only the business the session was made for can confirm it.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!stripeConfigured() || !key) return json({ error: 'not_configured', message: 'Not switched on yet.' }, 503)
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  let sessionId = ''
  try { sessionId = String((await request.json())?.session || '') } catch { return json({ error: 'bad_request', message: 'Invalid request.' }, 400) }
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return json({ error: 'bad_request', message: 'Invalid request.' }, 400)

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: auth, error: authError } = await anon.auth.getUser(token)
  if (authError || !auth.user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  const { data: userRow } = await anon.from('users').select('business_id').eq('id', auth.user.id).single()
  if (!userRow?.business_id) return json({ error: 'forbidden', message: 'No business found for this account.' }, 403)

  const r = await stripeApi<any>('GET', `/checkout/sessions/${sessionId}`)
  if (!r.ok) return json({ error: 'stripe', message: 'We could not check that payment. Please try again.' }, 502)
  const s = r.data
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const result = await activateSession(db, userRow.business_id, s)
  if (result === 'unpaid') return json({ ok: true, paid: false })
  if (result === 'bad') return json({ error: 'bad_session', message: 'That payment could not be matched to a plan.' }, 422)
  if (result === 'failed') return json({ error: 'failed', message: 'Your payment went through but the plan did not switch on yet. It will be checked again shortly.' }, 500)
  return json({ ok: true, paid: true, plan: String(s.metadata?.plan || '') })
}
