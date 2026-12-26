'use client'

import React from 'react'
import { TEAL, WHITE } from '@/components/forms'

/** The on/off switch used across the app: a ring when on, a dash when off. The look of the add-on switch at checkout, in the smaller size. */
export function Switch({ on, label, onChange, disabled, locked }: {
  on: boolean; label: string; onChange: () => void; disabled?: boolean
  /** Not in this plan: faded, and never shown as running */
  locked?: boolean
}) {
  const lit = on && !locked
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      onClick={e => { e.stopPropagation(); onChange() }}
      style={{ position: 'relative', flexShrink: 0, width: 44, height: 26, borderRadius: 13, border: 'none', padding: 0, cursor: disabled || locked ? 'not-allowed' : 'pointer', opacity: locked ? 0.55 : 1, background: lit ? TEAL : '#E2E8F0', boxShadow: lit ? 'inset 0 1px 2px rgba(0,0,0,.18)' : 'inset 0 1px 2px rgba(15,23,42,.12)', transition: 'background .18s ease' }}>
      {lit && <span aria-hidden="true" style={{ position: 'absolute', left: 7, top: 7.5, width: 11, height: 11, borderRadius: '50%', border: `2px solid ${WHITE}`, boxSizing: 'border-box' }} />}
      {!on && <span aria-hidden="true" style={{ position: 'absolute', right: 7, top: 11.5, width: 10, height: 3, borderRadius: 1.5, background: '#94A3B8' }} />}
      <span aria-hidden="true" style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: WHITE, boxShadow: '0 1px 3px rgba(15,23,42,.28), 0 0 0 1px rgba(15,23,42,.04)', transition: 'left .18s ease' }} />
    </button>
  )
}
