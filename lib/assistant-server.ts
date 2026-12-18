// Shared by the assistant's server routes: sign-in check, plan check and the Supabase client that acts as the person.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { checkFeature, lockedMessage } from '@/lib/entitlements'

export const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status })

export type Signed = { db: SupabaseClient; userId: string; businessId: string }

/** The person's own Supabase session, so every query below runs under the normal business-scoped rules. */
export async function signedIn(request: Request): Promise<Signed | Response> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: auth, error } = await db.auth.getUser(token)
  if (error || !auth.user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  const { data: row } = await db.from('users').select('business_id').eq('id', auth.user.id).single()
  if (!row?.business_id) return json({ error: 'forbidden', message: 'No business found for this account.' }, 403)
  if (!(await checkFeature(db, row.business_id as string, 'ai_assistant'))) {
    return json({ error: 'feature_locked', message: lockedMessage('ai_assistant') }, 403)
  }
  return { db, userId: auth.user.id, businessId: row.business_id as string }
}
