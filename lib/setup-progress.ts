'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

// How far through "Get started" a business is: five steps, each worth 20%. Worked out from what is saved, so it is the
// same in the menu and on the Get started page. The page calls refreshSetupProgress() after each save to update the menu.

export const SETUP_STEPS = ['Your business', 'Your logo', 'Getting paid', 'Reviews', 'First customer'] as const
const EVENT = 'jobyra-setup-changed'

export const refreshSetupProgress = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT)) }

export function useSetupProgress(enabled: boolean) {
  const [done, setDone] = useState<boolean[]>([false, false, false, false, false])
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(async () => {
    const [b, s, c] = await Promise.all([
      supabase.from('businesses').select('name, phone, address, logo_url').limit(1).maybeSingle(),
      supabase.from('business_settings').select('payment_mode, bsb, account_number, google_review_url').limit(1).maybeSingle(),
      supabase.from('customers').select('id', { count: 'exact', head: true }),
    ])
    const bd = (b.data || {}) as { name?: string; phone?: string; address?: string; logo_url?: string }
    const sd = (s.data || {}) as { payment_mode?: string; bsb?: string; account_number?: string; google_review_url?: string }
    setDone([
      !!(bd.name && bd.phone && bd.address),
      !!bd.logo_url,
      !!((sd.bsb && sd.account_number) || sd.payment_mode === 'card' || sd.payment_mode === 'off'),
      !!sd.google_review_url,
      (c.count || 0) > 0,
    ])
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (!enabled) return
    load()
    window.addEventListener(EVENT, load)
    return () => window.removeEventListener(EVENT, load)
  }, [enabled, load])

  const count = done.filter(Boolean).length
  return { done, count, percent: Math.round((count / done.length) * 100), loaded }
}
