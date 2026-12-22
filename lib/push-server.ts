// Server side of phone notifications. Uses the service-role key, so only import this from API routes.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import { APP_URL } from '@/lib/brand'

export type PushMessage = { title: string; body: string; url: string; tag?: string }

type Config = { public_key: string; private_key: string; hook_secret: string }
type Subscription = { endpoint: string; p256dh: string; auth: string }

// Only the browsers' own push services: a saved address must never make the server call somewhere else
const PUSH_HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/]

export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && PUSH_HOSTS.some(host => host.test(url.hostname))
  } catch {
    return false
  }
}

export function serviceClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return null
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', key, { auth: { persistSession: false, autoRefreshToken: false } })
}

/** The signed-in user behind a request's bearer token, and their business. */
export async function signedIn(db: SupabaseClient, request: Request): Promise<{ userId: string; businessId: string } | null> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) return null
  const { data: row } = await db.from('users').select('business_id').eq('id', data.user.id).single()
  return row?.business_id ? { userId: data.user.id, businessId: row.business_id as string } : null
}

export async function pushConfig(db: SupabaseClient): Promise<Config | null> {
  const read = () => db.from('push_config').select('public_key, private_key, hook_secret').eq('id', 1).single()
  let { data } = await read()
  if (!data) return null
  if (!data.public_key || !data.private_key) {
    const keys = webpush.generateVAPIDKeys()
    // Only fills an empty row, so two requests at once cannot swap the pair under each other
    await db.from('push_config').update({ public_key: keys.publicKey, private_key: keys.privateKey }).eq('id', 1).is('public_key', null)
    ;({ data } = await read())
  }
  return data?.public_key && data.private_key ? (data as Config) : null
}

/** Sends to each device and forgets the ones that no longer exist. Returns how many were accepted. */
export async function sendPush(db: SupabaseClient, config: Config, devices: Subscription[], message: PushMessage): Promise<number> {
  const results = await Promise.all(
    devices.filter(d => isPushEndpoint(d.endpoint)).map(async d => {
      try {
        await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(message), {
          vapidDetails: { subject: APP_URL, publicKey: config.public_key, privateKey: config.private_key },
          TTL: 24 * 60 * 60,
          urgency: 'high',
          timeout: 7000,
        })
        return 1
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('endpoint', d.endpoint)
        return 0
      }
    })
  )
  return results.reduce<number>((a, b) => a + b, 0)
}
