import { useEffect, useLayoutEffect } from 'react'
import { lastCacheUser, readCache } from '@/lib/page-cache'

// Switching pages should be instant, like tabs in a phone app: put the saved copy of a page on screen BEFORE the first
// paint, so there is no blank or placeholder frame. The page's normal load then refreshes it in the background.
// Does nothing on the very first load of a session (nobody is known yet).
const useBeforePaint = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export function useCachedStart<T>(page: string, apply: (data: T) => void) {
  useBeforePaint(() => {
    const user = lastCacheUser()
    const data = user ? readCache<T>(page, user) : null
    if (data) apply(data)
    // Only when the page first appears
  }, [])
}
