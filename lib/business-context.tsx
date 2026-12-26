'use client'

import React, { createContext, useContext } from 'react'
import { buildEntitlements, type Entitlements } from './entitlements'

type BusinessData = {
  name: string
  logo_url: string | null
  phone: string | null
  email: string | null
  full_name: string | null
  role_title: string | null
  industry: string | null
}

type BusinessContextType = {
  business: BusinessData | null
  loading: boolean
  refresh: () => void
  plan: string
  /** Team size the account is on, e.g. "team_6_10". null until it has loaded. */
  teamBand: string | null
  entitlements: Entitlements
  /** What a team member may use. null = the owner, who can use everything. */
  access: string[] | null
  /** When the free trial ends (ISO). null = this business is not on a trial. */
  trialEndsAt: string | null
}

export const BusinessContext = createContext<BusinessContextType>({
  business: null,
  loading: true,
  refresh: () => {},
  plan: 'business',
  teamBand: null,
  entitlements: buildEntitlements(null),
  access: null,
  trialEndsAt: null,
})

export function useBusinessData() {
  return useContext(BusinessContext)
}
