'use client'

// The card and row shapes shared by the sections of the Receptionist page.
import React from 'react'
import { CustomSwitch } from '@/components/CustomAutomations'
import { LABEL, LINE, TEXT, TEXT3, WHITE } from '@/components/forms'

export function Card({ title, hint, children, action }: { title: string; hint?: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, minWidth: 0 }}>
      <div style={{ padding: '14px 18px', borderBottom: `1px solid ${LINE}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: TEXT, letterSpacing: '-0.01em' }}>{title}</h2>
          {hint && <div style={{ marginTop: 3, fontSize: 12, lineHeight: 1.5, color: TEXT3 }}>{hint}</div>}
        </div>
        {action}
      </div>
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>{children}</div>
    </section>
  )
}

export function Field({ label, hint, htmlFor, children }: { label: string; hint?: React.ReactNode; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} style={LABEL}>{label}</label>
      {children}
      {hint && <div style={{ marginTop: 5, fontSize: 12, lineHeight: 1.5, color: TEXT3 }}>{hint}</div>}
    </div>
  )
}

export function Toggle({ label, hint, on, onChange, disabled }: { label: string; hint?: React.ReactNode; on: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: TEXT, lineHeight: 1.35 }}>{label}</div>
        {hint && <div style={{ marginTop: 2, fontSize: 12, lineHeight: 1.5, color: TEXT3 }}>{hint}</div>}
      </div>
      <CustomSwitch on={on} onChange={onChange} label={label} disabled={disabled} />
    </div>
  )
}
