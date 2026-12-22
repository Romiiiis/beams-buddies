import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { customerFromUnsubscribeToken } from '@/lib/unsubscribe-token'

// Public. A customer reaches this from the unsubscribe link in a reminder or promotional email (or their mail app's own
// unsubscribe button, which POSTs here). There is no signed-in user, so it uses the service-role key and only ever
// touches the one customer named in the signed link.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

function admin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return key ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', key, { auth: { persistSession: false, autoRefreshToken: false } }) : null
}

async function lookup(token: string) {
  const id = customerFromUnsubscribeToken(token)
  const db = admin()
  if (!id || !db) return { id: null, db, name: '', done: false }
  const { data } = await db.from('customers').select('business_id, marketing_unsubscribed_at').eq('id', id).maybeSingle()
  if (!data) return { id: null, db, name: '', done: false }
  const { data: b } = await db.from('businesses').select('name').eq('id', (data as any).business_id).maybeSingle()
  return { id, db, name: String((b as any)?.name || ''), done: !!(data as any).marketing_unsubscribed_at }
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') || ''
  const r = await lookup(token)
  if (!r.id) return json({ error: 'invalid', message: 'This unsubscribe link is not valid.' }, 404)
  return json({ business: r.name, unsubscribed: r.done })
}

export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get('token') || (await request.json().catch(() => ({}))).token || ''
  const r = await lookup(String(token))
  if (!r.id || !r.db) return json({ error: 'invalid', message: 'This unsubscribe link is not valid.' }, 404)
  if (!r.done) {
    const { error } = await r.db.from('customers').update({ marketing_unsubscribed_at: new Date().toISOString() }).eq('id', r.id)
    if (error) return json({ error: 'failed', message: 'Something went wrong. Please try again.' }, 500)
  }
  return json({ ok: true, business: r.name })
}
