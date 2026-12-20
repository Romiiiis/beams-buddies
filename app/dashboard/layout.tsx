'use client'

import React, { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { BusinessContext } from '@/lib/business-context'
import { buildEntitlements, type Entitlement, type Entitlements } from '@/lib/entitlements'
import { Sidebar } from '@/components/Sidebar'
import { TourProvider } from '@/components/Tour'
import { TrialBar } from '@/components/TrialBar'

const CACHE_KEY = 'jobyra_business'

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

  function refresh() { setTick(t => t + 1) }

  // The menu is drawn once here (not by each page), so it never flickers when you change pages
  const pathname = usePathname() || '/dashboard'
  const section = pathname.split('/')[2]
  const active = section ? `/dashboard/${section}` : '/dashboard'

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { setLoading(false); return }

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

      if (!userData) { setLoading(false); return }

      const { data: bizData } = await supabase
        .from('businesses')
        .select('name, logo_url, industry, phone, email')
        .eq('id', userData.business_id)
        .single()

      // What the plan includes. If the plan tables are not installed yet, everything shows as on.
      const { data: ent, error: entError } = await supabase.rpc('business_entitlements', { p_business: userData.business_id })
      setEntitlements(buildEntitlements(entError ? null : (ent as Entitlement[] | null)))
      const { data: planRow } = await supabase.from('businesses').select('plan, trial_ends_at, team_band').eq('id', userData.business_id).maybeSingle()
      if (planRow && (planRow as { plan?: string }).plan) setPlan((planRow as { plan: string }).plan)
      setTeamBand((planRow as { team_band?: string | null } | null)?.team_band ?? null)
      setTrialEndsAt((planRow as { trial_ends_at?: string | null } | null)?.trial_ends_at ?? null)

      // A sign-up that never finished the setup pages has a business with no name, phone or logo yet (and the
      // placeholder trade). Send that person back to answer the three setup pages, including their trade.
      if (bizData && !String(bizData.name ?? '').trim() && !bizData.phone && !bizData.logo_url) {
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

  return (
    <BusinessContext.Provider value={{ business, loading, refresh, plan, teamBand, entitlements, trialEndsAt }}>
      <TourProvider>
      <div style={{ display: 'flex', minHeight: '100vh', background: '#FAFAFA' }}>
        <Sidebar active={active} />
        <div className="jb-route"><TrialBar />{children}</div>
      </div>
      </TourProvider>
    </BusinessContext.Provider>
  )
}
