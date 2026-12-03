// Server-side only. Encrypts mailbox tokens before they are stored (AES-256-GCM) and signs the short-lived "state"
// value that travels through the Google / Microsoft sign-in, so the callback can trust who started it.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'crypto'

function key(): Buffer {
  const raw = process.env.EMAIL_TOKEN_KEY || ''
  const buf = Buffer.from(raw, 'base64')
  if (buf.length !== 32) throw new Error('EMAIL_TOKEN_KEY must be 32 bytes, base64 encoded')
  return buf
}

export const emailCryptoConfigured = () => Buffer.from(process.env.EMAIL_TOKEN_KEY || '', 'base64').length === 32

export function encryptToken(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), enc].map(b => b.toString('base64url')).join('.')
}

export function decryptToken(stored: string): string {
  const [iv, tag, enc] = stored.split('.').map(p => Buffer.from(p, 'base64url'))
  const d = createDecipheriv('aes-256-gcm', key(), iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8')
}

const stateSecret = () => process.env.EMAIL_TOKEN_KEY || process.env.CRON_SECRET || ''

export type OAuthState = { u: string; b: string; p: 'google' | 'microsoft'; t: number }

export function signState(s: Omit<OAuthState, 't'>): string {
  const body = Buffer.from(JSON.stringify({ ...s, t: Date.now() })).toString('base64url')
  const sig = createHmac('sha256', stateSecret()).update(body).digest('base64url')
  return `${body}.${sig}`
}

/** The state if the signature matches and it is under 15 minutes old, otherwise null. */
export function verifyState(value: string): OAuthState | null {
  const [body, sig] = String(value || '').split('.')
  if (!body || !sig || !stateSecret()) return null
  const want = Buffer.from(createHmac('sha256', stateSecret()).update(body).digest('base64url'))
  const got = Buffer.from(sig)
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OAuthState
    if (!s || (s.p !== 'google' && s.p !== 'microsoft') || typeof s.u !== 'string' || typeof s.b !== 'string' || Date.now() - s.t > 15 * 60 * 1000) return null
    return s
  } catch {
    return null
  }
}
