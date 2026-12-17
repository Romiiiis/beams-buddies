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
  entitlements: Entitlements
}

export const BusinessContext = createContext<BusinessContextType>({
  business: null,
  loading: true,
  refresh: () => {},
  plan: 'business',
  entitlements: buildEntitlements(null),
})

export function useBusinessData() {
  return useContext(BusinessContext)
}
