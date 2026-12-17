'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Sidebar } from '@/components/Sidebar'
import { PageSkeleton } from '@/components/Skeleton'

// Jobyra owner only. Change a customer's plan and add-ons. The database checks that the signed-in user is
// a platform admin (see supabase/migrations/20261218b_admin_and_staff_limit.sql), so this page showing
// is not what protects it: anyone else who opens it just sees a message.

const TEAL = '#2AA198'
const TEXT = '#0B1220'
const TEXT2 = '#1F2937'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const BG = '#FAFAFA'
const WHITE = '#FFFFFF'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

const PLANS = [['starter', 'Starter'], ['pro', 'Pro'], ['business', 'Business']] as const
const BANDS = [['solo', 'Just me (1)'], ['team_2_5', '2-5 people'], ['team_6_10', '6-10 people'], ['team_11_15', '11-15 people'], ['team_16_plus', '16+ people']] as const
const INTERVALS = [['monthly', 'Monthly'], ['annual', 'Annual']] as const
const STATUSES = [['active', 'Active'], ['past_due', 'Past due'], ['cancelled', 'Cancelled']] as const
const ADDONS = [['ai_receptionist', 'AI receptionist'], ['marketing_emails', 'Marketing emails pack'], ['sms_credits', 'Extra SMS credits']] as const

type Row = {
  id: string
  name: string
  owner_email: string | null
  plan: string
  team_band: string
  billing_interval: string
  plan_status: string
  addons: string[]
}

const selectStyle: React.CSSProperties = {
  height: 38, padding: '0 10px', borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE,
  color: TEXT, fontSize: 14, fontFamily: FONT, width: '100%',
}
const labelStyle: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: TEXT3, marginBottom: 4, display: 'block' }

export default function AdminPage() {
  const [state, setState] = useState<'loading' | 'denied' | 'ready'>('loading')
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState('')
  const [savedId, setSavedId] = useState('')

  const load = useCallback(async () => {
    const { data: isAdmin } = await supabase.rpc('is_platform_admin')
    if (!isAdmin) { setState('denied'); return }
    const { data, error: err } = await supabase.rpc('admin_list_businesses')
    if (err) { setError(err.message); setState('ready'); return }
    setRows((data as Row[]) || [])
    setState('ready')
  }, [])

  useEffect(() => { load() }, [load])

  function patch(id: string, change: Partial<Row>) {
    setSavedId('')
    setRows(prev => prev.map(r => (r.id === id ? { ...r, ...change } : r)))
  }

  async function save(r: Row) {
    setSavingId(r.id)
    setError('')
    const { error: planErr } = await supabase.rpc('admin_set_plan', {
      p_business: r.id, p_plan: r.plan, p_band: r.team_band, p_interval: r.billing_interval, p_status: r.plan_status,
    })
    if (planErr) { setError(planErr.message); setSavingId(''); return }
    for (const [addon] of ADDONS) {
      const { error: addonErr } = await supabase.rpc('admin_set_addon', { p_business: r.id, p_addon: addon, p_on: r.addons.includes(addon) })
      if (addonErr) { setError(addonErr.message); setSavingId(''); return }
    }
    setSavingId('')
    setSavedId(r.id)
  }

  if (state === 'loading') {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <Sidebar active="/dashboard/settings" />
        <PageSkeleton variant="list" label="Loading customers" />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
      <Sidebar active="/dashboard/settings" />
      <div style={{ flex: 1, minWidth: 0, padding: '24px 20px 80px', maxWidth: 1100 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: TEXT, letterSpacing: '-0.02em' }}>Plans and add-ons</h1>
        {state === 'denied' ? (
          <p style={{ color: TEXT3, fontSize: 15, marginTop: 12 }}>This page is only for the Jobyra owner.</p>
        ) : (
          <>
            <p style={{ color: TEXT3, fontSize: 14, margin: '6px 0 18px', lineHeight: 1.5 }}>
              Change what each customer has. A change takes effect straight away. Add-ons switch their features on without changing the plan.
            </p>
            {error && <div style={{ padding: '10px 14px', borderRadius: 10, background: '#FEF2F2', color: '#B91C1C', fontSize: 13, fontWeight: 600, marginBottom: 14 }}>{error}</div>}
            <div style={{ display: 'grid', gap: 14 }}>
              {rows.map(r => (
                <div key={r.id} style={{ background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: 18 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: TEXT }}>{r.name.trim() || 'Unnamed business'}</div>
                  <div style={{ fontSize: 13, color: TEXT3, marginBottom: 14 }}>{r.owner_email || 'No owner email'}</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
                    <label><span style={labelStyle}>Plan</span>
                      <select style={selectStyle} value={r.plan} onChange={e => patch(r.id, { plan: e.target.value })}>
                        {PLANS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select></label>
                    <label><span style={labelStyle}>Team size</span>
                      <select style={selectStyle} value={r.team_band} onChange={e => patch(r.id, { team_band: e.target.value })}>
                        {BANDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select></label>
                    <label><span style={labelStyle}>Billing</span>
                      <select style={selectStyle} value={r.billing_interval} onChange={e => patch(r.id, { billing_interval: e.target.value })}>
                        {INTERVALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select></label>
                    <label><span style={labelStyle}>Status</span>
                      <select style={selectStyle} value={r.plan_status} onChange={e => patch(r.id, { plan_status: e.target.value })}>
                        {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select></label>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 14 }}>
                    {ADDONS.map(([v, l]) => (
                      <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: TEXT2, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={r.addons.includes(v)}
                          onChange={e => patch(r.id, { addons: e.target.checked ? [...r.addons, v] : r.addons.filter(a => a !== v) })}
                        />
                        {l}
                      </label>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
                    <button
                      type="button"
                      onClick={() => save(r)}
                      disabled={savingId === r.id}
                      style={{ height: 40, padding: '0 18px', borderRadius: 10, border: 'none', background: TEAL, color: WHITE, fontSize: 14, fontWeight: 700, fontFamily: FONT, cursor: 'pointer' }}
                    >
                      {savingId === r.id ? 'Saving...' : 'Save changes'}
                    </button>
                    {savedId === r.id && <span style={{ fontSize: 13, fontWeight: 600, color: TEAL }}>Saved</span>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
