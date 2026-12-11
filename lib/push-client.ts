// Turning phone notifications on and off from this device.

import { supabase } from '@/lib/supabase'

export type PushState =
  | 'loading'
  | 'on'
  | 'off'
  /** The person said no; only the device's own settings can undo that. */
  | 'blocked'
  /** iPhone and iPad allow notifications only once the app is on the Home Screen. */
  | 'install'
  | 'unsupported'

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function isAppleMobile() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

async function current(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/')
  return registration ? registration.pushManager.getSubscription() : null
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return typeof navigator !== 'undefined' && isAppleMobile() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const sub = await current().catch(() => null)
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

async function call(path: string, method: string, body?: unknown) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Please sign in again.')
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error('That did not work. Please try again.')
  return res.json()
}

function keyBytes(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(window.atob(padded), c => c.charCodeAt(0))
}

/** Must be called straight from a tap, or the permission question is not allowed to appear. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  const registration = await navigator.serviceWorker.ready
  const { publicKey } = await call('/api/push', 'GET')
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }))
  await call('/api/push', 'POST', { subscription: subscription.toJSON() })
  return 'on'
}

/** Also used when signing out, so a signed-out phone stops hearing about the business. */
export async function disablePush(): Promise<void> {
  if (!supported()) return
  const subscription = await current()
  if (!subscription) return
  await call('/api/push', 'DELETE', { endpoint: subscription.endpoint }).catch(() => null)
  await subscription.unsubscribe()
}

export async function testPush(): Promise<void> {
  const subscription = await current()
  if (!subscription) throw new Error('Turn notifications on first.')
  await call('/api/push/test', 'POST', { endpoint: subscription.endpoint })
}
