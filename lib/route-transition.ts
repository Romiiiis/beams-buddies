// Smooth page changes. Where the browser supports view transitions (Chrome, Edge, Safari 18+) the old page
// cross-fades into the new one; everywhere else, and for other ways of navigating (cards, back button), the new page
// fades in. The menu lives in the dashboard layout, so it stays still through both.

type ViewTransitionDoc = Document & { startViewTransition?: (update: () => Promise<void>) => { ready?: Promise<void> } }

let pending: (() => void) | null = null

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Navigate with a cross-fade. `push` does the actual navigation. */
export function navigateSmoothly(push: () => void) {
  const doc = document as ViewTransitionDoc
  if (!doc.startViewTransition || reducedMotion()) {
    push()
    return
  }
  const transition = doc.startViewTransition(
    () =>
      new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(limit)
          if (pending === done) pending = null
          resolve()
        }
        // Never hold the old page on screen for long, even if the next one is slow to arrive
        const limit = setTimeout(done, 600)
        pending = done
        push()
      }),
  )
  transition.ready?.catch(() => {})
}

/** Fades the page area in. Does nothing while a cross-fade is already handling the change. */
export function fadeInRoute() {
  if (pending || typeof document === 'undefined' || reducedMotion()) return
  document.querySelector('.jb-route')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' })
}

/** Called by the layout when the new page has rendered. */
export function routeArrived() {
  const done = pending
  if (!done) {
    fadeInRoute()
    return
  }
  // Give a page that restores saved data a moment to swap its placeholder out, so the cross-fade lands on content
  const started = Date.now()
  const check = () => {
    if (pending !== done) return
    if (!document.querySelector('.sk-main') || Date.now() - started > 300) done()
    else setTimeout(check, 16)
  }
  setTimeout(check, 0)
}
