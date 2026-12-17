import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { buildEntitlements, type Entitlement, type Entitlements } from './entitlements'

type BusinessInfo = {
  name: string
  logo_url: string | null
  full_name: string | null
  role_title: string | null
  plan: string
  plan_status: string
  team_band: string
  entitlements: Entitlements
}

let cache: BusinessInfo | null = null

export function useBusiness() {
  const [data, setData] = useState(cache)

  useEffect(() => {
    if (cache) {
      setData(cache)
      return
    }
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const { data: userData } = await supabase
        .from('users')
        .select('business_id, full_name, role_title')
        .eq('id', session.user.id)
        .single()
      if (!userData) return
      // plan columns only exist once the 20261218 migration is applied; fall back to the old query if not
      let bizData: { name: string; logo_url: string | null; plan?: string; plan_status?: string; team_band?: string } | null = null
      const withPlan = await supabase
        .from('businesses')
        .select('name, logo_url, plan, plan_status, team_band')
        .eq('id', userData.business_id)
        .single()
      if (withPlan.data) {
        bizData = withPlan.data
      } else {
        const legacy = await supabase.from('businesses').select('name, logo_url').eq('id', userData.business_id).single()
        bizData = legacy.data
      }
      if (!bizData) return
      const { data: rows, error } = await supabase.rpc('business_entitlements', { p_business: userData.business_id })
      cache = {
        name: bizData.name,
        logo_url: bizData.logo_url,
        full_name: userData.full_name,
        role_title: userData.role_title,
        plan: bizData.plan ?? 'business',
        plan_status: bizData.plan_status ?? 'active',
        team_band: bizData.team_band ?? 'team_16_plus',
        entitlements: buildEntitlements(error ? null : (rows as Entitlement[] | null)),
      }
      setData(cache)
    }
    load()
  }, [])

  return data
}
