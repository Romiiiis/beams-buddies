'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { AuthShell, AuthField, LockIcon } from '../login/AuthShell'

// Where a team invite email lands: choose a password, then straight to your jobs.
export default function JoinPage() {
  const router = useRouter()
  const [token, setToken] = useState('')
  const [invite, setInvite] = useState<{ email: string; name: string; business: string } | null>(null)
  const [gone, setGone] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token') || ''
    fetch(`/api/staff/join?token=${encodeURIComponent(t)}`).then(async r => {
      const out = await r.json().catch(() => ({}))
      if (r.ok) { setToken(t); setInvite(out) } else setGone(out.message || 'This invite link does not work.')
    }).catch(() => setGone('We could not check your invite. Check your connection and try again.'))
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError('Use at least 8 characters.')
    if (password !== confirm) return setError('The two passwords don’t match.')
    setBusy(true)
    const res = await fetch('/api/staff/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, password }) }).catch(() => null)
    const out = await res?.json().catch(() => null)
    if (!res?.ok) { setBusy(false); return setError(out?.message || 'That did not work. Please try again.') }
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: out.email, password })
    router.replace(signInError ? '/login' : '/staff')
  }

  if (gone) return (
    <AuthShell title="Invite not available" subtitle={gone}>
      <button type="button" className="auth-btn" onClick={() => router.push('/login')}>Go to log in</button>
    </AuthShell>
  )
  if (!invite) return <AuthShell title="Checking your invite" subtitle="One moment.">{null}</AuthShell>

  return (
    <AuthShell title={`Join ${invite.business || 'your team'}`} subtitle={`Choose a password for ${invite.email}.`}>
      <form className="auth-form" onSubmit={submit}>
        {error && <div className="auth-msg err" role="alert">{error}</div>}
        <AuthField icon={<LockIcon />} type="password" autoComplete="new-password" placeholder="New password" label="New password" value={password} onChange={setPassword} />
        <AuthField icon={<LockIcon />} type="password" autoComplete="new-password" placeholder="Repeat password" label="Repeat password" value={confirm} onChange={setConfirm} />
        <button type="submit" className="auth-btn" disabled={busy}>{busy ? 'Setting up...' : 'Create my login'}</button>
      </form>
    </AuthShell>
  )
}
