'use client'

// The AI receptionist: each business's own number, script details, prices and permissions.
import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { useBusinessData } from '@/lib/business-context'
import { CustomSwitch } from '@/components/CustomAutomations'
import { LockedCard } from '@/components/LockedCard'
import { PageSkeleton } from '@/components/Skeleton'
import { BTN, BTN_SM, ConfirmDialog, LINE, TEXT, TEXT3, Toast, WHITE, useIsPhone } from '@/components/forms'
import { packFor } from '@/lib/receptionist/industry-packs'
import { industryLabel } from '@/lib/receptionist/prompt'
import { showPhone } from '@/lib/receptionist/phone'
import { cleanSettings } from '@/lib/receptionist/settings'
import { fromDraft, problemWith, toDraft, type Draft } from './draft'
import { Setup } from './Setup'
import { Services } from './Services'
import { TryIt, type ChatLine } from './TryIt'
import { History } from './History'

const TABS = [['setup', 'Setup'], ['services', 'Services'], ['try', 'Try it'], ['history', 'Calls']] as const
type Tab = (typeof TABS)[number][0]

export default function ReceptionistPage() {
  const router = useRouter()
  const isPhone = useIsPhone()
  const { business, entitlements } = useBusinessData()
  const [businessId, setBusinessId] = useState('')
  const [saved, setSaved] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [number, setNumber] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const [tab, setTab] = useState<Tab>('setup')
  const [busy, setBusy] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null)
  const [chat, setChat] = useState<ChatLine[]>([])
  const closeToast = useCallback(() => setToast(null), [])

  useEffect(() => {
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: user } = await getUserRow(session.user.id)
      if (!user) return setState('failed')
      const [settings, assigned] = await Promise.all([
        supabase.from('receptionist_settings').select('*').eq('business_id', user.business_id).maybeSingle(),
        supabase.from('receptionist_numbers').select('phone_number').eq('business_id', user.business_id).maybeSingle(),
      ])
      if (settings.error) {
        // The tables are not in the database yet
        return setState(['42P01', 'PGRST205'].includes(settings.error.code) ? 'missing' : 'failed')
      }
      const loaded = toDraft(cleanSettings(settings.data))
      setBusinessId(user.business_id)
      setSaved(loaded)
      setDraft(loaded)
      setNumber((assigned.data?.phone_number as string | undefined) ?? null)
      setState('ready')
    })()
  }, [router])

  const dirty = !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved)

  // Closing the tab with unsaved changes asks first
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const change = useCallback((patch: Partial<Draft>) => setDraft(d => (d ? { ...d, ...patch } : d)), [])

  async function save() {
    if (!draft) return
    const problem = problemWith(draft, number)
    if (problem) return setToast({ text: problem, error: true })
    setBusy(true)
    const clean = fromDraft(draft)
    const { enabled: _keep, ...rest } = clean
    const { error } = await supabase.from('receptionist_settings').upsert({ business_id: businessId, ...rest, updated_at: new Date().toISOString() })
    setBusy(false)
    if (error) return setToast({ text: 'Could not save. Check your connection and try again.', error: true })
    const next = toDraft(clean)
    setSaved(next)
    setDraft(next)
    setToast({ text: 'Saved' })
  }

  // The on/off switch saves by itself, without touching other changes still being made
  async function setEnabled(enabled: boolean) {
    setBusy(true)
    const { error } = await supabase.from('receptionist_settings').upsert({ business_id: businessId, enabled, updated_at: new Date().toISOString() })
    setBusy(false)
    setConfirmOff(false)
    if (error) return setToast({ text: 'Could not change that. Try again.', error: true })
    setSaved(s => (s ? { ...s, enabled } : s))
    setDraft(d => (d ? { ...d, enabled } : d))
    setToast({ text: enabled ? 'The receptionist is on' : 'The receptionist is off' })
  }

  if (!entitlements.has('ai_receptionist')) return <LockedCard feature="ai_receptionist" title="AI receptionist" />

  if (state === 'loading') return <PageSkeleton variant="list" label="Loading receptionist" />

  if (state !== 'ready' || !draft) {
    return (
      <div style={{ padding: 24, fontSize: 14, lineHeight: 1.6, color: TEXT3 }}>
        {state === 'missing' ? 'The receptionist is not set up yet. Contact Jobuls to switch it on.' : 'The receptionist could not be loaded. Refresh to try again.'}
      </div>
    )
  }

  const name = business?.name || 'your business'
  const promptBusiness = { name: business?.name, industry: business?.industry, phone: business?.phone }
  const trade = industryLabel(business?.industry)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: '#FAFAFA' }}>
      <div style={{ padding: isPhone ? '14px 14px 12px' : '16px 24px', borderBottom: `1px solid ${LINE}`, flexShrink: 0 }}>
        <h1 style={{ fontSize: isPhone ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Receptionist</h1>
      </div>

      <div className="page-content" style={{ flex: 1, padding: isPhone ? 12 : '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section style={{ background: WHITE, border: `1px solid ${LINE}`, borderRadius: 14, padding: '16px 18px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: TEXT, letterSpacing: '-0.01em' }}>
              {draft.enabled ? (number ? `Answering for ${name}` : 'On, waiting for a number') : 'Switched off'}
            </div>
            {number ? (
              <>
                <div style={{ marginTop: 6, fontSize: 24, fontWeight: 900, color: TEXT, letterSpacing: '-0.02em' }}>{showPhone(number)}</div>
                <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.55, color: TEXT3, maxWidth: 560 }}>
                  {draft.enabled
                    ? 'Calls and texts to this number are answered. To keep your own number, forward your calls to this one.'
                    : 'Calls to this number are not answered. If your phone forwards to it, turn forwarding off.'}
                </div>
              </>
            ) : (
              <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.55, color: TEXT3, maxWidth: 560 }}>Jobuls gives your business its own number. You can set everything up and try it before then.</div>
            )}
          </div>
          <CustomSwitch on={draft.enabled} disabled={busy} label="Receptionist on or off" onChange={() => (draft.enabled && number ? setConfirmOff(true) : setEnabled(!draft.enabled))} />
        </section>

        <div className="jb-chips" role="group" aria-label="Section" style={{ alignSelf: isPhone ? 'stretch' : 'flex-start', flexShrink: 0 }}>
          {TABS.map(([id, label]) => <button key={id} type="button" className="jb-chip" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
        </div>

        {tab === 'setup' && <Setup draft={draft} change={change} business={promptBusiness} />}
        {tab === 'services' && <Services draft={draft} change={change} suggestions={packFor(business?.industry).services} trade={trade === 'trade services' ? 'trade' : trade.toLowerCase()} />}
        {tab === 'try' && <TryIt draft={draft} lines={chat} setLines={setChat} />}
        {tab === 'history' && <History businessId={businessId} />}

        {/* Room so the save bar never covers the last field */}
        {dirty && <div aria-hidden="true" style={{ height: 64, flexShrink: 0 }} />}
      </div>

      {dirty && (
        <div style={{ position: 'fixed', zIndex: 300, bottom: isPhone ? 'calc(var(--tabbar-h) + 10px)' : 20, left: isPhone ? 12 : '50%', right: isPhone ? 12 : 'auto', transform: isPhone ? 'none' : 'translateX(-50%)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px 10px 16px', background: WHITE, border: `1px solid #CBD5E1`, borderRadius: 14, boxShadow: '0 6px 18px rgba(15,23,42,0.14)', minWidth: isPhone ? 0 : 420 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: TEXT }}>Not saved yet</span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy} onClick={() => setDraft(saved)} style={{ ...BTN.secondary, ...BTN_SM }}>Undo</button>
            <button type="button" disabled={busy} onClick={save} style={{ ...BTN.primary, ...BTN_SM, ...(busy ? BTN.disabled : {}) }}>{busy ? 'Saving...' : 'Save'}</button>
          </span>
        </div>
      )}

      {confirmOff && (
        <ConfirmDialog
          title="Switch the receptionist off?"
          message={`Calls and texts to ${showPhone(number)} will not be answered. If you forward your calls to it, turn forwarding off first.`}
          confirmLabel="Switch off"
          busy={busy}
          busyLabel="Switching off..."
          onConfirm={() => setEnabled(false)}
          onCancel={() => setConfirmOff(false)}
        />
      )}
      {toast && <Toast message={toast.text} tone={toast.error ? 'error' : 'dark'} onClose={closeToast} />}
    </div>
  )
}
