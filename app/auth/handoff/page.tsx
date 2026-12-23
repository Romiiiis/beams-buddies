'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { AuthShell } from '../../login/AuthShell'

// Where the marketing site's sign-up sends a new person. They arrive either
//  - with a session in the URL hash (email and password sign-up on the website), or
//  - with ?provider=google|apple (the Google / Apple buttons), or
//  - back from Google / Apple with the session in the URL.
// Either way: take the session, create their business the first time, and open the app.
// Nobody is asked to check their email.

function Handoff() {
  const router = useRouter()
  const params = useSearchParams()
  const started = useRef(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (started.current) return
    started.current = true

    async function run() {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
      const access = hash.get('access_token')
      const refresh = hash.get('refresh_token')
      if (access && refresh) {
        // Tokens must not stay in the address bar or browser history
        window.history.replaceState(null, '', window.location.pathname)
        const { error: sessionError } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh })
        if (sessionError) { setError('That sign-up link has expired. Please log in.'); return }
      }

      const provider = params.get('provider')
      if (provider === 'google' || provider === 'apple') {
        // Coming back from Google / Apple the URL carries a code or tokens and no ?provider. Arriving WITH ?provider
        // means the person just pressed the button: never reuse a session already on this device. Sign out first and
        // send them through Google's / Apple's own account choice and consent screen.
        // This device only: the same account stays signed in on the person's other phones and computers.
        await supabase.auth.signOut({ scope: 'local' })
        // If the provider is not switched on yet, say so here instead of landing on a raw error page
        try {
          const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '' } })
          const settings = await res.json()
          if (settings?.external && settings.external[provider] === false) {
            setError(`${provider === 'google' ? 'Google' : 'Apple'} sign-up is not switched on yet. Please use your email and password.`)
            return
          }
        } catch { /* fall through and let the sign-in attempt report any problem */ }
        const { error: oauthError } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: `${window.location.origin}/auth/handoff`,
            queryParams: provider === 'google' ? { prompt: 'select_account consent' } : undefined,
          },
        })
        if (oauthError) setError(`${provider === 'google' ? 'Google' : 'Apple'} sign-up is not switched on yet. Use your email and password instead.`)
        return
      }

      const { data } = await supabase.auth.getSession()
      const session = data.session
      if (!session) { router.replace('/login'); return }

      // New business and owner row are created server-side the first time (it only ever makes a brand new business).
      // Anyone whose business has no name yet (Google / Apple sign-ups) answers the three setup pages first.
      let { data: row } = await supabase.from('users').select('business_id').eq('id', session.user.id).maybeSingle()
      if (!row) {
        const { error: setupError } = await supabase.rpc('bootstrap_my_business')
        if (setupError?.message.includes('staff_account')) { router.replace('/staff'); return }
        if (setupError) { setError(`Account setup failed: ${setupError.message}`); return }
        row = (await supabase.from('users').select('business_id').eq('id', session.user.id).maybeSingle()).data
      }
      const { data: biz } = row ? await supabase.from('businesses').select('name').eq('id', row.business_id).maybeSingle() : { data: null }
      router.replace(biz?.name ? '/dashboard' : '/auth/welcome')
    }

    run()
  }, [params, router])

  return (
    <AuthShell title={error ? 'Something went wrong' : 'Setting up your account'} subtitle={error || 'One moment while we open Jobuls.'}>
      {error && <div className="auth-form"><a className="auth-btn" href="/login" style={{ textAlign: 'center', textDecoration: 'none' }}>Go to log in</a></div>}
    </AuthShell>
  )
}

export default function HandoffPage() {
  return <Suspense fallback={null}><Handoff /></Suspense>
}
