// For API routes that act as the signed-in person (their own token, so the database rules still apply).

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Area } from '@/lib/team-access'

/** The business this person may act for: their own, or one whose owner ticked one of these areas for them. */
export async function businessFor(db: SupabaseClient, userId: string, areas: Area[]): Promise<string | null> {
  const { data: own } = await db.from('users').select('business_id').eq('id', userId).maybeSingle()
  if (own?.business_id) return own.business_id as string
  const { data } = await db.rpc('team_business', { p_any: areas })
  return (data as string | null) || null
}
