'use client'

import { useLinkParam, useLiveTick } from '@/lib/use-live'
import React, { useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { readCache, writeCache } from '@/lib/page-cache'
import { PageSkeleton } from '@/components/Skeleton'
import { StatStrip } from '@/components/StatStrip'
import { monthlyTrend } from '@/lib/trend'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { useBusinessData } from '@/lib/business-context'
import { can } from '@/lib/team-access'
import { getLineItemPlaceholder } from '@/lib/industry-config'
import { AppIcon } from '@/components/AppIcon'
import { DataList, PersonCell, TextCell, StatusSelect } from '@/components/DataList'
import type { StatusTone } from '@/components/Status'
import { Select } from '@/components/Select'
import { money, moneyWhole, typedNumber } from '@/lib/format'
import { BTN, ConfirmDialog, FIELD, FIELD_LINE, LABEL, Modal, Toast } from '@/components/forms'
import { CustomerPicker } from '@/components/CustomerPicker'
import { PriceListPicker, withPicked } from '@/components/PriceListPicker'
import { QuoteView } from './QuoteView'
import { randomQuoteNumber } from '@/lib/quote-number'
import { toYMD } from '@/lib/service'
import { useIsMobile } from '@/lib/use-is-mobile'
import { useCachedStart } from '@/lib/use-cached-start'

const QUOTE_SELECT = '*, customers(first_name, last_name, suburb, phone, email, address)'

const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const TEAL_LIGHT = '#EBFAF7'
const RED = '#B91C1C'
const BLUE = '#1E3A8A'
const GREEN = '#166534'
const TEXT = '#0B1220'
const TEXT2 = '#1F2937'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const BG = '#FAFAFA'
const WHITE = '#FFFFFF'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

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
  valueLg: {
    fontSize: '28px',
    fontWeight: 900,
    letterSpacing: '-0.05em' as const,
    lineHeight: 1,
  },
  valueSm: {
    fontSize: '16px',
    fontWeight: 900,
    color: TEXT,
    letterSpacing: '-0.04em' as const,
    lineHeight: 1,
  },
}

const STATUS_STYLES: Record<string, { label: string }> = {
  draft: { label: 'Draft' },
  sent: { label: 'Sent' },
  accepted: { label: 'Accepted' },
  declined: { label: 'Declined' },
  expired: { label: 'Expired' },
}

// Statuses are shown as a quiet dot and text: only a decline is red, only accepted is teal
const QUOTE_TONE: Record<string, StatusTone> = { draft: 'muted', sent: 'neutral', accepted: 'success', declined: 'danger', expired: 'muted' }

type LineItem = { description: string; qty: number; unit_price: number }
type Quote = {
  id: string
  quote_number: string
  status: string
  total: number
  subtotal: number
  tax_rate: number
  tax_amount: number
  notes: string
  valid_until: string
  deposit_percent?: number | null
  created_at: string
  line_items: LineItem[]
  customers: {
    first_name: string
    last_name: string
    suburb: string
    phone: string
    email: string
    address?: string
  }
}

function IconSpark({ size = 16 }: { size?: number }) {
  return <AppIcon name="sparkle" size={size} />
}

function IconPlus({ size = 13 }: { size?: number }) {
  return <AppIcon name="add" size={size} />
}

function IconFilter({ size = 15 }: { size?: number }) {
  return <AppIcon name="filter" size={size} />
}

function IconSearch({ size = 15 }: { size?: number }) {
  return <AppIcon name="search" size={size} />
}

function IconExternalLink({ size = 14 }: { size?: number }) {
  return <AppIcon name="external-link" size={size} />
}

function IconArrow({ size = 14 }: { size?: number }) {
  return <AppIcon name="arrow-right" size={size} />
}

function pctChange(current: number, previous: number) {
  if (previous === 0) {
    if (current === 0) return 0
    return 100
  }
  return Math.round(((current - previous) / previous) * 100)
}

export default function QuotesPage() {
  const router = useRouter()
  const { business, access } = useBusinessData()
  const isMobile = useIsMobile()
  const lineItemPlaceholder = getLineItemPlaceholder(business?.industry)
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Quote | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingCustomer, setSavingCustomer] = useState(false)
  const [businessId, setBusinessId] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Quote | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [businessInfo, setBusinessInfo] = useState<any>(null)
  const [notice, setNotice] = useState('')
  const [done, setDone] = useState('')

  const [form, setForm] = useState({
    customer_id: '',
    valid_until: '',
    notes: '',
    tax_rate: '10',
    deposit_percent: '',
    line_items: [{ description: '', qty: 1, unit_price: 0 }] as LineItem[],
  })

  // Keep the device's copy in step with what is on screen (including edits made here)

  const uid = useRef('')

  useCachedStart<any>('quotes', cached => {
    setQuotes(cached.quotes)
    setCustomers(cached.customers)
    setBusinessInfo(cached.info)
    setLoading(false)
  })

  useEffect(() => {

    if (!loading && uid.current) writeCache('quotes', uid.current, { quotes, customers, info: businessInfo })

  }, [loading, quotes, customers, businessInfo])


  const live = useLiveTick(['quotes', 'customers'])
  useEffect(() => {
    async function load() {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        router.push('/login')
        return
      }

      uid.current = session.user.id

      const cached = readCache<any>('quotes', session.user.id)

      if (cached) {

        setQuotes(cached.quotes)

        setCustomers(cached.customers)

        setBusinessInfo(cached.info)

        setLoading(false)

      }

      const { data: userData } = await getUserRow(session.user.id)

      if (!userData) {
        setLoading(false)
        return
      }

      setBusinessId(userData.business_id)

      const [quotesRes, customersRes, businessRes] = await Promise.all([
        supabase
          .from('quotes')
          .select(QUOTE_SELECT)
          .eq('business_id', userData.business_id)
          .order('created_at', { ascending: false }),
        supabase
          .from('customers')
          .select('id, first_name, last_name, suburb')
          .eq('business_id', userData.business_id)
          .order('first_name'),
        supabase.from('businesses').select('*').eq('id', userData.business_id).single(),
      ])

      if (quotesRes.error || customersRes.error) {
        setLoading(false)
        return
      }

      setQuotes((quotesRes.data as Quote[]) || [])
      setCustomers(customersRes.data || [])
      setBusinessInfo(businessRes.data)
      setLoading(false)
    }

    load()
  }, [router, live])

  useLinkParam('open', quotes, id => {
    const found = quotes.some(q => q.id === id)
    if (found) setViewingId(id)
    return found
  })

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const customerId = query.get('customer_id')
    if (query.get('new') !== '1' || !customerId) return
    setForm(current => ({ ...current, customer_id: customerId }))
    setShowForm(true)
    router.replace('/dashboard/quotes', { scroll: false })
  }, [router])

  function closeForm() {
    setShowForm(false)
    setEditing(null)
    setForm({ customer_id: '', valid_until: '', notes: '', tax_rate: '10', deposit_percent: '', line_items: [{ description: '', qty: 1, unit_price: 0 }] })
  }

  function openEdit(q: Quote) {
    setEditing(q)
    setForm({
      customer_id: (q as any).customer_id || '',
      valid_until: q.valid_until ? String(q.valid_until).slice(0, 10) : '',
      notes: q.notes || '',
      tax_rate: String(q.tax_rate ?? 10),
      deposit_percent: q.deposit_percent ? String(Number(q.deposit_percent)) : '',
      line_items: q.line_items?.length ? q.line_items.map(l => ({ ...l, qty: Number(l.qty) || 0, unit_price: Number(l.unit_price) || 0 })) : [{ description: '', qty: 1, unit_price: 0 }],
    })
    setViewingId(null)
    setShowForm(true)
  }

  function calcTotals(items: LineItem[], taxRate: number) {
    const subtotal = items.reduce((s, i) => s + i.qty * i.unit_price, 0)
    const tax_amount = subtotal * (taxRate / 100)
    return { subtotal, tax_amount, total: subtotal + tax_amount }
  }

  function setLine(idx: number, field: keyof LineItem, value: any) {
    const items = [...form.line_items]
    items[idx] = { ...items[idx], [field]: field === 'description' ? value : parseFloat(value) || 0 }
    setForm(f => ({ ...f, line_items: items }))
  }

  function addLine() {
    setForm(f => ({ ...f, line_items: [...f.line_items, { description: '', qty: 1, unit_price: 0 }] }))
  }

  function removeLine(idx: number) {
    setForm(f => ({
      ...f,
      line_items: f.line_items.length === 1 ? f.line_items : f.line_items.filter((_, i) => i !== idx),
    }))
  }

  async function handleSave() {
    if (!form.customer_id) return

    const deposit = form.deposit_percent.trim() === '' ? 0 : typedNumber(form.deposit_percent, -1)
    if (editing?.status !== 'accepted' && !(deposit >= 0 && deposit <= 100)) {
      setNotice('Enter a deposit between 1 and 100 per cent, or leave it empty.')
      return
    }
    const deposit_percent = deposit || null

    setSaving(true)
    const taxRate = typedNumber(form.tax_rate, 10)
    const { subtotal, tax_amount, total } = calcTotals(form.line_items, taxRate)

    if (editing) {
      // An accepted quote is an agreement, so only its notes can change
      const locked = editing.status === 'accepted'
      const payload: any = locked
        ? { notes: form.notes }
        : {
            line_items: form.line_items,
            subtotal,
            tax_rate: taxRate,
            tax_amount,
            total,
            notes: form.notes,
            valid_until: form.valid_until || null,
            deposit_percent,
            ...(editing.status === 'draft' ? { customer_id: form.customer_id } : {}),
          }
      const res = await supabase.from('quotes').update(payload).eq('id', editing.id).select(QUOTE_SELECT).single()
      if (res.error || !res.data) {
        setNotice('The quote could not be saved. Please try again.')
        setSaving(false)
        return
      }
      const updated = res.data as Quote
      setQuotes(prev => prev.map(q => (q.id === updated.id ? updated : q)))
      setViewingId(updated.id)
      closeForm()
      setSaving(false)
      return
    }
    // A random number that no other quote has. The database also refuses repeats; if it ever says a number is
    // taken, another is tried.
    const taken = quotes.map(q => q.quote_number)
    let data: Quote | null = null
    let failed = false
    for (let attempt = 0; attempt < 6 && !data; attempt++) {
      const quote_number = randomQuoteNumber(taken)
      const res = await supabase
        .from('quotes')
        .insert({
          business_id: businessId,
          customer_id: form.customer_id,
          quote_number,
          status: 'draft',
          line_items: form.line_items,
          subtotal,
          tax_rate: taxRate,
          tax_amount,
          total,
          notes: form.notes,
          valid_until: form.valid_until || null,
          deposit_percent,
        })
        .select(QUOTE_SELECT)
        .single()
      if (res.data) data = res.data as Quote
      else if (res.error?.code === '23505') taken.push(quote_number)
      else {
        failed = true
        break
      }
    }

    if (data) {
      setQuotes(prev => [data as Quote, ...prev])
    } else if (failed || !data) {
      setNotice('The quote could not be saved. Please try again.')
      setSaving(false)
      return
    }

    closeForm()
    setSaving(false)
  }

  async function updateStatus(id: string, status: string) {
    const { error } = await supabase.from('quotes').update({ status }).eq('id', id)
    if (error) {
      setNotice('The status could not be changed. Please try again.')
      return
    }
    // Accepted by hand (a phone call, say): the deposit invoice is made as a draft, ready to check and send
    if (status === 'accepted' && quotes.find(q => q.id === id)?.deposit_percent && can(access, 'invoices')) {
      const { data, error: depositError } = await supabase.rpc('create_deposit_invoice', { p_quote: id })
      if (depositError) setNotice('Accepted, but the deposit invoice could not be made. Open the quote to try again.')
      else if (data) setDone(`Deposit invoice ${(data as { invoice_number: string }).invoice_number} made as a draft. Send it from Invoices.`)
    }
    setQuotes(prev => prev.map(q => (q.id === id ? { ...q, status } : q)))
  }

  async function deleteQuote(id: string) {
    setDeleting(true)
    // An invoice made from this quote stays; it just stops pointing at it (the database would refuse the delete)
    const unlinked = await supabase.from('invoices').update({ quote_id: null }).eq('quote_id', id)
    const { error } = unlinked.error ? unlinked : await supabase.from('quotes').delete().eq('id', id)
    if (!error) {
      setQuotes(prev => prev.filter(q => q.id !== id))
      if (viewingId === id) setViewingId(null)
      setDeleteTarget(null)
    } else {
      setNotice('The quote could not be deleted. Please try again.')
    }
    setDeleting(false)
  }

  const viewing = quotes.find(q => q.id === viewingId) || null

  const statusCounts = useMemo(() => {
    const counts = { draft: 0, sent: 0, accepted: 0, declined: 0, expired: 0 }
    quotes.forEach(q => {
      if (counts[q.status as keyof typeof counts] !== undefined) {
        counts[q.status as keyof typeof counts]++
      }
    })
    return counts
  }, [quotes])

  const quoteTabs = [
    { value: 'all', label: 'All quotes', count: quotes.length },
    ...(['draft', 'sent', 'accepted', 'declined', 'expired'] as const).map(k => ({
      value: k,
      label: STATUS_STYLES[k].label,
      count: statusCounts[k],
    })),
  ]

  const filtered = useMemo(() => {
    const byStatus = filterStatus === 'all' ? quotes : quotes.filter(q => q.status === filterStatus)
    if (!search.trim()) return byStatus

    const term = search.toLowerCase()
    return byStatus.filter(q => {
      const name = `${q.customers?.first_name || ''} ${q.customers?.last_name || ''}`.toLowerCase()
      const suburb = (q.customers?.suburb || '').toLowerCase()
      const number = (q.quote_number || '').toLowerCase()
      const notes = (q.notes || '').toLowerCase()
      return name.includes(term) || suburb.includes(term) || number.includes(term) || notes.includes(term)
    })
  }, [quotes, filterStatus, search])

  const todayStr = new Date().toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const taxRatePreview = typedNumber(form.tax_rate, 10)
  const previewTotals = calcTotals(form.line_items, taxRatePreview)

  const totalValue = useMemo(() => quotes.reduce((sum, q) => sum + Number(q.total || 0), 0), [quotes])
  const acceptedValue = useMemo(() => quotes.filter(q => q.status === 'accepted').reduce((sum, q) => sum + Number(q.total || 0), 0), [quotes])

  const now = new Date()
  const startCurrent30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)
  const startPrev30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60)

  function inRange(dateStr?: string | null, start?: Date, end?: Date) {
    if (!dateStr) return false
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return false
    return d >= start! && d < end!
  }

  const currentQuotes = quotes.filter(q => inRange(q.created_at, startCurrent30, now)).length
  const prevQuotes = quotes.filter(q => inRange(q.created_at, startPrev30, startCurrent30)).length

  const currentAccepted = quotes.filter(q => q.status === 'accepted' && inRange(q.created_at, startCurrent30, now)).length
  const prevAccepted = quotes.filter(q => q.status === 'accepted' && inRange(q.created_at, startPrev30, startCurrent30)).length

  const currentSent = quotes.filter(q => q.status === 'sent' && inRange(q.created_at, startCurrent30, now)).length
  const prevSent = quotes.filter(q => q.status === 'sent' && inRange(q.created_at, startPrev30, startCurrent30)).length

  const currentDrafts = quotes.filter(q => q.status === 'draft' && inRange(q.created_at, startCurrent30, now)).length
  const prevDrafts = quotes.filter(q => q.status === 'draft' && inRange(q.created_at, startPrev30, startCurrent30)).length

  const quotesDelta = pctChange(currentQuotes, prevQuotes)
  const acceptedDelta = pctChange(currentAccepted, prevAccepted)
  const sentDelta = pctChange(currentSent, prevSent)
  const draftDelta = pctChange(currentDrafts, prevDrafts)

  const statChips = [
    {
      label: 'Quotes',
      trend: monthlyTrend(quotes, q => q.created_at),
      value: quotes.length.toLocaleString('en-AU'),
      sub: `${quotesDelta >= 0 ? '+' : ''}${quotesDelta}% last 30 days`,
      onClick: () => setFilterStatus('all'),
    },
    {
      label: 'Accepted',
      trend: monthlyTrend(quotes.filter(q => q.status === 'accepted'), q => q.created_at),
      value: statusCounts.accepted.toLocaleString('en-AU'),
      sub: `${acceptedDelta >= 0 ? '+' : ''}${acceptedDelta}% last 30 days`,
      onClick: () => setFilterStatus('accepted'),
    },
    {
      label: 'Sent',
      value: statusCounts.sent.toLocaleString('en-AU'),
      sub: `${sentDelta >= 0 ? '+' : ''}${sentDelta}% last 30 days`,
      onClick: () => setFilterStatus('sent'),
    },
    {
      label: 'Draft',
      value: statusCounts.draft.toLocaleString('en-AU'),
      sub: `${draftDelta >= 0 ? '+' : ''}${draftDelta}% last 30 days`,
      onClick: () => setFilterStatus('draft'),
    },
  ]

  const card: React.CSSProperties = {
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '14px',
    overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
  }

  const sideCard: React.CSSProperties = {
    ...card,
    padding: '16px',
  }

  const cardArrowBtn: React.CSSProperties = {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: TEXT3,
    padding: 0,
    display: 'flex',
    alignItems: 'center',
  }

  const inp: React.CSSProperties = FIELD

  const lbl: React.CSSProperties = LABEL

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
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  }

  const btnPrimary: React.CSSProperties = {
    height: '34px',
    padding: '0 14px',
    background: TEAL,
    color: WHITE,
    border: 'none',
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', background: BG, fontFamily: FONT }}>
        <PageSkeleton variant="list" label="Loading quotes" />
      </div>
    )
  }

  return (
    <div
      style={{
        display: 'flex',
        fontFamily: FONT,
        background: BG,
        minHeight: '100vh',
      }}
    >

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
          }}
        >
          <h1 style={{ fontSize: isMobile ? '20px' : '22px', fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Quotes</h1>
          <HeaderToolbar
            isMobile={isMobile}
            search={{ value: search, onChange: setSearch, placeholder: 'Search...' }}
            items={[
              { label: 'New quote', icon: <AppIcon name="add" size={15} />, tone: 'primary', onClick: () => setShowForm(true) },
            ]}
          />
        </div>

        <div className="page-content"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '12px' : '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : '48px',
            background: BG,
          }}
        >
          <StatStrip items={statChips} isMobile={isMobile} />

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0,1fr)',
              gap: '14px',
              alignItems: 'start',
            }}
          >
            <DataList<Quote>
              title="Quote list"
              isMobile={isMobile}
              rows={filtered}
              rowKey={q => q.id}
              emptyText="No quotes found."
              onRowClick={q => setViewingId(q.id)}
              rowActions={row => [
                { label: 'Open quote', onClick: q => setViewingId(q.id) },
                { label: 'Edit quote', onClick: q => openEdit(q) },
                ...(row.status === 'declined' || !can(access, 'invoices') ? [] : [{ label: 'Create invoice', onClick: (q: Quote) => router.push(`/dashboard/invoices?quote_id=${q.id}`) }]),
                { label: 'Delete quote', danger: true, onClick: q => setDeleteTarget(q) },
              ]}
              tabs={quoteTabs}
              activeTab={filterStatus}
              onTabChange={setFilterStatus}
              columns={[
                {
                  key: 'customer',
                  label: 'Customer / Quote',
                  width: 'minmax(0,1.5fr)',
                  render: q => (
                    <PersonCell
                      name={`${q.customers?.first_name || ''} ${q.customers?.last_name || ''}`.trim() || 'Unknown customer'}
                      sub={[q.quote_number, q.customers?.suburb || 'No suburb'].filter(Boolean).join(' · ')}
                    />
                  ),
                },
                {
                  key: 'total',
                  label: 'Total',
                  width: '100px',
                  mobileLabel: 'Total',
                  render: q => <TextCell strong>{money(Number(q.total || 0))}</TextCell>,
                },
                {
                  key: 'valid',
                  label: 'Valid until',
                  width: '120px',
                  mobileLabel: 'Valid until',
                  render: q => (
                    <TextCell>
                      {q.valid_until ? new Date(q.valid_until).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set'}
                      {/* The online page stops taking acceptances after this date, so say so here too */}
                      {q.status === 'sent' && q.valid_until && String(q.valid_until).slice(0, 10) < toYMD(new Date()) && <span style={{ display: 'block', color: '#B91C1C', fontWeight: 700 }}>Date passed</span>}
                    </TextCell>
                  ),
                },
                {
                  key: 'status',
                  label: 'Status',
                  width: '130px',
                  render: q => {
                    return (
                      <StatusSelect
                        value={q.status}
                        options={Object.entries(STATUS_STYLES).map(([k, v]) => ({ value: k, label: v.label }))}
                        onChange={v => updateStatus(q.id, v)}
                        tone={QUOTE_TONE[q.status] || 'muted'}
                        label="Quote status"
                      />
                    )
                  },
                },
              ]}
            />
          </div>
        </div>
      </div>

      {showForm && (
        <Modal
          title={editing ? `Edit ${editing.quote_number}` : 'New quote'}
          size="lg"
          busy={saving || savingCustomer}
          onClose={closeForm}
          footer={
            <>
              <button type="button" onClick={closeForm} style={BTN.secondary}>Cancel</button>
              <button type="button" onClick={handleSave} disabled={saving || savingCustomer || !form.customer_id} style={{ ...BTN.primary, ...(saving || savingCustomer || !form.customer_id ? BTN.disabled : {}) }}>
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Create quote'}
              </button>
            </>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

              {editing && editing.status !== 'draft' ? (
                <div>
                  <label style={lbl}>Customer</label>
                  <div style={{ ...inp, display: 'flex', alignItems: 'center', background: '#F8FAFC', color: TEXT2 }}>{[editing.customers?.first_name, editing.customers?.last_name].filter(Boolean).join(' ') || 'Unknown customer'}</div>
                </div>
              ) : (
                <CustomerPicker
                  customers={customers}
                  value={form.customer_id}
                  onChange={id => setForm(f => ({ ...f, customer_id: id }))}
                  businessId={businessId}
                  onCreated={c => setCustomers(prev => [...prev, c].sort((a, b) => String(a.first_name).localeCompare(String(b.first_name))))}
                  isMobile={isMobile}
                  onBusy={setSavingCustomer}
                />
              )}

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                  gap: '12px',
                }}
              >
                <div>
                  <label style={lbl}>Valid until</label>
                  <input type="date" className="jb-date" style={inp} disabled={editing?.status === 'accepted'} value={form.valid_until} onChange={e => setForm(f => ({ ...f, valid_until: e.target.value }))} />
                </div>

                <div>
                  <label style={lbl}>GST rate (%)</label>
                  <input type="number" style={inp} disabled={editing?.status === 'accepted'} value={form.tax_rate} onChange={e => setForm(f => ({ ...f, tax_rate: e.target.value }))} placeholder="10" />
                </div>
              </div>

              <div>
                <label style={lbl}>Deposit when accepted (%)</label>
                <input type="number" inputMode="decimal" min="0" max="100" style={inp} disabled={editing?.status === 'accepted'} value={form.deposit_percent} onChange={e => setForm(f => ({ ...f, deposit_percent: e.target.value }))} placeholder="No deposit" />
                <div style={{ fontSize: 12, color: TEXT3, marginTop: 4, lineHeight: 1.5 }}>
                  {typedNumber(form.deposit_percent, 0) > 0 && typedNumber(form.deposit_percent, 0) <= 100
                    ? `The customer is asked for ${money(Math.round(calcTotals(form.line_items, typedNumber(form.tax_rate, 10)).total * typedNumber(form.deposit_percent, 0)) / 100)} when they accept. `
                    : ''}
                  Some states limit deposits on home building work (10% in NSW).
                </div>
              </div>

              <fieldset disabled={editing?.status === 'accepted'} style={{ border: 'none', padding: 0, margin: 0, minWidth: 0, opacity: editing?.status === 'accepted' ? 0.55 : 1 }}>
                <label style={lbl}>Line items</label>

                <div
                  style={{
                    border: `1px solid ${BORDER}`,
                    borderRadius: '12px',
                    overflow: 'hidden',
                    background: WHITE,
                  }}
                >
                  {!isMobile ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 70px 110px 40px',
                        background: '#F8FAFC',
                        padding: '10px 12px',
                        borderBottom: `1px solid ${BORDER}`,
                      }}
                    >
                      {['Description', 'Qty', 'Unit $', ''].map(h => (
                        <div
                          key={h}
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            color: TEXT3,
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          {h}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {form.line_items.map((item, idx) => {
                    const cell: React.CSSProperties = { ...inp, height: isMobile ? '42px' : '34px', border: isMobile ? `1px solid ${FIELD_LINE}` : 'none', background: isMobile ? WHITE : 'transparent', padding: isMobile ? '0 14px' : '0 8px' }
                    const mini: React.CSSProperties = { display: isMobile ? 'block' : 'none', fontSize: '11px', fontWeight: 700, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '4px' }
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 70px 110px 40px',
                          gap: isMobile ? '10px' : '0',
                          padding: isMobile ? '12px' : '10px 12px',
                          borderTop: idx === 0 ? 'none' : `1px solid ${BORDER}`,
                          alignItems: isMobile ? 'end' : 'center',
                        }}
                      >
                        <div style={{ gridColumn: isMobile ? '1 / -1' : undefined, minWidth: 0 }}>
                          <input style={cell} value={item.description} onChange={e => setLine(idx, 'description', e.target.value)} placeholder={lineItemPlaceholder} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <label style={mini}>Qty</label>
                          <input type="number" style={cell} value={item.qty} onChange={e => setLine(idx, 'qty', e.target.value)} min="1" placeholder="Qty" />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <label style={mini}>Unit price ($)</label>
                          <input type="number" style={cell} value={item.unit_price} onChange={e => setLine(idx, 'unit_price', e.target.value)} placeholder="0.00" />
                        </div>
                        <button
                          onClick={() => removeLine(idx)}
                          aria-label="Remove line"
                          style={{ background: 'none', border: isMobile ? `1px solid ${BORDER}` : 'none', borderRadius: isMobile ? '10px' : 0, cursor: 'pointer', color: RED, fontSize: isMobile ? '14px' : '18px', fontFamily: FONT, fontWeight: 700, lineHeight: 1, height: isMobile ? '40px' : '34px', gridColumn: isMobile ? '1 / -1' : undefined }}
                        >
                          {isMobile ? 'Remove this line' : '×'}
                        </button>
                      </div>
                    )
                  })}

                  <div
                    style={{
                      padding: '10px 12px',
                      borderTop: `1px solid ${BORDER}`,
                      background: WHITE,
                    }}
                  >
                    <button
                      onClick={addLine}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: TEAL,
                        fontSize: '13px',
                        fontFamily: FONT,
                        fontWeight: 800,
                      }}
                    >
                      + Add line
                    </button>
                    <PriceListPicker onPick={line => setForm(f => ({ ...f, line_items: withPicked(f.line_items, line) }))} />
                  </div>
                </div>
              </fieldset>

              {editing?.status === 'accepted' && <div style={{ fontSize: 12.5, color: TEXT3 }}>This quote is accepted, so only the notes can be changed.</div>}

              <div
                style={{
                  background: '#F8FAFC',
                  border: `1px solid ${BORDER}`,
                  borderRadius: '12px',
                  padding: '16px 18px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontSize: '13px', color: TEXT3, fontWeight: 500 }}>Subtotal</span>
                  <span style={{ fontSize: '13px', color: TEXT, fontWeight: 800 }}>{money(previewTotals.subtotal)}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontSize: '13px', color: TEXT3, fontWeight: 500 }}>GST ({taxRatePreview}%)</span>
                  <span style={{ fontSize: '13px', color: TEXT, fontWeight: 800 }}>{money(previewTotals.tax_amount)}</span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderTop: `1px solid ${BORDER}`,
                    paddingTop: '10px',
                  }}
                >
                  <span style={{ fontSize: '15px', fontWeight: 800, color: TEXT }}>Total</span>
                  <span style={{ fontSize: '15px', fontWeight: 900, color: TEAL_DARK }}>{money(previewTotals.total)}</span>
                </div>
              </div>

              <div>
                <label style={lbl}>Notes</label>
                <textarea
                  style={{
                    ...inp,
                    minHeight: '84px',
                    height: '84px',
                    padding: '12px',
                    resize: 'vertical',
                  }}
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Any additional notes for the customer..."
                />
              </div>

          </div>
        </Modal>
      )}

      {viewing && (
        <QuoteView
          quote={viewing}
          business={businessInfo}
          isMobile={isMobile}
          statusControl={
            <StatusSelect
              value={viewing.status}
              options={Object.entries(STATUS_STYLES).map(([k, v]) => ({ value: k, label: v.label }))}
              onChange={v => updateStatus(viewing.id, v)}
              tone={QUOTE_TONE[viewing.status] || 'muted'}
              label="Quote status"
            />
          }
          onClose={() => setViewingId(null)}
          onDelete={() => setDeleteTarget(viewing)}
          onEdit={() => openEdit(viewing)}
          onInvoice={viewing.status === 'declined' || !can(access, 'invoices') ? undefined : () => router.push(`/dashboard/invoices?quote_id=${viewing.id}`)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={`Delete ${deleteTarget.quote_number}?`}
          message={<>This will permanently delete the quote for {deleteTarget.customers?.first_name} {deleteTarget.customers?.last_name}. This cannot be undone.</>}
          busy={deleting}
          busyLabel="Deleting..."
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => deleteQuote(deleteTarget.id)}
        />
      )}

      {notice && <Toast message={notice} tone="error" onClose={() => setNotice('')} />}
      {done && <Toast message={done} onClose={() => setDone('')} />}
    </div>
  )
}
