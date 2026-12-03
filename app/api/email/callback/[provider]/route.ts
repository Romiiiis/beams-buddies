import { SITE_URL } from '@/lib/booking-token'
import { adminDb } from '@/lib/email/accounts'
import { encryptToken, verifyState } from '@/lib/email/crypto'
import { exchangeCode, profileEmail, type Provider } from '@/lib/email/providers'

// Where Google or Microsoft sends the person back after they approve. The signed "state" proves which business
// started it. The tokens are encrypted before they are saved and are never shown to the browser.

const back = (result: string) => Response.redirect(`${SITE_URL}/dashboard/settings?email=${result}#email-section`, 302)

export async function GET(request: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params
  const url = new URL(request.url)
  const p = provider as Provider
  if (p !== 'google' && p !== 'microsoft') return back('failed')
  if (url.searchParams.get('error')) return back('cancelled')

  const state = verifyState(url.searchParams.get('state') || '')
  const code = url.searchParams.get('code') || ''
  const db = adminDb()
  if (!state || state.p !== p || !code || !db) return back('failed')

  try {
    const t = await exchangeCode(p, code)
    const email = await profileEmail(p, t.access_token)
    const { data: acct, error } = await db.from('email_accounts')
      .upsert({ business_id: state.b, provider: p, email, status: 'active', connected_by: state.u }, { onConflict: 'business_id,provider,email' })
      .select('id').single()
    if (error || !acct) return back('failed')
    const { data: existing } = await db.from('email_account_secrets').select('refresh_token').eq('account_id', acct.id).maybeSingle()
    // Google only returns a refresh token the first time; keep the old one if this sign-in did not include a new one
    const refresh = t.refresh_token ? encryptToken(t.refresh_token) : existing?.refresh_token
    if (!refresh) return back('failed')
    await db.from('email_account_secrets').upsert({
      account_id: acct.id,
      access_token: encryptToken(t.access_token),
      refresh_token: refresh,
      expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    })
    return back('connected')
  } catch {
    return back('failed')
  }
}
