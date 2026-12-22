'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { AuthShell, AuthField, MailIcon, LockIcon } from './AuthShell'
import { declineFaceId, enableFaceId, faceIdDeclined, faceIdEnabled, faceIdLabel, faceIdSupported, verifyFaceId } from '@/lib/biometric'

const CONTACT = 'https://mail.google.com/mail/?view=cm&to=hello@beamsmarketing.com.au'

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'forgot'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [lockedUser, setLockedUser] = useState('')
  const [offer, setOffer] = useState<{ uid: string; email: string } | null>(null)
  const [label, setLabel] = useState('Face ID')

  // Already signed in on this device (e.g. reopening the app from the home screen). Without Face ID turned on, go
  // straight to the dashboard. With it on, stay here and show the "Use Face ID" button under the password form, so the
  // app only opens once the phone recognises you.
  useEffect(() => {
    setLabel(faceIdLabel())
    supabase.auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id
      if (!uid) return
      if (faceIdEnabled(uid)) setLockedUser(uid)
      else router.replace('/dashboard')
    })
  }, [router])

  async function useFaceId() {
    setError('')
    setLoading(true)
    const ok = await verifyFaceId(lockedUser)
    setLoading(false)
    if (ok) router.replace('/dashboard')
    else setError(`${label === 'Face ID' ? 'Face ID' : 'Your fingerprint or face'} did not recognise you. Try again, or use your password.`)
  }

  async function turnOn() {
    if (!offer) return
    setLoading(true)
    const ok = await enableFaceId(offer.uid, offer.email)
    setLoading(false)
    if (!ok) { setError('That did not work. You can turn it on later in Settings.'); return }
    router.push('/dashboard')
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setError(error.message === 'Invalid login credentials' ? 'That email and password don’t match. Please try again.' : error.message)
      setLoading(false)
      return
    }
    const uid = data.user?.id
    if (uid && !faceIdEnabled(uid) && !faceIdDeclined(uid) && (await faceIdSupported())) {
      setLoading(false)
      setOffer({ uid, email: email.trim() })
      return
    }
    router.push('/dashboard')
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await fetch('/api/auth/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) }).catch(() => null)
    setLoading(false)
    if (!res?.ok) {
      const out = await res?.json().catch(() => null)
      setError(out?.message || 'The email could not be sent. Please try again.')
      return
    }
    // Same message whether or not the email has an account, so accounts can't be probed
    setSent(true)
  }

  if (offer) {
    return (
      <AuthShell title={`Use ${label} next time?`} subtitle={`Open Jobuls with ${label === 'Face ID' ? 'Face ID' : label} instead of typing your password. You can change this any time in Settings.`}>
        <div className="auth-form">
          {error && <div className="auth-msg err" role="alert">{error}</div>}
          <button type="button" className="auth-btn" disabled={loading} onClick={turnOn}>{loading ? 'Waiting…' : `Turn on ${label}`}</button>
          <button type="button" className="auth-btn alt" disabled={loading} onClick={() => { declineFaceId(offer.uid); router.push('/dashboard') }}>Not now</button>
        </div>
      </AuthShell>
    )
  }

  if (mode === 'forgot') {
    return (
      <AuthShell title="Reset your password" subtitle="Enter your email and we’ll send you a link to choose a new password.">
        {sent ? (
          <div className="auth-form">
            <div className="auth-msg ok" role="status">
              If <b>{email.trim()}</b> has a Jobuls account, a reset link is on its way. Check your inbox (and spam folder).
            </div>
            <button type="button" className="auth-btn" onClick={() => { setMode('login'); setSent(false) }}>
              Back to log in
            </button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleReset}>
            <AuthField icon={<MailIcon />} type="email" value={email} onChange={setEmail} placeholder="Email Address" autoComplete="email" label="Email address" />
            {error && <div className="auth-msg err" role="alert">{error}</div>}
            <button type="submit" className="auth-btn" disabled={loading}>{loading ? 'Sending…' : 'Send reset link'}</button>
            <div className="auth-note">
              Remembered it? <button type="button" onClick={() => { setMode('login'); setError('') }}>Back to log in</button>
            </div>
          </form>
        )}
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Welcome Back" subtitle="Log in with your email to manage your customers, jobs and service reminders.">
      <form className="auth-form" onSubmit={handleLogin}>
        <AuthField icon={<MailIcon />} type="email" value={email} onChange={setEmail} placeholder="Email Address" autoComplete="email" label="Email address" />
        <AuthField icon={<LockIcon />} type="password" value={password} onChange={setPassword} placeholder="Password" autoComplete="current-password" label="Password" />
        <div className="auth-row">
          <button type="button" className="auth-link" onClick={() => { setMode('forgot'); setError('') }}>Forgot Password</button>
        </div>
        {error && <div className="auth-msg err" role="alert">{error}</div>}
        <button type="submit" className="auth-btn" disabled={loading}>{loading ? 'Logging in…' : 'Log In'}</button>
        {lockedUser && <button type="button" className="auth-btn alt" disabled={loading} onClick={useFaceId}>Use {label}</button>}
        <div className="auth-note">
          Need an account? <a href={CONTACT} target="_blank" rel="noreferrer">Contact us</a>
        </div>
      </form>
    </AuthShell>
  )
}
