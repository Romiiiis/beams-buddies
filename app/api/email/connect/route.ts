import { adminDb, EMAIL_TESTER, json, whoIs } from '@/lib/email/accounts'
import { emailCryptoConfigured, rawKeyLength, signState } from '@/lib/email/crypto'
import { authUrl, providerConfigured, type Provider } from '@/lib/email/providers'

// Starts "connect my mailbox": returns the Google or Microsoft sign-in link for the signed-in person's business.

export async function POST(request: Request) {
  const who = await whoIs(request)
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (who.email !== EMAIL_TESTER) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const body = await request.json().catch(() => ({}))
  const provider = body.provider as Provider
  if (provider !== 'google' && provider !== 'microsoft') return json({ error: 'bad_request', message: 'Choose Google or Microsoft.' }, 400)
  // Say which setting is missing or wrong (names only, never values) so it is quick to fix
  const missing: string[] = []
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY')
  if (!process.env.EMAIL_TOKEN_KEY) missing.push('EMAIL_TOKEN_KEY')
  else if (!emailCryptoConfigured()) missing.push(`EMAIL_TOKEN_KEY (it is ${rawKeyLength()} characters; it needs at least 32 and must not be another secret)`)
  const idName = provider === 'google' ? 'GOOGLE_CLIENT_ID' : 'MICROSOFT_CLIENT_ID'
  const secretName = provider === 'google' ? 'GOOGLE_CLIENT_SECRET' : 'MICROSOFT_CLIENT_SECRET'
  if (!process.env[idName]) missing.push(idName)
  if (!process.env[secretName]) missing.push(secretName)
  if (missing.length || !adminDb() || !providerConfigured(provider)) {
    const label = provider === 'google' ? 'Gmail' : 'Outlook'
    return json({ error: 'not_configured', missing, message: missing.length ? `${label} is not set up yet. Missing or invalid in Vercel: ${missing.join(', ')}.` : `${label} is not set up for Jobyra yet.` }, 503)
  }
  return json({ url: authUrl(provider, signState({ u: who.userId, b: who.businessId, p: provider })) })
}
