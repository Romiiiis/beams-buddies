'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { BusinessContext } from '@/lib/business-context'
import { buildEntitlements, type Entitlement, type Entitlements } from '@/lib/entitlements'
import { Sidebar } from '@/components/Sidebar'
import { TourProvider } from '@/components/Tour'
import { TrialBar } from '@/components/TrialBar'
import { AccountLocked, PaymentFailedBar } from '@/components/AccountLocked'
import { trialState } from '@/lib/trial'
import { canOpen, homeFor } from '@/lib/team-access'

const CACHE_KEY = 'jobuls_business'

type BusinessData = {
  name: string
  logo_url: string | null
  phone: string | null
  email: string | null
  full_name: string | null
  role_title: string | null
  industry: string | null
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [business, setBusiness] = useState<BusinessData | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const [plan, setPlan] = useState('business')
  const [teamBand, setTeamBand] = useState<string | null>(null)
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null)
  const [entitlements, setEntitlements] = useState<Entitlements>(() => buildEntitlements(null))

  const [planStatus, setPlanStatus] = useState('active')
  const [owner, setOwner] = useState(false)
  const [payUrl, setPayUrl] = useState<string | null>(null)
  // null = the owner. ready turns on once we know which of the two is signed in.
  const [access, setAccess] = useState<string[] | null>(null)
  const [ready, setReady] = useState(false)

  // Stays the same between draws, so the checkout page does not confirm a payment twice
  const refresh = useCallback(() => setTick(t => t + 1), [])

  // Once per visit: catch up with Stripe (paid without coming back, cancelled, card failed)
  useEffect(() => {
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const res = await fetch('/api/billing/status', { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` } }).catch(() => null)
      const out = res?.ok ? await res.json().catch(() => null) : null
      if (out?.payUrl) setPayUrl(out.payUrl)
      if (out?.changed) refresh()
    })()
  }, [refresh])

  // The menu is drawn once here (not by each page), so it never flickers when you change pages
  const pathname = usePathname() || '/dashboard'
  const section = pathname.split('/')[2]
  const active = section ? `/dashboard/${section}` : '/dashboard'

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setLoading(false); setReady(true); return }

      const userId = session.user.id
      const userCacheKey = `${CACHE_KEY}_${userId}`

      // Read cache keyed by user ID so different accounts don't bleed into each other
      try {
        const raw = localStorage.getItem(userCacheKey)
        if (raw) {
          const cached = JSON.parse(raw)
          setBusiness(cached)
          setLoading(false)
        }
      } catch {}

      const { data: userData } = await getUserRow(userId)

      if (!userData) {
        // A staff login has its own screens
        const { data: staffAccount } = await supabase.rpc('is_staff_account')
        if (staffAccount === true) return router.replace('/staff')
        setLoading(false); setReady(true); return
      }

      // A team member: ask again every visit, so a tick taken away counts straight away
      let member: string[] | null = null
      if (userData.access) {
        const { data: team, error: teamError } = await supabase.rpc('my_access')
        member = (team as { access: string[] }[] | null)?.[0]?.access ?? (teamError ? userData.access : null)
        if (!member) return router.replace('/staff')
      }
      setAccess(member)
      setReady(true)

      const { data: bizData } = await supabase
        .from('businesses')
        .select('name, logo_url, industry, phone, email')
        .eq('id', userData.business_id)
        .single()

      // What the plan includes. If the plan tables are not installed yet, everything shows as on.
      const { data: ent, error: entError } = await supabase.rpc('business_entitlements', { p_business: userData.business_id })
      setEntitlements(buildEntitlements(entError ? null : (ent as Entitlement[] | null)))
      const { data: planRow } = await supabase.from('businesses').select('plan, plan_status, trial_ends_at, team_band').eq('id', userData.business_id).maybeSingle()
      if (planRow && (planRow as { plan?: string }).plan) setPlan((planRow as { plan: string }).plan)
      setPlanStatus((planRow as { plan_status?: string } | null)?.plan_status ?? 'active')
      const { data: isOwner } = await supabase.rpc('is_platform_admin')
      setOwner(isOwner === true)
      setTeamBand((planRow as { team_band?: string | null } | null)?.team_band ?? null)
      setTrialEndsAt((planRow as { trial_ends_at?: string | null } | null)?.trial_ends_at ?? null)

      // A sign-up that never finished the setup pages has a business with no name, phone or logo yet (and the
      // placeholder trade). Send that person back to answer the three setup pages, including their trade.
      if (!member && bizData && !String(bizData.name ?? '').trim() && !bizData.phone && !bizData.logo_url) {
        router.replace('/auth/welcome')
        return
      }

      if (bizData) {
        const data = {
          name: bizData.name,
          logo_url: bizData.logo_url,
          phone: bizData.phone ?? null,
          email: bizData.email ?? null,
          full_name: userData.full_name,
          role_title: userData.role_title,
          industry: bizData.industry ?? null,
        }
        setBusiness(data)
        setLoading(false)
        try { localStorage.setItem(userCacheKey, JSON.stringify(data)) } catch {}
      }
    }

    load()
  }, [tick, router])

  // Jobuls's own account is never locked. Choosing and paying for a plan always stays open.
  const trialOver = trialState(trialEndsAt).ended
  const locked = !owner && (planStatus === 'cancelled' || trialOver) && active !== '/dashboard/plans' && active !== '/dashboard/checkout'

  // A team member only gets the screens they were given
  const allowed = canOpen(pathname, access)
  useEffect(() => {
    if (access && !allowed) router.replace(homeFor(access))
  }, [access, allowed, router])

  return (
    <BusinessContext.Provider value={{ business, loading, refresh, plan, teamBand, entitlements, trialEndsAt, access }}>
      <TourProvider>
      <div style={{ display: 'flex', minHeight: '100vh', background: '#FAFAFA' }}>
        <div className="app-top-edge" aria-hidden="true" />
        <Sidebar active={active} />
        <div className="jb-route">{ready && !access && <TrialBar />}{!access && planStatus === 'past_due' && <PaymentFailedBar payUrl={payUrl} />}{!ready || !allowed ? null : locked ? <AccountLocked trialOver={trialOver} payUrl={payUrl} /> : children}</div>
      </div>
      </TourProvider>
    </BusinessContext.Provider>
  )
}
