'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { INDUSTRIES } from '@/lib/industry-config'
import { AuthShell } from '../../login/AuthShell'

// Google / Apple sign-ups have no questions asked yet. These are the same three pages the website asks
// after email sign-up: about you, your business, your team. Answers are saved in one call and Settings is pre-filled.

const ROLES = ['Owner', 'Manager', 'Office or admin', 'Other']
const TEAMS: [string, string][] = [['solo', 'Just me'], ['team_2_5', '2 to 5 people'], ['team_6_10', '6 to 10 people'], ['team_11_15', '11 to 15 people'], ['team_16_plus', '16 or more people']]
const TITLES = [
  ['First, tell us about you', 'Three quick pages, then you are in.'],
  ['Now, about your business', 'This fills in your Settings for you.'],
  ['Last one: team and website', 'Almost there.'],
]

const field: React.CSSProperties = { width: '100%', height: 50, boxSizing: 'border-box', padding: '0 14px', borderRadius: 12, border: '1px solid #E3E8EC', background: '#fff', fontSize: 15, color: '#0B1220', fontFamily: 'inherit' }
const lab: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 6 }

export default function WelcomePage() {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [a, setA] = useState({ fullName: '', phone: '', role: 'Owner', business: '', trade: '', abn: '', address: '', team: '', website: '' })
  const set = (k: keyof typeof a) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setA(p => ({ ...p, [k]: e.target.value }))

  useEffect(() => {
    async function check() {
      const { data } = await supabase.auth.getSession()
      const session = data.session
      if (!session) { router.replace('/login'); return }
      const { data: row } = await supabase.from('users').select('business_id').eq('id', session.user.id).maybeSingle()
      if (row?.business_id) {
        const { data: biz } = await supabase.from('businesses').select('name').eq('id', row.business_id).maybeSingle()
        if (biz?.name) { router.replace('/dashboard'); return }
      }
      const meta = (session.user.user_metadata || {}) as { full_name?: string; name?: string }
      setA(p => ({ ...p, fullName: meta.full_name || meta.name || '' }))
      setReady(true)
    }
    check()
  }, [router])

  const valid = [
    a.fullName.trim().length > 1 && a.phone.replace(/\D/g, '').length >= 8,
    a.business.trim().length > 1 && !!a.trade,
    !!a.team,
  ][step]

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    if (step < 2) { setStep(step + 1); setError(''); return }
    setBusy(true); setError('')
    const { error: rpcError } = await supabase.rpc('complete_onboarding', {
      p_full_name: a.fullName, p_role_title: a.role, p_phone: a.phone, p_business_name: a.business, p_industry: a.trade,
      p_abn: a.abn, p_address: a.address, p_website: a.website, p_team_band: a.team,
    })
    if (rpcError) { setError('We could not save your details just now. Please try again.'); setBusy(false); return }
    router.replace('/dashboard')
  }

  if (!ready) return <AuthShell title="Setting up your account" subtitle="One moment.">{null}</AuthShell>

  return (
    <AuthShell title={TITLES[step][0]} subtitle={TITLES[step][1]}>
      <div aria-label={`Step ${step + 1} of 3`} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, margin: '-8px 0 18px' }}>
        {[0, 1, 2].map(i => <span key={i} style={{ height: 4, borderRadius: 2, background: i <= step ? '#2AA198' : '#DDE2E8' }} />)}
      </div>
      <form className="auth-form" onSubmit={submit} noValidate>
        {step === 0 && <>
          <div><label style={lab}>Your full name</label><input style={field} value={a.fullName} onChange={set('fullName')} autoComplete="name" /></div>
          <div><label style={lab}>Mobile number</label><input style={field} value={a.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" placeholder="0400 000 000" /></div>
          <div><label style={lab}>Your role</label><select style={field} value={a.role} onChange={set('role')}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></div>
        </>}
        {step === 1 && <>
          <div><label style={lab}>Business name</label><input style={field} value={a.business} onChange={set('business')} autoComplete="organization" /></div>
          <div><label style={lab}>Your trade</label><select style={field} value={a.trade} onChange={set('trade')}><option value="">Choose your trade</option>{[...INDUSTRIES].sort((x, y) => x.label.localeCompare(y.label)).map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select></div>
          <div><label style={lab}>ABN (optional)</label><input style={field} value={a.abn} onChange={set('abn')} inputMode="numeric" placeholder="00 000 000 000" /></div>
          <div><label style={lab}>Suburb and state (optional)</label><input style={field} value={a.address} onChange={set('address')} placeholder="Parramatta NSW" /></div>
        </>}
        {step === 2 && <>
          <div><label style={lab}>How many people work in your business?</label><select style={field} value={a.team} onChange={set('team')}><option value="">Choose team size</option>{TEAMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label style={lab}>Website (optional)</label><input style={field} value={a.website} onChange={set('website')} inputMode="url" placeholder="www.yourbusiness.com.au" /></div>
        </>}
        {error && <div className="auth-msg err" role="alert">{error}</div>}
        <button type="submit" className="auth-btn" disabled={!valid || busy}>{busy ? 'Setting up your account…' : step === 2 ? 'Open Jobyra' : 'Continue'}</button>
        {step > 0 && <button type="button" className="auth-btn alt" onClick={() => { setStep(step - 1); setError('') }}>Back</button>}
      </form>
    </AuthShell>
  )
}
