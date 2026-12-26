import { supabase } from './supabase'

// One shared, remembered lookup of "who is this user and which business are they in".
// Every page used to ask the database this itself before it could fetch anything else, which made
// each page wait for two round trips in a row. Now it is asked once, remembered on this device,
// and refreshed quietly in the background. (Row-level security still decides what data is visible,
// so a stale value can never expose another business's data.)

/** access is set only for a team member who has been given more than their own jobs. */
export type UserRow = { business_id: string; full_name: string | null; role_title: string | null; access?: string[] }

const memory = new Map<string, Promise<{ data: UserRow | null }>>()
const key = (id: string) => `jobuls_user_${id}`

function readCache(id: string): UserRow | null {
  try {
    const raw = localStorage.getItem(key(id))
    return raw ? (JSON.parse(raw) as UserRow) : null
  } catch {
    return null
  }
}

async function fetchFresh(id: string): Promise<{ data: UserRow | null }> {
  const own = await supabase.from('users').select('business_id, full_name, role_title').eq('id', id).maybeSingle()
  let data = (own.data as UserRow | null) ?? null
  if (!data && !own.error) {
    // A team member with something ticked on the Team page
    const team = await supabase.rpc('my_access')
    const mine = (team.data as { business_id: string; name: string; access: string[] }[] | null)?.[0]
    if (mine) data = { business_id: mine.business_id, full_name: mine.name, role_title: null, access: mine.access }
    else if (!team.error) {
      try {
        localStorage.removeItem(key(id))
      } catch {}
    }
  }
  if (data) {
    try {
      localStorage.setItem(key(id), JSON.stringify(data))
    } catch {}
  }
  return { data }
}

export function getUserRow(userId: string): Promise<{ data: UserRow | null }> {
  const existing = memory.get(userId)
  if (existing) return existing

  const cached = readCache(userId)
  let p: Promise<{ data: UserRow | null }>
  if (cached) {
    p = Promise.resolve({ data: cached })
    fetchFresh(userId).catch(() => {})
  } else {
    p = fetchFresh(userId).then(r => {
      if (!r.data) memory.delete(userId)
      return r
    })
  }
  memory.set(userId, p)
  return p
}
