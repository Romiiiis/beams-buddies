// Signed "unsubscribe" links for reminder, review request and promotional emails. The link carries the customer id plus a signature only the
// server can make, so a link can only ever unsubscribe the customer it was sent to. Server-side only.
import { createHmac, timingSafeEqual } from 'crypto'
import { SITE_URL } from '@/lib/booking-token'

const secret = () => process.env.BOOKING_SECRET || process.env.CRON_SECRET || ''
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const sig = (id: string) => createHmac('sha256', secret()).update(`unsub:${id}`).digest('base64url').slice(0, 24)

export const unsubscribeConfigured = () => !!secret()

export function unsubscribeToken(customerId: string): string | undefined {
  return secret() && UUID.test(customerId) ? `${customerId}.${sig(customerId)}` : undefined
}

export const unsubscribePageUrl = (token: string) => `${SITE_URL}/unsubscribe/${token}`
export const unsubscribeApiUrl = (token: string) => `${SITE_URL}/api/unsubscribe?token=${encodeURIComponent(token)}`

/** The customer id inside a link, or null if the signature does not match. */
export function customerFromUnsubscribeToken(token: string): string | null {
  const [id, given] = String(token || '').split('.')
  if (!id || !given || !UUID.test(id) || !secret()) return null
  const want = Buffer.from(sig(id))
  const got = Buffer.from(given)
  return want.length === got.length && timingSafeEqual(want, got) ? id : null
}
