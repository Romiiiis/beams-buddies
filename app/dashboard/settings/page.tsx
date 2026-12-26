'use client'

import { PushToggle } from '@/components/PushToggle'
import { Switch } from '@/components/Switch'
import React, { useEffect, useState } from 'react'
import { EmailAccountsCard } from '@/components/EmailAccountsCard'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Status } from '@/components/Status'
import { PageSkeleton } from '@/components/Skeleton'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { useBusinessData } from '@/lib/business-context'
import { AppIcon } from '@/components/AppIcon'
import { INDUSTRIES } from '@/lib/industry-config'
import { Select } from '@/components/Select'
import { typedNumber } from '@/lib/format'
import { BTN, FIELD, LABEL, Modal } from '@/components/forms'
import { disableFaceId, enableFaceId, faceIdEnabled, faceIdLabel, faceIdSupported } from '@/lib/biometric'
import { LogoEditor, renderLogo, type PixelCrop } from '@/components/LogoEditor'
import { useIsMobile } from '@/lib/use-is-mobile'

const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const TEAL_LIGHT = '#EBFAF7'
const RED = '#B91C1C'
const TEXT = '#0B1220'
const TEXT2 = '#1F2937'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const BG = '#FAFAFA'
const WHITE = '#FFFFFF'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const LOGO_BUCKET = 'business-logos'

interface Platform {
  id: string
  name: string
  url: string
}

const TYPE = {
  label: {
    fontSize: '10px',
    fontWeight: 800,
    letterSpacing: '0.08em' as const,
    textTransform: 'uppercase' as const,
    color: TEXT3,
  },
  bodySm: {
    fontSize: '11px',
    fontWeight: 500,
    color: TEXT3,
    lineHeight: 1.45,
  },
  body: {
    fontSize: '12px',
    fontWeight: 500,
    color: TEXT2,
    lineHeight: 1.45,
  },
  titleSm: {
    fontSize: '12px',
    fontWeight: 800,
    color: TEXT,
    lineHeight: 1.3,
  },
  title: {
    fontSize: '13px',
    fontWeight: 700,
    color: TEXT2,
    lineHeight: 1.35,
  },
  valueMd: {
    fontSize: '20px',
    fontWeight: 900,
    color: TEXT,
    letterSpacing: '-0.04em' as const,
    lineHeight: 1,
  },
}


export default function SettingsPage() {
  const router = useRouter()
  const { refresh } = useBusinessData()
  const isMobile = useIsMobile()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [businessId, setBusinessId] = useState('')
  const [userId, setUserId] = useState('')
  const [userEmail, setUserEmail] = useState('')

  const [business, setBusiness] = useState({
    name: '',
    email: '',
    phone: '',
    logo_url: '',
    industry: 'hvac',
    website: '',
    abn: '',
    address: '',
  })

  const [userProfile, setUserProfile] = useState({
    full_name: '',
    role_title: '',
  })

  const [form, setForm] = useState({
    google_review_url: '',
    facebook_review_url: '',
    review_discount_amount: '10',
    review_discount_max: '30',
    review_discount_enabled: true,
  })

  const [bankDetails, setBankDetails] = useState({
    bank_name: '',
    account_name: '',
    bsb: '',
    account_number: '',
    payid: '',
    card_link: '',
    payment_mode: 'bank',
    payment_terms: '14',
    invoice_notes: '',
  })

  // Face ID lock on this device
  const [fid, setFid] = useState<{ uid: string; email: string; supported: boolean; on: boolean } | null>(null)
  const [fidBusy, setFidBusy] = useState(false)
  useEffect(() => {
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const supported = await faceIdSupported()
      setFid({ uid: session.user.id, email: session.user.email || '', supported, on: faceIdEnabled(session.user.id) })
    })()
  }, [])
  async function toggleFid() {
    if (!fid) return
    setFidBusy(true)
    if (fid.on) { disableFaceId(fid.uid); setFid({ ...fid, on: false }) }
    else {
      const ok = await enableFaceId(fid.uid, fid.email)
      if (ok) setFid({ ...fid, on: true })
    }
    setFidBusy(false)
  }

  // Card payments through Stripe: the business connects its own Stripe account
  const [stripeSt, setStripeSt] = useState<{ connected: boolean; ready: boolean } | null>(null)
  const [stripeBusy, setStripeBusy] = useState(false)
  const [stripeMsg, setStripeMsg] = useState('')

  async function stripeCall(action: 'connect' | 'status' | 'disconnect') {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/stripe', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ action }) })
    return { ok: res.ok, body: await res.json().catch(() => ({})) as any }
  }

  useEffect(() => {
    if (!businessId) return
    let live = true
    ;(async () => {
      const returning = new URLSearchParams(window.location.search).get('stripe')
      if (returning) {
        const r = await stripeCall('status')
        if (live && r.ok) setStripeSt({ connected: !!r.body.connected, ready: !!r.body.ready })
        window.history.replaceState(null, '', window.location.pathname)
        return
      }
      const { data } = await supabase.from('business_stripe').select('charges_enabled').eq('business_id', businessId).maybeSingle()
      if (live) setStripeSt({ connected: !!data, ready: !!data?.charges_enabled })
    })()
    return () => { live = false }
  }, [businessId])

  async function connectStripe() {
    setStripeBusy(true)
    setStripeMsg('')
    const r = await stripeCall('connect')
    if (r.ok && r.body.url) { window.location.href = r.body.url; return }
    setStripeMsg(r.body.message || 'Sorry, that did not work. Please try again.')
    setStripeBusy(false)
  }

  async function disconnectStripe() {
    if (!window.confirm('Disconnect Stripe? Customers will no longer be able to pay these invoices by card. Your Stripe account is not deleted.')) return
    setStripeBusy(true)
    const r = await stripeCall('disconnect')
    if (r.ok) setStripeSt({ connected: false, ready: false })
    setStripeBusy(false)
  }

  const [platforms, setPlatforms] = useState<Platform[]>([])
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [openingLogo, setOpeningLogo] = useState(false)
  const [logoOriginalUrl, setLogoOriginalUrl] = useState('')
  const [pendingOriginal, setPendingOriginal] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState('')
  const [selectedImage, setSelectedImage] = useState('')
  const [selectedFileName, setSelectedFileName] = useState('logo.png')
  const [showCropper, setShowCropper] = useState(false)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<PixelCrop | null>(null)
  const [logoRound, setLogoRound] = useState(false)

  useEffect(() => {
    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        router.push('/login')
        return
      }

      setUserId(session.user.id)
      setUserEmail(session.user.email ?? '')

      let { data: userData } = await supabase
        .from('users')
        .select('business_id, full_name, role_title')
        .eq('id', session.user.id)
        .single()

      // New user - create a fresh business + users row server-side. The database only allows
      // this through bootstrap_my_business(), so nobody can attach themselves to another business.
      if (!userData) {
        const { data: newBusinessId, error: setupErr } = await supabase.rpc('bootstrap_my_business')

        if (setupErr || !newBusinessId) {
          setSaveError(`Account setup failed: ${setupErr?.message || 'Could not create business record.'}`)
          setLoading(false)
          return
        }

        userData = { business_id: newBusinessId as string, full_name: '', role_title: '' }
      }

      setBusinessId(userData.business_id)
      setUserProfile({
        full_name: userData.full_name || '',
        role_title: userData.role_title || '',
      })

      const [businessRes, settingsRes] = await Promise.all([
        supabase.from('businesses').select('*').eq('id', userData.business_id).single(),
        supabase.from('business_settings').select('*').eq('business_id', userData.business_id).maybeSingle(),
      ])

      if (businessRes.data) {
        setBusiness({
          name: businessRes.data.name || '',
          email: businessRes.data.email || '',
          phone: businessRes.data.phone || '',
          logo_url: businessRes.data.logo_url || '',
          industry: businessRes.data.industry === 'med_spa' ? 'general_trade' : businessRes.data.industry || 'hvac',
          website: businessRes.data.website || '',
          abn: businessRes.data.abn || '',
          address: businessRes.data.address || '',
        })
        setLogoOriginalUrl(businessRes.data.logo_original_url || '')
      }

      if (settingsRes.data) {
        setForm({
          google_review_url: settingsRes.data.google_review_url || '',
          facebook_review_url: settingsRes.data.facebook_review_url || '',
          review_discount_amount: settingsRes.data.review_discount_amount?.toString() || '10',
          review_discount_max: settingsRes.data.review_discount_max?.toString() || '30',
          review_discount_enabled: settingsRes.data.review_discount_enabled ?? true,
        })

        setPlatforms(settingsRes.data.custom_review_platforms || [])

        setBankDetails({
          bank_name: settingsRes.data.bank_name || '',
          account_name: settingsRes.data.account_name || '',
          bsb: settingsRes.data.bsb || '',
          account_number: settingsRes.data.account_number || '',
          payid: settingsRes.data.payid || '',
          card_link: settingsRes.data.card_link || '',
          payment_mode: settingsRes.data.payment_mode || 'bank',
          payment_terms: settingsRes.data.payment_terms?.toString() || '14',
          invoice_notes: settingsRes.data.invoice_notes || '',
        })
      }

      setLoading(false)
    }

    load()
  }, [router])

  function closeLogoEditor() {
    setShowCropper(false)
    setSelectedImage('')
    setSelectedFileName('logo.png')
    setCroppedAreaPixels(null)
    setPendingOriginal(null)
    setUploadError('')
  }

  async function handleCropAndUpload() {
    if (!selectedImage || !croppedAreaPixels || !businessId) return

    try {
      setUploadingLogo(true)
      setUploadError('')

      // Whatever was framed in the editor, including any clear space around the logo
      const canvas = await renderLogo(selectedImage, croppedAreaPixels, 800, logoRound)
      const croppedBlob: Blob = await new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not create image'))), 'image/png'))
      const filePath = `${businessId}/logo-${Date.now()}.png`

      const { error: uploadErr } = await supabase.storage
        .from(LOGO_BUCKET)
        .upload(filePath, croppedBlob, {
          cacheControl: '3600',
          contentType: 'image/png',
        })

      if (uploadErr) {
        setUploadError(uploadErr.message || 'Logo upload failed.')
        setUploadingLogo(false)
        return
      }

      const { data: publicData } = supabase.storage.from(LOGO_BUCKET).getPublicUrl(filePath)

      if (!publicData?.publicUrl) {
        setUploadError('Could not generate a public logo URL.')
        setUploadingLogo(false)
        return
      }

      // A new upload also keeps the untouched file, so the logo can be re-adjusted later without
      // losing anything this crop cut off. Re-adjusting a saved logo keeps the existing original.
      let originalUrl = logoOriginalUrl
      if (pendingOriginal) {
        originalUrl = ''
        const ext = (pendingOriginal.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
        const originalPath = `${businessId}/original-${Date.now()}.${ext}`
        const { error: originalErr } = await supabase.storage
          .from(LOGO_BUCKET)
          .upload(originalPath, pendingOriginal, { cacheControl: '3600', contentType: pendingOriginal.type || undefined })
        if (!originalErr) originalUrl = supabase.storage.from(LOGO_BUCKET).getPublicUrl(originalPath).data.publicUrl
      }

      // Save logo_url to DB immediately
      const { error: saveErr } = await supabase
        .from('businesses')
        .update({ logo_url: publicData.publicUrl, logo_original_url: originalUrl || null })
        .eq('id', businessId)

      if (saveErr) {
        setUploadError(saveErr.message || 'Your logo could not be saved. Please try again.')
        setUploadingLogo(false)
        return
      }

      setBusiness(prev => ({ ...prev, logo_url: publicData.publicUrl }))
      setLogoOriginalUrl(originalUrl)
      closeLogoEditor()
      setUploadingLogo(false)
      refresh()
    } catch (err: any) {
      setUploadError(err?.message || 'Could not crop and upload image.')
      setUploadingLogo(false)
    }
  }

  function removeLogo() {
    setBusiness(prev => ({ ...prev, logo_url: '' }))
    setLogoOriginalUrl('')
    setUploadError('')
  }

  // Reopen the saved logo in the editor, starting from the original file when there is one
  async function adjustLogo() {
    setUploadError('')
    setOpeningLogo(true)
    try {
      let res = logoOriginalUrl ? await fetch(logoOriginalUrl, { cache: 'no-store' }).catch(() => null) : null
      if (!res?.ok) res = await fetch(business.logo_url, { cache: 'no-store' })
      if (!res.ok) throw new Error('fetch failed')
      const blob = await res.blob()
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(new Error('read failed'))
        reader.readAsDataURL(blob)
      })
      setPendingOriginal(null)
      setSelectedFileName('Current logo')
      setSelectedImage(dataUrl)
      setShowCropper(true)
    } catch {
      setUploadError('Could not open your current logo. Try uploading it again.')
    }
    setOpeningLogo(false)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!businessId || !userId) {
      setSaveError('Your account is not fully set up yet. Please refresh the page and try again.')
      return
    }
    // The message sits above the form and the Save button does not, so bring it into view
    const stop = (message: string) => {
      setSaveError(message)
      requestAnimationFrame(() => document.getElementById('settings-error')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
    }
    // A blank name would send the account back into first-time set-up
    if (!business.name.trim()) {
      stop('Add your business name.')
      return
    }
    // A link without https:// opens the wrong page, and review emails are not sent at all
    const card = bankDetails.payment_mode === 'card' || bankDetails.payment_mode === 'both'
    const links: [string, string][] = [
      ['Google review link', form.google_review_url],
      ['Facebook review link', form.facebook_review_url],
      ...platforms.map(p => [`${p.name || 'review'} link`, p.url] as [string, string]),
      ...(card ? [['card payment link', bankDetails.card_link] as [string, string]] : []),
    ]
    const bad = links.find(([, url]) => (url || '').trim() && !/^https:\/\//i.test(url.trim()))
    if (bad) {
      stop(`The ${bad[0]} should start with https://`)
      return
    }
    setSaving(true)
    setSaved(false)
    setSaveError('')
    setUploadError('')

    const [bizRes, userRes, settingsRes] = await Promise.all([
      // Plain updates: business and user rows are created once by bootstrap_my_business(),
      // and the database no longer allows inserting them from the browser (which upsert needs).
      supabase
        .from('businesses')
        .update({
          name: business.name.trim(),
          logo_url: business.logo_url || null,
          logo_original_url: business.logo_url ? logoOriginalUrl || null : null,
          phone: business.phone,
          email: business.email,
          industry: business.industry,
          website: business.website.trim() || null,
          abn: business.abn.trim() || null,
          address: business.address.trim() || null,
        })
        .eq('id', businessId),

      supabase
        .from('users')
        .update({
          email: userEmail,
          full_name: userProfile.full_name,
          role_title: userProfile.role_title,
        })
        .eq('id', userId),

      supabase.from('business_settings').upsert(
        {
          business_id: businessId,
          google_review_url: form.google_review_url.trim() || null,
          facebook_review_url: form.facebook_review_url.trim() || null,
          review_discount_amount: parseFloat(form.review_discount_amount) || 10,
          review_discount_max: parseFloat(form.review_discount_max) || 30,
          review_discount_enabled: form.review_discount_enabled,
          custom_review_platforms: platforms,
          bank_name: bankDetails.bank_name || null,
          account_name: bankDetails.account_name || null,
          bsb: bankDetails.bsb || null,
          account_number: bankDetails.account_number || null,
          payid: bankDetails.payid.trim() || null,
          card_link: bankDetails.card_link.trim() || null,
          payment_mode: bankDetails.payment_mode,
          payment_terms: typedNumber(bankDetails.payment_terms, 14),
          invoice_notes: bankDetails.invoice_notes || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'business_id' }
      ),
    ])

    setSaving(false)

    const err = bizRes.error || userRes.error || settingsRes.error
    if (err) {
      console.error('Save error:', { bizRes: bizRes.error, userRes: userRes.error, settingsRes: settingsRes.error })
      setSaveError(`Save failed: ${err.message}`)
      return
    }

    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
    refresh()
  }

  function set(field: string, value: any) {
    setForm(prev => ({ ...prev, [field]: value }))
  }

  function setBiz(field: string, value: any) {
    setBusiness(prev => ({ ...prev, [field]: value }))
  }

  function setUser(field: string, value: string) {
    setUserProfile(prev => ({ ...prev, [field]: value }))
  }

  function setBank(field: string, value: string) {
    setBankDetails(prev => ({ ...prev, [field]: value }))
  }

  function addPlatform() {
    setPlatforms(prev => [...prev, { id: crypto.randomUUID(), name: '', url: '' }])
  }

  function updatePlatform(id: string, field: 'name' | 'url', value: string) {
    setPlatforms(prev => prev.map(p => (p.id === id ? { ...p, [field]: value } : p)))
  }

  function removePlatform(id: string) {
    setPlatforms(prev => prev.filter(p => p.id !== id))
  }

  const todayStr = new Date().toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })


  const input: React.CSSProperties = FIELD

  const textArea: React.CSSProperties = {
    ...input,
    height: '88px',
    padding: '10px 12px',
    resize: 'none',
    lineHeight: 1.45,
  }

  const selectStyle: React.CSSProperties = FIELD

  const label: React.CSSProperties = LABEL

  const hint: React.CSSProperties = {
    ...TYPE.bodySm,
    marginTop: '4px',
  }

  const card: React.CSSProperties = {
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '14px',
    overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
  }

  const btnTeal: React.CSSProperties = {
    height: '34px',
    padding: '0 14px',
    background: TEAL,
    color: WHITE,
    border: 'none',
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    cursor: saving || uploadingLogo ? 'not-allowed' : 'pointer',
    opacity: saving || uploadingLogo ? 0.7 : 1,
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
  }

  const btnOutline: React.CSSProperties = {
    height: '34px',
    padding: '0 14px',
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    color: TEXT2,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
  }

  const btnMobileSm: React.CSSProperties = {
    height: '36px',
    padding: '0 12px',
    border: '1px solid #E8EDF2',
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    color: TEXT2,
    background: WHITE,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '5px',
    whiteSpace: 'nowrap',
    flex: 1,
  }

  const btnMobileTeal: React.CSSProperties = {
    ...btnMobileSm,
    background: TEAL,
    border: `1px solid ${TEAL}`,
    color: WHITE,
    cursor: saving || uploadingLogo ? 'not-allowed' : 'pointer',
    opacity: saving || uploadingLogo ? 0.7 : 1,
  }

  function SectionHeader({
    title,
    description,
    action,
  }: {
    title: string
    description: string
    action?: React.ReactNode
  }) {
    return (
      <div
        style={{
          padding: isMobile ? '16px' : '18px 20px',
          borderBottom: `1px solid ${BORDER}`,
          display: 'flex',
          alignItems: isMobile ? 'stretch' : 'center',
          justifyContent: 'space-between',
          flexDirection: isMobile ? 'column' : 'row',
          gap: '14px',
          background: WHITE,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0 }}>
          <div style={{ width: 4, alignSelf: 'stretch', minHeight: 22, borderRadius: '999px', background: TEAL, flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '17px', fontWeight: 900, color: TEXT, letterSpacing: '-0.035em' }}>{title}</span>
            </div>
          </div>
        </div>
        {action}
      </div>
    )
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="form" label="Loading settings" />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', fontFamily: FONT, background: BG, minHeight: '100vh' }}>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: BG }}>
        <div
          style={{
            background: BG,
            borderBottom: `1px solid ${BORDER}`,
            padding: isMobile ? '14px 14px 12px' : '16px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
            gap: '12px',
          }}
        >
          <h1 style={{ fontSize: isMobile ? '20px' : '22px', fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>
            Settings
          </h1>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {saved && <Status label="Saved" tone="success" />}
            <HeaderToolbar
              isMobile={isMobile}
              items={[{ label: saving ? 'Saving...' : 'Save changes', icon: <AppIcon name="tick" size={15} />, tone: 'primary', submitFor: 'settings-form', disabled: saving || uploadingLogo }]}
            />
          </div>
        </div>

        <div className="page-content"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '12px 14px' : '16px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : '48px',
            background: BG,
          }}
        >
          {saveError && (
            <div id="settings-error" role="alert" style={{
              padding: '14px 16px',
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: '12px',
              color: RED,
              fontSize: '13px',
              fontWeight: 600,
              lineHeight: 1.5,
            }}>
              {saveError}
            </div>
          )}

          <form id="settings-form" onSubmit={handleSave} style={{ display: 'grid', gap: '16px' }}>
            <div id="profile-section" style={card}>
              <SectionHeader
                title="Your Profile"
                description="Update the details shown on your account and sidebar."
              />

              <div style={{ padding: isMobile ? '16px' : '16px 20px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label style={label}>Your name</label>
                    <input style={input} value={userProfile.full_name} onChange={e => setUser('full_name', e.target.value)} placeholder="Your full name" />
                    <p style={hint}>Shown in the bottom left of the sidebar</p>
                  </div>

                  <div>
                    <label style={label}>Your title</label>
                    <input style={input} value={userProfile.role_title} onChange={e => setUser('role_title', e.target.value)} placeholder="Owner" />
                    <p style={hint}>Shown below your name in the sidebar</p>
                  </div>
                </div>

                {fid?.supported && (
                  <div style={{ marginTop: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: TEXT }}>{faceIdLabel() === 'Face ID' ? 'Face ID' : 'Fingerprint or face unlock'} on this phone</div>
                      <div style={{ fontSize: 12, color: TEXT3, marginTop: 2, lineHeight: 1.45 }}>{fid.on ? 'On. Opening Jobuls on this phone asks for it first. It only applies to this phone.' : 'Off. Turn it on so opening Jobuls on this phone asks for it first.'}</div>
                    </div>
                    <Switch on={fid.on} disabled={fidBusy} label={`${faceIdLabel() === 'Face ID' ? 'Face ID' : 'Fingerprint or face unlock'} on this phone`} onChange={toggleFid} />
                  </div>
                )}

                <div style={{ marginTop: '18px' }}>
                  <PushToggle />
                </div>
              </div>
            </div>

            <div id="business-section" style={card}>
              <SectionHeader
                title="Business Profile"
                description="Set your core business details and brand identity."
              />

              <div style={{ padding: isMobile ? '16px' : '16px 20px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label style={label}>Business name</label>
                    <input style={input} value={business.name} onChange={e => setBiz('name', e.target.value)} placeholder="Your business name" />
                    <p style={hint}>Shown as subtitle under Jobuls in the sidebar</p>
                  </div>

                  <div>
                    <label style={label}>Phone</label>
                    <input style={input} value={business.phone} onChange={e => setBiz('phone', e.target.value)} placeholder="0400 000 000" />
                  </div>

                  <div style={{ gridColumn: isMobile ? 'span 1' : 'span 2' }}>
                    <label style={label}>Email</label>
                    <input style={input} value={business.email} onChange={e => setBiz('email', e.target.value)} placeholder="hello@yourbusiness.com" />
                  </div>

                  <div>
                    <label style={label}>Website</label>
                    <input style={input} value={business.website} onChange={e => setBiz('website', e.target.value)} placeholder="www.yourbusiness.com.au" inputMode="url" />
                  </div>

                  <div>
                    <label style={label}>ABN</label>
                    <input style={input} value={business.abn} onChange={e => setBiz('abn', e.target.value)} placeholder="00 000 000 000" inputMode="numeric" />
                  </div>

                  <div style={{ gridColumn: isMobile ? 'span 1' : 'span 2' }}>
                    <label style={label}>Business address</label>
                    <input style={input} value={business.address} onChange={e => setBiz('address', e.target.value)} placeholder="Suburb, state" />
                  </div>

                  <div style={{ gridColumn: isMobile ? 'span 1' : 'span 2' }}>
                    <label style={label}>Industry</label>
                    <Select style={selectStyle} value={business.industry} onChange={e => setBiz('industry', e.target.value)}>
                      {[...INDUSTRIES].sort((a, b) => a.label.localeCompare(b.label)).map(ind => (
                        <option key={ind.id} value={ind.id}>{ind.label}</option>
                      ))}
                    </Select>
                    <p style={hint}>Sets the equipment types and field labels, the promotions and reminder emails you send, and how often a job repeats</p>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: '16px',
                    borderRadius: '14px',
                    background: '#F8FAFC',
                    border: `1px solid ${BORDER}`,
                    padding: isMobile ? '14px' : '16px',
                    display: 'flex',
                    flexDirection: isMobile ? 'column' : 'row',
                    alignItems: isMobile ? 'stretch' : 'center',
                    gap: '14px',
                  }}
                >
                  <div
                    style={{
                      width: '72px',
                      height: '72px',
                      borderRadius: '16px',
                      background: WHITE,
                      border: `1px solid ${BORDER}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    {business.logo_url ? (
                      <img src={business.logo_url} alt="Logo preview" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    ) : (
                      <span style={{ fontSize: '11px', fontWeight: 700, color: TEXT3 }}>No logo</span>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ ...TYPE.title, fontSize: '14px', marginBottom: '4px', fontWeight: 900, color: TEXT }}>Business logo</div>
                    <div style={TYPE.bodySm}>Appears in the sidebar next to your business profile.</div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <label
                      htmlFor="logo-upload"
                      style={{
                        ...btnOutline,
                        opacity: uploadingLogo ? 0.7 : 1,
                        cursor: uploadingLogo ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {uploadingLogo ? 'Uploading...' : 'Upload Image'}
                    </label>

                    <input
                      id="logo-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                      style={{ display: 'none' }}
                      disabled={uploadingLogo}
                      onChange={async e => {
                        const file = e.target.files?.[0]
                        if (!file) return
                        setUploadError('')
                        setSelectedFileName(file.name)
                        setPendingOriginal(file)
                        const reader = new FileReader()
                        reader.onload = () => {
                          setSelectedImage(reader.result as string)
                          setShowCropper(true)
                        }
                        reader.readAsDataURL(file)
                        e.currentTarget.value = ''
                      }}
                    />

                    {business.logo_url && (
                      <button
                        type="button"
                        onClick={adjustLogo}
                        disabled={openingLogo || uploadingLogo}
                        style={{ ...btnOutline, opacity: openingLogo ? 0.7 : 1 }}
                      >
                        {openingLogo ? 'Opening...' : 'Adjust'}
                      </button>
                    )}

                    {business.logo_url && (
                      <button
                        type="button"
                        onClick={removeLogo}
                        style={{
                          ...btnOutline,
                          color: RED,
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {uploadError ? <p style={{ ...hint, color: RED }}>{uploadError}</p> : <p style={hint}>PNG, JPG, WEBP, or SVG. You can adjust the size and position before saving, and any time after.</p>}
              </div>
            </div>

            <div id="bank-section" style={card}>
              <SectionHeader
                title="Payment & Bank Details"
                description="These details are printed on invoices sent to customers."
              />

              <div style={{ padding: isMobile ? '16px' : '16px 20px' }}>
                <div
                  style={{
                    padding: '14px 16px',
                    background: TEAL_LIGHT,
                    borderRadius: '14px',
                    border: '1px solid #BFE7E3',
                    fontSize: '13px',
                    fontWeight: 600,
                    color: TEXT2,
                    lineHeight: 1.6,
                    marginBottom: '16px',
                  }}
                >
                  Keep these accurate so payments land correctly and invoice terms stay clear.
                </div>

                <div style={{ marginBottom: '18px' }}>
                  <label style={label}>How customers pay</label>
                  <div className="jb-chips wrap" role="radiogroup" aria-label="How customers pay">
                    {([['bank', 'Bank transfer'], ['card', 'Card'], ['both', 'Both'], ['off', 'Off']] as const).map(([value, text]) => (
                      <button key={value} type="button" role="radio" aria-checked={bankDetails.payment_mode === value} className="jb-chip" onClick={() => setBank('payment_mode', value)}>{text}</button>
                    ))}
                  </div>
                  <p style={hint}>
                    {bankDetails.payment_mode === 'bank' && 'Invoices get a Pay now button. The customer sees the amount and your bank details, and can tap "I have paid" to let you know.'}
                    {bankDetails.payment_mode === 'card' && 'Invoices get a Pay now button for card payments, through your connected Stripe account or your own payment link.'}
                    {bankDetails.payment_mode === 'both' && 'Invoices get a Pay now button. The customer can pay by card (Stripe or your link) or by bank transfer.'}
                    {bankDetails.payment_mode === 'off' && 'No Pay now button. Invoices look as they did before.'}
                  </p>
                </div>

                {(bankDetails.payment_mode === 'card' || bankDetails.payment_mode === 'both') && (
                  <>
                    <div style={{ marginBottom: '18px' }}>
                      <label style={label}>Card payments with Stripe</label>
                      {stripeSt?.ready ? (
                        <>
                          <p style={{ ...hint, marginTop: 0, color: TEXT }}>Stripe is connected. Customers pay the exact amount owing on each invoice, and the invoice is marked paid automatically.</p>
                          <button type="button" disabled={stripeBusy} onClick={disconnectStripe} style={{ ...BTN.secondary, ...(stripeBusy ? BTN.disabled : {}) }}>Disconnect Stripe</button>
                        </>
                      ) : (
                        <>
                          <p style={{ ...hint, marginTop: 0 }}>{stripeSt?.connected ? 'Your Stripe account is connected but not finished yet. Carry on where you left off so it can take card payments.' : 'Connect your own Stripe account. Each invoice then gets its own card payment page for the exact amount, and is marked paid automatically. Money goes straight to your Stripe account, and Stripe charges its normal card fee.'}</p>
                          <button type="button" disabled={stripeBusy} onClick={connectStripe} style={{ ...BTN.primary, ...(stripeBusy ? BTN.disabled : {}) }}>{stripeBusy ? 'Opening Stripe...' : stripeSt?.connected ? 'Finish Stripe setup' : 'Connect Stripe'}</button>
                          {stripeMsg && <p style={{ ...hint, color: '#B42318' }}>{stripeMsg}</p>}
                        </>
                      )}
                    </div>

                    {!stripeSt?.ready && (
                      <div style={{ marginBottom: '18px' }}>
                        <label style={label}>Or use your own card payment link</label>
                        <input style={input} value={bankDetails.card_link} onChange={e => setBank('card_link', e.target.value)} placeholder="https://buy.stripe.com/..." />
                        <p style={hint}>Optional. Paste a link from your card provider (it must start with https://). If it can carry an amount, add <b>{'{amount}'}</b> and <b>{'{invoice}'}</b> where they belong. Payments through a link are not marked paid automatically: you confirm them, as with bank transfers.</p>
                      </div>
                    )}
                  </>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '14px' }}>
                  <div>
                    <label style={label}>Bank name</label>
                    <input style={input} value={bankDetails.bank_name} onChange={e => setBank('bank_name', e.target.value)} placeholder="e.g. Commonwealth Bank" />
                  </div>

                  <div>
                    <label style={label}>Account name</label>
                    <input style={input} value={bankDetails.account_name} onChange={e => setBank('account_name', e.target.value)} placeholder="e.g. Your Business Pty Ltd" />
                  </div>

                  <div>
                    <label style={label}>BSB</label>
                    <input style={input} value={bankDetails.bsb} onChange={e => setBank('bsb', e.target.value)} placeholder="062-000" />
                    <p style={hint}>6 digits, format: XXX-XXX</p>
                  </div>

                  <div>
                    <label style={label}>Account number</label>
                    <input style={input} value={bankDetails.account_number} onChange={e => setBank('account_number', e.target.value)} placeholder="12345678" />
                  </div>

                  <div>
                    <label style={label}>PayID (optional)</label>
                    <input style={input} value={bankDetails.payid} onChange={e => setBank('payid', e.target.value)} placeholder="e.g. 0412 345 678 or hello@yourbusiness.com.au" />
                    <p style={hint}>Shown on the Pay now page with a copy button</p>
                  </div>

                  <div>
                    <label style={label}>Payment terms</label>
                    <Select style={selectStyle} value={bankDetails.payment_terms} onChange={e => setBank('payment_terms', e.target.value)}>
                      <option value="0">Due on receipt</option>
                      <option value="7">7 days</option>
                      <option value="14">14 days</option>
                      <option value="21">21 days</option>
                      <option value="30">30 days</option>
                    </Select>
                    <p style={hint}>Shown on invoice as due within X days</p>
                  </div>

                  <div style={{ gridColumn: isMobile ? 'span 1' : 'span 2' }}>
                    <label style={label}>Default invoice notes</label>
                    <textarea
                      style={textArea}
                      value={bankDetails.invoice_notes}
                      onChange={e => setBank('invoice_notes', e.target.value)}
                      placeholder="e.g. Please include invoice number as reference. Thank you for your business!"
                    />
                    <p style={hint}>Printed at the bottom of every invoice</p>
                  </div>
                </div>
              </div>
            </div>

            <div id="reviews-section" style={card}>
              <SectionHeader
                title="Review Platforms"
                description="Add the links shown to customers after each job."
                action={
                  <button
                    type="button"
                    onClick={addPlatform}
                    style={{
                      ...btnOutline,
                      width: isMobile ? '100%' : 'auto',
                    }}
                  >
                    <span style={{ fontSize: '16px', lineHeight: 1 }}>+</span>
                    Add Platform
                  </button>
                }
              />

              <div style={{ padding: isMobile ? '16px' : '16px 20px' }}>
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    color: TEXT2,
                    lineHeight: 1.6,
                    padding: '14px 16px',
                    background: TEAL_LIGHT,
                    borderRadius: '14px',
                    border: '1px solid #BFE7E3',
                    marginBottom: '16px',
                  }}
                >
                  Add your review page links below. These appear on the customer registration page after each installation.
                </div>

                <div style={{ display: 'grid', gap: '14px' }}>
                  <div>
                    <label style={label}>Google review link</label>
                    <input style={input} value={form.google_review_url} onChange={e => set('google_review_url', e.target.value)} placeholder="https://g.page/r/your-business/review" />
                    <p style={hint}>Find this in your Google Business Profile then get more reviews</p>
                  </div>

                  <div>
                    <label style={label}>Facebook review link</label>
                    <input style={input} value={form.facebook_review_url} onChange={e => set('facebook_review_url', e.target.value)} placeholder="https://www.facebook.com/your-page/reviews" />
                    <p style={hint}>Go to your Facebook page, reviews tab, then copy the URL</p>
                  </div>

                  {platforms.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ ...TYPE.title, fontSize: '13px', fontWeight: 900, color: TEXT }}>Additional platforms</div>
                      {platforms.map(p => (
                        <div
                          key={p.id}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? '1fr' : '1fr 2fr auto',
                            gap: '10px',
                            alignItems: 'center',
                            padding: '12px',
                            background: '#F8FAFC',
                            border: `1px solid ${BORDER}`,
                            borderRadius: '14px',
                          }}
                        >
                          <input style={input} value={p.name} onChange={e => updatePlatform(p.id, 'name', e.target.value)} placeholder="Platform name" />

                          <input style={input} value={p.url} onChange={e => updatePlatform(p.id, 'url', e.target.value)} placeholder="https://..." />

                          <button
                            type="button"
                            onClick={() => removePlatform(p.id)}
                            style={{
                              height: '42px',
                              width: isMobile ? '100%' : '42px',
                              borderRadius: '10px',
                              border: `1px solid ${BORDER}`,
                              background: WHITE,
                              color: RED,
                              cursor: 'pointer',
                              fontSize: '16px',
                              fontWeight: 900,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <EmailAccountsCard isMobile={isMobile} />

            <div id="discount-section" style={card}>
              <SectionHeader
                title="Review Discount"
                description="Control the offer shown after customers leave reviews."
              />

              <div style={{ padding: isMobile ? '16px' : '16px 20px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '14px',
                    padding: '16px',
                    background: '#F8FAFC',
                    borderRadius: '14px',
                    border: `1px solid ${BORDER}`,
                    marginBottom: '14px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 900, color: TEXT, marginBottom: '3px' }}>Enable review discount</div>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: TEXT3 }}>Show the discount offer on the customer registration page</div>
                  </div>

                  <div
                    onClick={() => set('review_discount_enabled', !form.review_discount_enabled)}
                    style={{
                      width: '44px',
                      height: '24px',
                      borderRadius: '12px',
                      background: form.review_discount_enabled ? TEAL : '#D1D5DB',
                      cursor: 'pointer',
                      position: 'relative',
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        top: '3px',
                        left: form.review_discount_enabled ? '23px' : '3px',
                        width: '18px',
                        height: '18px',
                        borderRadius: '50%',
                        background: WHITE,
                        transition: 'left 0.15s',
                      }}
                    />
                  </div>
                </div>

                {form.review_discount_enabled && (
                  <div style={{ display: 'grid', gap: '14px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '14px' }}>
                      <div>
                        <label style={label}>Discount per review</label>
                        <input type="number" min="1" style={input} value={form.review_discount_amount} onChange={e => set('review_discount_amount', e.target.value)} placeholder="10" />
                        <p style={hint}>Amount off their next service per review left</p>
                      </div>

                      <div>
                        <label style={label}>Maximum discount</label>
                        <input type="number" min="1" style={input} value={form.review_discount_max} onChange={e => set('review_discount_max', e.target.value)} placeholder="30" />
                        <p style={hint}>Cap on total discount across all platforms</p>
                      </div>
                    </div>

                    <div
                      style={{
                        borderRadius: '14px',
                        background: TEAL_LIGHT,
                        border: '1px solid #BFE7E3',
                        padding: '14px 16px',
                      }}
                    >
                      <div style={{ ...TYPE.title, color: TEAL_DARK, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 900 }}>
                        <AppIcon name="eye" size={16} />
                        Customer preview
                      </div>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: TEXT2, lineHeight: 1.7 }}>
                        For each review left below, receive <strong>${form.review_discount_amount || '10'} off</strong> your next service. Up to <strong>${form.review_discount_max || '30'} total</strong>.
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>

      {showCropper && (
        <Modal
          title="Adjust logo"
          size="xl"
          busy={uploadingLogo}
          onClose={closeLogoEditor}
          footer={
            <>
              {uploadError && (
                <div role="alert" style={{ flexBasis: '100%', fontSize: 13, fontWeight: 600, color: RED, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
                  {uploadError}
                </div>
              )}
              <button type="button" disabled={uploadingLogo} onClick={closeLogoEditor} style={{ ...BTN.secondary, ...(uploadingLogo ? BTN.disabled : {}) }}>
                Cancel
              </button>
              {/* Fixed width and full colour, so the button doesn't jump or fade while it saves */}
              <button
                type="button"
                onClick={handleCropAndUpload}
                disabled={uploadingLogo}
                style={{ ...BTN.primary, minWidth: 118, cursor: uploadingLogo ? 'default' : 'pointer' }}
              >
                {uploadingLogo ? 'Saving...' : 'Save image'}
              </button>
            </>
          }
        >
          <div style={{ fontSize: 12, color: TEXT3, fontWeight: 600, marginBottom: 12, overflowWrap: 'anywhere' }}>{selectedFileName}</div>
          <div style={{ opacity: uploadingLogo ? 0.55 : 1, pointerEvents: uploadingLogo ? 'none' : 'auto', transition: 'opacity 0.15s ease' }}>
          <LogoEditor
            image={selectedImage}
            businessName={business.name}
            personName={userProfile.full_name}
            onChange={(area, round) => {
              setCroppedAreaPixels(area)
              setLogoRound(round)
            }}
          />
          </div>
        </Modal>
      )}
    </div>
  )
}
