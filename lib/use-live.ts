import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'

/**
 * A number that goes up when what is on screen may be out of date: one of these tables changed (on this device or any
 * other: a card payment, an online booking, a colleague), or the app came back to the front or back online. Put it in
 * the dependency list of the page's load and it refreshes quietly. Row-level security decides who hears what.
 */
export function useLiveTick(tables: string[]) {
  const [tick, setTick] = useState(0)
  const key = tables.join(',')

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let leftAt = 0
    let gone = false
    let channel: ReturnType<typeof supabase.channel> | null = null
    // Several rows often change together, so wait a moment and refresh once
    const bump = () => {
      if (navigator.onLine === false) return
      clearTimeout(timer)
      timer = setTimeout(() => setTick(t => t + 1), 700)
    }

    ;(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (gone || !session) return
        supabase.realtime.setAuth(session.access_token)
        channel = supabase.channel(`live-${key}-${Math.random().toString(36).slice(2, 8)}`)
        for (const table of key.split(',')) channel.on('postgres_changes', { event: '*', schema: 'public', table }, bump)
        channel.subscribe()
      } catch {
        // No live connection: the page still refreshes when the app is reopened
      }
    })()

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') leftAt = Date.now()
      else if (leftAt && Date.now() - leftAt > 5000) {
        leftAt = 0
        bump()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', bump)

    return () => {
      gone = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', bump)
      if (channel) supabase.removeChannel(channel)
    }
  }, [key])

  return tick
}

/**
 * Links such as /dashboard/invoices?open=<id> go straight to one record. `apply` is tried each time `data` changes until
 * it returns true (the record may arrive a moment after the page does); the address is then tidied.
 */
export function useLinkParam(name: string, data: unknown, apply: (value: string) => boolean) {
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    const value = new URLSearchParams(window.location.search).get(name)
    if (!value) return
    if (apply(value)) {
      done.current = true
      window.history.replaceState(null, '', window.location.pathname)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])
}
