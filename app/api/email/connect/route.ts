import { adminDb, EMAIL_TESTER, json, whoIs } from '@/lib/email/accounts'
import { emailCryptoConfigured, signState } from '@/lib/email/crypto'
import { authUrl, providerConfigured, type Provider } from '@/lib/email/providers'

// Starts "connect my mailbox": returns the Google or Microsoft sign-in link for the signed-in person's business.

export async function POST(request: Request) {
  const who = await whoIs(request)
  if (!who) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401)
  if (who.email !== EMAIL_TESTER) return json({ error: 'forbidden', message: 'Email is not switched on for this account yet.' }, 403)
  const body = await request.json().catch(() => ({}))
  const provider = body.provider as Provider
  if (provider !== 'google' && provider !== 'microsoft') return json({ error: 'bad_request', message: 'Choose Google or Microsoft.' }, 400)
  if (!adminDb() || !emailCryptoConfigured() || !providerConfigured(provider)) {
    return json({ error: 'not_configured', message: `${provider === 'google' ? 'Gmail' : 'Outlook'} is not set up for Jobyra yet.` }, 503)
  }
  return json({ url: authUrl(provider, signState({ u: who.userId, b: who.businessId, p: provider })) })
}
