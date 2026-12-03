// Server-side only. Encrypts mailbox tokens before they are stored (AES-256-GCM) and signs the short-lived "state"
// value that travels through the Google / Microsoft sign-in, so the callback can trust who started it.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto'

/** EMAIL_TOKEN_KEY as pasted: trimmed, without quotes. Any long random string works. */
function rawKey(): string {
  return (process.env.EMAIL_TOKEN_KEY || '').trim().replace(/^["']|["']$/g, '').trim()
}

/** Length of the pasted value, for the setup message (never the value itself). */
export const rawKeyLength = () => rawKey().length

const reusedSecrets = () => [process.env.GOOGLE_CLIENT_SECRET, process.env.MICROSOFT_CLIENT_SECRET, process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.RESEND_API_KEY].filter(Boolean).map(v => String(v).trim())

/**
 * The 32-byte encryption key: a SHA-256 of the pasted string, so a long random string of any shape works (base64, hex,
 * a few characters of paste noise). It must be at least 32 characters and must not be another secret pasted by mistake.
 */
export function keyBytes(): Buffer {
  const raw = rawKey()
  if (raw.length < 32 || reusedSecrets().includes(raw)) return Buffer.alloc(0)
  return createHash('sha256').update(raw, 'utf8').digest()
}

function key(): Buffer {
  const buf = keyBytes()
  if (buf.length !== 32) throw new Error('EMAIL_TOKEN_KEY must be a long random string (at least 32 characters)')
  return buf
}

export const emailCryptoConfigured = () => keyBytes().length === 32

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
