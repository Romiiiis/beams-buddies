'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { useBusinessData } from '@/lib/business-context'
import { useRouter } from 'next/navigation'
import { AppIcon } from '@/components/AppIcon'
import { BTN, BTN_SM, LINE, TEAL_DARK, TEXT, TEXT2, TEXT3, WHITE, useIsPhone } from '@/components/forms'
import { type StaffMember, workSummary } from '@/lib/schedule'
import { StaffLogin } from '../calendar/StaffLogin'
import { TeamModal } from '../calendar/TeamModal'
import { AccessPicker } from './AccessPicker'

// Everyone who does the work, their details and their Jobuls logins, in one place.

export default function TeamPage() {
  const router = useRouter()
  const isPhone = useIsPhone()
  const { teamBand } = useBusinessData()
  const [businessId, setBusinessId] = useState('')
  const [staff, setStaff] = useState<StaffMember[] | null>(null)
  const [limit, setLimit] = useState<number | null>(null)
  const [open, setOpen] = useState<string | null>(null) // a team member's id, or 'new'
  const [round, setRound] = useState(0)

  const load = useCallback(async (id: string) => {
    const { data } = await supabase.from('staff_members').select('*').eq('business_id', id).order('created_at')
    setStaff((data as StaffMember[]) || [])
    setRound(r => r + 1)
  }, [])

  useEffect(() => {
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: u } = await getUserRow(session.user.id)
      if (!u) return
      setBusinessId(u.business_id)
      load(u.business_id)
    })()
  }, [router, load])

  useEffect(() => {
    if (!teamBand) return
    supabase.from('team_bands').select('max_users').eq('band', teamBand).maybeSingle().then(({ data }) => setLimit(data?.max_users ?? null))
  }, [teamBand])

  const working = (staff || []).filter(s => s.active).length

  return (
    <div style={{ padding: isPhone ? '14px 14px calc(96px + env(safe-area-inset-bottom))' : '16px 24px 48px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Team</h1>
          {staff && (
            <div style={{ fontSize: 13, color: TEXT3, marginTop: 2 }}>
              {limit == null ? `${working} on the team` : `${working} of ${limit} on your plan`}
              {limit != null && <> · <button type="button" onClick={() => router.push('/dashboard/plans')} style={{ background: 'none', border: 'none', padding: 0, color: TEAL_DARK, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Change team size</button></>}
            </div>
          )}
        </div>
        <button type="button" disabled={!businessId} onClick={() => setOpen('new')} style={{ ...BTN.primary, display: 'flex', alignItems: 'center', gap: 6 }}>
          <AppIcon name="add" size={15} /> {isPhone ? 'Add' : 'Add team member'}
        </button>
      </div>

      {staff && staff.length === 0 && (
        <div style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: '32px 24px', textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: TEXT, marginBottom: 6 }}>No team members yet</div>
          <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.6 }}>Add your technicians, then invite each one to their own login. You choose what each person can use.</div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', gap: 12 }}>
        {(staff || []).map(s => (
          <div key={s.id} style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <span aria-hidden="true" title="Calendar colour" style={{ width: 12, height: 12, borderRadius: '50%', background: s.colour, flexShrink: 0, marginTop: 5 }} />
              <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: TEXT }}>{s.name}{!s.active && <span style={{ fontSize: 11, fontWeight: 700, color: TEXT3, background: '#F1F5F9', borderRadius: 6, padding: '2px 7px', marginLeft: 8 }}>Left</span>}</div>
                <div style={{ fontSize: 13, color: TEXT2, marginTop: 4 }}>{s.phone || 'No phone number'}</div>
                <div style={{ fontSize: 13, color: TEXT2 }}>{s.email || 'No email address'}</div>
                <div style={{ fontSize: 12, color: TEXT3, marginTop: 4 }}>{workSummary(s)}</div>
              </div>
              <button type="button" onClick={() => setOpen(s.id)} style={{ ...BTN.secondary, ...BTN_SM, color: TEAL_DARK }}>Edit</button>
            </div>
            <StaffLogin key={`${s.id}-${round}`} staffId={s.id} name={s.name} email={s.email || ''} bare left={!s.active} />
            {s.active && <AccessPicker key={`access-${s.id}-${round}`} staffId={s.id} name={s.name} saved={s.access || []} />}
          </div>
        ))}
      </div>

      {open && (
        <TeamModal
          businessId={businessId}
          staff={staff || []}
          startWith={open}
          onClose={() => { setOpen(null); load(businessId) }}
          onChanged={() => load(businessId)}
        />
      )}
    </div>
  )
}
