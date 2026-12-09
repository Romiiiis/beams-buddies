import { useEffect, useLayoutEffect, useState } from 'react'

// True on phones (under 768px). The check runs BEFORE the browser paints, so a page never shows its desktop layout
// for a frame and then jumps to the phone one. Use this on every page instead of writing a local copy.
const useBeforePaint = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false)
  useBeforePaint(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  return isMobile
}
