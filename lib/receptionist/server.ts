// Finding the right business, and checking it may use the receptionist. Server only: uses the service-role key,
// so every query here is limited to one business on purpose.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { checkFeature, lockedMessage } from '@/lib/entitlements'
import { serviceClient, signedIn } from '@/lib/push-server'
import { safeZone } from '@/lib/booking-slots'
import { cleanSettings, type ReceptionistSettings } from '@/lib/receptionist/settings'
import { toE164 } from '@/lib/receptionist/phone'
import type { PromptBusiness } from '@/lib/receptionist/prompt'

export { serviceClient }

export const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export type BusinessContext = {
  id: string
  business: PromptBusiness & { name: string; timezone: string }
  settings: ReceptionistSettings
  /** The number assigned to this business, or null until the Jobuls owner gives it one. */
  number: string | null
}

export async function loadBusiness(db: SupabaseClient, businessId: string, number?: string | null): Promise<BusinessContext | null> {
  const [{ data: business }, { data: settings }, assigned] = await Promise.all([
    db.from('businesses').select('name, industry, phone, website, timezone').eq('id', businessId).maybeSingle(),
    db.from('receptionist_settings').select('*').eq('business_id', businessId).maybeSingle(),
    number !== undefined ? Promise.resolve(number) : db.from('receptionist_numbers').select('phone_number').eq('business_id', businessId).maybeSingle().then(r => (r.data?.phone_number as string | undefined) ?? null),
  ])
  if (!business) return null
  const b = business as PromptBusiness
  return {
    id: businessId,
    business: { ...b, name: b.name || '', timezone: safeZone(b.timezone) },
    settings: cleanSettings(settings),
    number: assigned,
  }
}

/** Which business was rung or texted. */
export async function businessForNumber(db: SupabaseClient, rang: unknown): Promise<BusinessContext | null> {
  const number = toE164(rang)
  if (!number) return null
  const { data } = await db.from('receptionist_numbers').select('business_id').eq('phone_number', number).maybeSingle()
  return data?.business_id ? loadBusiness(db, data.business_id as string, number) : null
}

/** Switched on by the business, and the add-on is active. */
export async function canAnswer(db: SupabaseClient, ctx: BusinessContext): Promise<boolean> {
  return ctx.settings.enabled && (await checkFeature(db, ctx.id, 'ai_receptionist'))
}

export type Owner = { userId: string; businessId: string; admin: SupabaseClient; asUser: SupabaseClient }

/** A signed-in person using the Receptionist page. `asUser` obeys the normal rules; `admin` is for server-only tables. */
export async function ownerRequest(request: Request, { needsAddon = true } = {}): Promise<Owner | Response> {
  const admin = serviceClient()
  if (!admin) return json({ error: 'not_configured', message: 'The server is not set up yet.' }, 503)
  const who = await signedIn(admin, request)
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (needsAddon && !(await checkFeature(admin, who.businessId, 'ai_receptionist'))) {
    return json({ error: 'feature_locked', message: lockedMessage('ai_receptionist') }, 403)
  }
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const asUser = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return { userId: who.userId, businessId: who.businessId, admin, asUser }
}
