import React from 'react'

// Closed and open envelope, drawn to match the rest of the app's thin line icons.
const base = (size: number): React.SVGProps<SVGSVGElement> => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true })

export function IconEnvelope({ size = 16 }: { size?: number }) {
  return (
    <svg {...base(size)}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 8 8 6 8-6" /></svg>
  )
}

export function IconEnvelopeOpen({ size = 16 }: { size?: number }) {
  return (
    <svg {...base(size)}><path d="M3 10v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="m3 10 9-6 9 6" /><path d="m3.5 10.5 8.5 6 8.5-6" /></svg>
  )
}
