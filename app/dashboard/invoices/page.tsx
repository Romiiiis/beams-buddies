'use client'

import { useLinkParam, useLiveTick } from '@/lib/use-live'
import React, { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { readCache, writeCache } from '@/lib/page-cache'
import { StatStrip } from '@/components/StatStrip'
import { monthlyTrend } from '@/lib/trend'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { ContactDrawer } from '@/components/ContactDrawer'
import { CustomerPicker } from '@/components/CustomerPicker'
import { PriceListPicker, withPicked } from '@/components/PriceListPicker'
import { SendInvoiceModal } from './SendInvoiceModal'
import { AppIcon } from '@/components/AppIcon'
import { DataList, PersonCell, TextCell, StatusSelect } from '@/components/DataList'
import { Status, type StatusTone } from '@/components/Status'
import { useBusinessData } from '@/lib/business-context'
import { getLineItemPlaceholder } from '@/lib/industry-config'
import { jobLabel, type JobOption } from '@/lib/job-label'
import { Select } from '@/components/Select'
import { money, moneyWhole, termsText, typedNumber } from '@/lib/format'
import { isOverdue as invoiceIsOverdue, owing as invoiceOwing } from '@/lib/report-data'
import { BTN, BTN_SM, ConfirmDialog, FIELD, FIELD_LINE, LABEL, Modal, Toast } from '@/components/forms'
import { printElement } from '@/lib/print'
import { senderFrom } from '@/lib/automation-email'
import { isTaxInvoice } from '@/lib/tax-invoice'
import { useIsMobile } from '@/lib/use-is-mobile'
import { useCachedStart } from '@/lib/use-cached-start'

const TEAL = '#2AA198'
const TEAL_DARK = '#1F857C'
const TEAL_LIGHT = '#EBFAF7'
const RED = '#B91C1C'
const BLUE = '#2563EB'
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
  section: {
    fontSize: '10px',
    fontWeight: 800,
    letterSpacing: '0.14em' as const,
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
  valueMd: {
    fontSize: '20px',
    fontWeight: 900,
    color: TEXT,
    letterSpacing: '-0.04em' as const,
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
  paid: { label: 'Paid' },
  overdue: { label: 'Overdue' },
  cancelled: { label: 'Cancelled' },
}

// Statuses are shown as a quiet dot and text: only a problem (overdue) is red, only done (paid) is teal
const STATUS_TONE: Record<string, StatusTone> = { draft: 'muted', sent: 'neutral', paid: 'success', overdue: 'danger', cancelled: 'muted' }

const FILTER_TABS = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'paid', label: 'Paid' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'cancelled', label: 'Cancelled' },
]

type LineItem = { description: string; qty: number; unit_price: number }

type Invoice = {
  id: string
  job_id?: string | null
  invoice_number: string
  payment_reported_at?: string | null
  status: string
  total: number
  subtotal: number
  tax_rate: number
  tax_amount: number
  amount_paid: number
  notes: string
  due_date: string
  paid_at: string
  created_at: string
  line_items: LineItem[]
  customers: {
    id?: string
    first_name: string
    last_name: string
    suburb: string
    phone: string
    email: string
    address?: string
  }
}

function IconRevenue({ size = 18 }: { size?: number }) {
  return <AppIcon name="dollar" size={size} />
}

function IconSpark({ size = 16 }: { size?: number }) {
  return <AppIcon name="sparkle" size={size} />
}

function IconPlus({ size = 13 }: { size?: number }) {
  return <AppIcon name="add" size={size} />
}

function IconSearch({ size = 14 }: { size?: number }) {
  return <AppIcon name="search" size={size} />
}

function IconTrash({ size = 14 }: { size?: number }) {
  return <AppIcon name="trash" size={size} />
}

function IconArrow({ size = 14 }: { size?: number }) {
  return <AppIcon name="arrow-right" size={size} />
}

function IconTrendUp({ size = 11 }: { size?: number }) {
  return <AppIcon name="trend-up" size={size} />
}

function IconTrendDown({ size = 11 }: { size?: number }) {
  return <AppIcon name="trend-down" size={size} />
}

function pctChange(current: number, previous: number) {
  if (previous === 0) {
    if (current === 0) return 0
    return 100
  }
  return Math.round(((current - previous) / previous) * 100)
}

function formatDelta(n: number) {
  return `${n >= 0 ? '+' : ''}${n}%`
}

export default function InvoicesPage() {
  const router = useRouter()
  const { business } = useBusinessData()
  const isMobile = useIsMobile()
  const lineItemPlaceholder = getLineItemPlaceholder(business?.industry)
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [customers, setCustomers] = useState<any[]>([])
  const [jobs, setJobs] = useState<JobOption[]>([])
  const [editing, setEditing] = useState<Invoice | null>(null)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingCustomer, setSavingCustomer] = useState(false)
  const [deletingInvoiceId, setDeletingInvoiceId] = useState<string | null>(null)
  const [deleteInvoiceId, setDeleteInvoiceId] = useState<string | null>(null)
  const [showContact, setShowContact] = useState(false)
  const [showSend, setShowSend] = useState(false)
  const [notice, setNotice] = useState('')
  const [errorNotice, setErrorNotice] = useState('')
  const [businessId, setBusinessId] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [businessSettings, setBusinessSettings] = useState<any>(null)
  const [businessInfo, setBusinessInfo] = useState<any>(null)
  const [search, setSearch] = useState('')

  const [form, setForm] = useState({
    customer_id: '',
    job_id: '',
    due_date: '',
    notes: '',
    tax_rate: '10',
    line_items: [{ description: '', qty: 1, unit_price: 0 }] as LineItem[],
  })

  // Keep the device's copy in step with what is on screen (including edits made here)
  const uid = useRef('')
  useCachedStart<any>('invoices', cached => {
    setInvoices(cached.invoices)
    setCustomers(cached.customers)
    setJobs(cached.jobs || [])
    setBusinessSettings(cached.settings)
    setBusinessInfo(cached.info)
    setLoading(false)
  })

  useEffect(() => {
    if (!loading && uid.current) writeCache('invoices', uid.current, { invoices, customers, jobs, settings: businessSettings, info: businessInfo })
  }, [loading, invoices, customers, jobs, businessSettings, businessInfo])

  const live = useLiveTick(['invoices', 'customers', 'jobs'])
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
      const cached = readCache<{ invoices: Invoice[]; customers: any[]; jobs?: JobOption[]; settings: any; info: any }>('invoices', session.user.id)
      if (cached) {
        setInvoices(cached.invoices)
        setCustomers(cached.customers)
        setJobs(cached.jobs || [])
        setBusinessSettings(cached.settings)
        setBusinessInfo(cached.info)
        setLoading(false)
      }
      const { data: userData } = await getUserRow(session.user.id)
      if (!userData) return
      setBusinessId(userData.business_id)
      const [invoicesRes, customersRes, jobsRes, settingsRes, businessRes] = await Promise.all([
        supabase.from('invoices').select('*, customers(id, first_name, last_name, suburb, phone, email, address)').eq('business_id', userData.business_id).order('created_at', { ascending: false }),
        supabase.from('customers').select('id, first_name, last_name, suburb').eq('business_id', userData.business_id).order('first_name'),
        supabase.from('jobs').select('id, customer_id, equipment_type, brand, model, install_location').eq('business_id', userData.business_id).order('created_at', { ascending: false }),
        supabase.from('business_settings').select('*').eq('business_id', userData.business_id).maybeSingle(),
        supabase.from('businesses').select('*').eq('id', userData.business_id).single(),
      ])
      if (invoicesRes.error || customersRes.error) {
        setLoading(false)
        return
      }
      setInvoices((invoicesRes.data as Invoice[]) || [])
      setCustomers(customersRes.data || [])
      setJobs((jobsRes.data as JobOption[]) || [])
      setBusinessSettings(settingsRes.data)
      setBusinessInfo(businessRes.data)
      setLoading(false)
    }
    load()
  }, [router, live])

  // An open invoice follows changes made to it elsewhere (for example a card payment)
  useEffect(() => {
    setViewingInvoice(current => (current ? invoices.find(i => i.id === current.id) || current : current))
  }, [invoices])

  useLinkParam('open', invoices, id => {
    const found = invoices.find(i => i.id === id)
    if (found) setViewingInvoice(found)
    return !!found
  })

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const customerId = query.get('customer_id')
    if (query.get('new') !== '1' || !customerId) return
    setForm(current => ({ ...current, customer_id: customerId, job_id: query.get('job_id') || '' }))
    setShowForm(true)
    router.replace('/dashboard/invoices', { scroll: false })
  }, [router])

  // "Create invoice" on a quote lands here with the quote's id: carry its customer, lines and notes across
  const fromQuote = useRef<{ id: string; customerId: string } | null>(null)
  useEffect(() => {
    const quoteId = new URLSearchParams(window.location.search).get('quote_id')
    if (!quoteId) return
    let cancelled = false
    ;(async () => {
      const [existing, quote, deposit] = await Promise.all([
        supabase.from('invoices').select('*, customers(id, first_name, last_name, suburb, phone, email, address)').eq('quote_id', quoteId).eq('is_deposit', false).neq('status', 'cancelled').limit(1),
        supabase.from('quotes').select('*').eq('id', quoteId).maybeSingle(),
        supabase.from('invoices').select('invoice_number, subtotal').eq('quote_id', quoteId).eq('is_deposit', true).neq('status', 'cancelled').maybeSingle(),
      ])
      if (cancelled) return
      router.replace('/dashboard/invoices', { scroll: false })
      // A quote that has been invoiced opens that invoice, so the same work is not billed twice
      if (existing.data?.length) { setViewingInvoice(existing.data[0] as Invoice); return }
      const q = quote.data
      if (!q || existing.error || deposit.error) { setErrorNotice('That quote could not be opened. Please try again.'); return }
      // Optional extras are only billed if the customer ticked them
      const ticked: number[] = Array.isArray(q.accepted_optional) ? q.accepted_optional : []
      const lines = (Array.isArray(q.line_items) ? q.line_items : [])
        .filter((l: any, i: number) => !l.optional || ticked.includes(i))
        .map((l: any) => ({ description: String(l.description || ''), qty: Number(l.qty) || 0, unit_price: Number(l.unit_price) || 0 }))
      // The deposit has its own invoice, so it comes off this one
      if (deposit.data && lines.length) lines.push({ description: `Less deposit on invoice ${deposit.data.invoice_number}`, qty: 1, unit_price: -Number(deposit.data.subtotal) })
      fromQuote.current = { id: quoteId, customerId: q.customer_id }
      setForm({ customer_id: q.customer_id, job_id: q.job_id || '', due_date: '', notes: q.notes || '', tax_rate: String(q.tax_rate ?? 10), line_items: lines.length ? lines : [{ description: '', qty: 1, unit_price: 0 }] })
      setShowForm(true)
    })()
    return () => { cancelled = true }
  }, [router])

  const blankForm = { customer_id: '', job_id: '', due_date: '', notes: '', tax_rate: '10', line_items: [{ description: '', qty: 1, unit_price: 0 }] as LineItem[] }
  const prefilledFor = useRef('')

  // Picking a job fills the first line, if it has not been typed on yet
  useEffect(() => {
    if (!showForm || editing || !form.job_id || prefilledFor.current === form.job_id) return
    const job = jobs.find(j => j.id === form.job_id)
    if (!job) return
    prefilledFor.current = form.job_id
    setForm(f => (f.line_items.length === 1 && !f.line_items[0].description && !f.line_items[0].unit_price ? { ...f, line_items: [{ ...f.line_items[0], description: `Service - ${jobLabel(job)}` }] } : f))
  }, [showForm, editing, form.job_id, jobs])

  function closeForm() {
    setShowForm(false)
    setEditing(null)
    prefilledFor.current = ''
    fromQuote.current = null
    setForm(blankForm)
  }

  function openEdit(inv: Invoice) {
    setEditing(inv)
    setForm({
      customer_id: (inv as any).customer_id || inv.customers?.id || '',
      job_id: inv.job_id || '',
      due_date: inv.due_date ? String(inv.due_date).slice(0, 10) : '',
      notes: inv.notes || '',
      tax_rate: String(inv.tax_rate ?? 10),
      line_items: (inv.line_items?.length ? inv.line_items : blankForm.line_items).map(l => ({ description: l.description || '', qty: Number(l.qty) || 0, unit_price: Number(l.unit_price) || 0 })),
    })
    setViewingInvoice(null)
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
    setSaving(true)
    const taxRate = typedNumber(form.tax_rate, 10)
    const { subtotal, tax_amount, total } = calcTotals(form.line_items, taxRate)

    if (editing) {
      // A paid invoice is a record of money received, so only its notes can change
      const locked = editing.status === 'paid'
      const payload: any = locked
        ? { notes: form.notes }
        : {
            job_id: form.job_id || null,
            line_items: form.line_items,
            subtotal,
            tax_rate: taxRate,
            tax_amount,
            total,
            notes: form.notes,
            due_date: form.due_date || null,
            ...(editing.status === 'draft' ? { customer_id: form.customer_id } : {}),
          }
      if (!locked && Number(editing.amount_paid) > total + 0.005) {
        setErrorNotice('The new total is less than the amount already paid on this invoice.')
        setSaving(false)
        return
      }
      const res = await supabase
        .from('invoices')
        .update(payload)
        .eq('id', editing.id)
        .select('*, customers(id, first_name, last_name, suburb, phone, email, address)')
        .single()
      if (res.error || !res.data) {
        setErrorNotice('The invoice could not be saved. Please try again.')
        setSaving(false)
        return
      }
      const updated = res.data as Invoice
      setInvoices(prev => prev.map(i => (i.id === updated.id ? updated : i)))
      setViewingInvoice(updated)
      setNotice(`${updated.invoice_number} saved`)
      closeForm()
      setSaving(false)
      return
    }

    // The number follows the highest one the business already has (so deleting an invoice never causes a
    // repeat). The database also refuses repeats; if it says a number is taken, the next one is tried.
    const highestLoaded = invoices.reduce((max, inv) => Math.max(max, parseInt((inv.invoice_number || '').match(/(\d{1,9})$/)?.[1] || '0', 10) || 0), 0)
    let data: Invoice | null = null
    let failed = false
    for (let attempt = 0; attempt < 5 && !data; attempt++) {
      const { data: next } = await supabase.rpc('next_invoice_number')
      const invoice_number = typeof next === 'string' && next ? next : `INV-${String(highestLoaded + 1 + attempt).padStart(4, '0')}`
      const res = await supabase
        .from('invoices')
        .insert({
          business_id: businessId,
          customer_id: form.customer_id,
          job_id: form.job_id || null,
          quote_id: fromQuote.current?.customerId === form.customer_id ? fromQuote.current.id : null,
          invoice_number,
          status: 'draft',
          line_items: form.line_items,
          subtotal,
          tax_rate: taxRate,
          tax_amount,
          total,
          amount_paid: 0,
          notes: form.notes,
          due_date: form.due_date || null,
        })
        .select('*, customers(id, first_name, last_name, suburb, phone, email, address)')
        .single()
      if (res.data) data = res.data as Invoice
      else if (res.error?.code !== '23505') {
        failed = true
        break
      }
    }

    if (!data || failed) {
      // Keep the form open with everything typed, so nothing is lost
      setErrorNotice('The invoice could not be saved. Please try again.')
      setSaving(false)
      return
    }

    const saved = data
    setInvoices(prev => [saved, ...prev])
    closeForm()
    setSaving(false)
  }

  async function updateStatus(id: string, status: string) {
    const update: any = { status }
    const before = invoices.find(inv => inv.id === id)
    // The amount paid has to agree with the status, or balances and the customer's invoice page disagree
    if (status === 'paid') {
      update.paid_at = new Date().toISOString()
      if (before) update.amount_paid = before.total
    } else if (before?.status === 'paid') {
      const { data: payments, error: paymentsError } = await supabase.from('invoice_payments').select('amount').eq('invoice_id', id)
      if (paymentsError) {
        setErrorNotice('The status could not be changed. Please try again.')
        return
      }
      update.paid_at = null
      update.amount_paid = (payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0)
    }
    const { error } = await supabase.from('invoices').update(update).eq('id', id)
    if (error) {
      setErrorNotice('The status could not be changed. Please try again.')
      return
    }
    setInvoices(prev => prev.map(inv => inv.id === id ? { ...inv, ...update } : inv))
    if (viewingInvoice?.id === id) setViewingInvoice(prev => prev ? { ...prev, ...update } : prev)
  }

  // Asks first (see the Delete dialog below), then removes the invoice
  async function reallyDeleteInvoice(id: string) {
    setDeletingInvoiceId(id)
    const { error } = await supabase.from('invoices').delete().eq('id', id)
    if (!error) {
      setInvoices(prev => prev.filter(inv => inv.id !== id))
      if (viewingInvoice?.id === id) setViewingInvoice(null)
    } else {
      setErrorNotice('The invoice could not be deleted. Please try again.')
    }
    setDeletingInvoiceId(null)
    setDeleteInvoiceId(null)
  }

  function handleDeleteInvoice(id: string) {
    setDeleteInvoiceId(id)
  }

  const searched = invoices.filter(inv => {
    const term = search.trim().toLowerCase()
    if (!term) return true
    const customer = `${inv.customers?.first_name || ''} ${inv.customers?.last_name || ''}`.toLowerCase()
    const number = (inv.invoice_number || '').toLowerCase()
    const suburb = (inv.customers?.suburb || '').toLowerCase()
    const notes = (inv.notes || '').toLowerCase()
    return customer.includes(term) || number.includes(term) || suburb.includes(term) || notes.includes(term)
  })

  const matchesTab = (inv: any, tab: string) => (tab === 'all' ? true : tab === 'overdue' ? isLate(inv) : tab === 'sent' ? inv.status === 'sent' && !isLate(inv) : inv.status === tab)
  const filtered = searched.filter(inv => matchesTab(inv, filterStatus))

  const totalRevenue = invoices.filter(i => i.status === 'paid').reduce((s, i) => s + i.total, 0)
  const totalOutstanding = invoices.filter(i => i.status === 'sent' || i.status === 'overdue').reduce((s, i) => s + (i.total - i.amount_paid), 0)
  // Overdue means unpaid and past its due date, the same rule the rows and Reports use (nothing flips the saved status)
  const isLate = (i: any) => invoiceIsOverdue(i, new Date()) && invoiceOwing(i) > 0
  const totalOverdue = invoices.filter(isLate).length
  const todayStr = new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  const now = new Date()
  const startCurrent30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)
  const startPrev30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60)

  function inRange(dateStr?: string | null, start?: Date, end?: Date) {
    if (!dateStr) return false
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return false
    return d >= start! && d < end!
  }

  const currentTotalInvoices = invoices.filter(i => inRange(i.created_at, startCurrent30, now)).length
  const prevTotalInvoices = invoices.filter(i => inRange(i.created_at, startPrev30, startCurrent30)).length
  const currentRevenue = invoices.filter(i => i.status === 'paid' && inRange(i.created_at, startCurrent30, now)).reduce((s, i) => s + i.total, 0)
  const prevRevenue = invoices.filter(i => i.status === 'paid' && inRange(i.created_at, startPrev30, startCurrent30)).reduce((s, i) => s + i.total, 0)
  const currentOutstanding = invoices.filter(i => (i.status === 'sent' || i.status === 'overdue') && inRange(i.created_at, startCurrent30, now)).reduce((s, i) => s + (i.total - i.amount_paid), 0)
  const prevOutstanding = invoices.filter(i => (i.status === 'sent' || i.status === 'overdue') && inRange(i.created_at, startPrev30, startCurrent30)).reduce((s, i) => s + (i.total - i.amount_paid), 0)
  const currentOverdue = invoices.filter(i => isLate(i) && inRange(i.created_at, startCurrent30, now)).length
  const prevOverdue = invoices.filter(i => isLate(i) && inRange(i.created_at, startPrev30, startCurrent30)).length

  const invoicesDelta = pctChange(currentTotalInvoices, prevTotalInvoices)
  const revenueDelta = pctChange(currentRevenue, prevRevenue)
  const outstandingDelta = pctChange(currentOutstanding, prevOutstanding)
  const overdueDelta = pctChange(currentOverdue, prevOverdue)

  const statChips = [
    {
      label: 'Invoices',
      trend: monthlyTrend(invoices, i => i.created_at),
      value: invoices.length.toLocaleString('en-AU'),
      sub: `${invoicesDelta >= 0 ? '+' : ''}${invoicesDelta}% last 30 days`,
      onClick: () => setFilterStatus('all'),
    },
    {
      label: 'Revenue',
      trend: monthlyTrend(invoices.filter(i => i.status === 'paid'), i => i.created_at, i => i.total),
      value: moneyWhole(totalRevenue),
      sub: `${revenueDelta >= 0 ? '+' : ''}${revenueDelta}% last 30 days`,
      onClick: () => setFilterStatus('paid'),
    },
    {
      label: 'Outstanding',
      value: moneyWhole(totalOutstanding),
      sub: `${outstandingDelta >= 0 ? '+' : ''}${outstandingDelta}% last 30 days`,
      onClick: () => setFilterStatus('sent'),
    },
    {
      label: 'Overdue',
      value: totalOverdue.toLocaleString('en-AU'),
      sub: `${overdueDelta >= 0 ? '+' : ''}${overdueDelta}% last 30 days`,
      onClick: () => setFilterStatus('overdue'),
    },
  ]

  const card: React.CSSProperties = {
    background: WHITE,
    border: `1px solid ${BORDER}`,
    borderRadius: '14px',
    overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
  }

  const btnOutline: React.CSSProperties = {
    height: '34px',
    padding: '0 14px',
    border: `1px solid ${BORDER}`,
    borderRadius: '9px',
    fontSize: '12px',
    fontWeight: 700,
    color: TEXT2,
    background: WHITE,
    cursor: 'pointer',
    fontFamily: FONT,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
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
  }

  const inp: React.CSSProperties = FIELD

  const lbl: React.CSSProperties = LABEL

  const countByStatus = (status: string) => invoices.filter(i => matchesTab(i, status)).length

  return (
    <div style={{ display: 'flex', background: BG, minHeight: '100vh', fontFamily: FONT }}>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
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
            Invoices
          </h1>
          <HeaderToolbar isMobile={isMobile} search={{ value: search, onChange: setSearch, placeholder: 'Search...' }} items={[
            { label: 'View reports', icon: <IconRevenue size={15} />, onClick: () => router.push('/dashboard/reports') },
            { label: 'New invoice', icon: <AppIcon name="add" size={15} />, tone: 'primary', onClick: () => setShowForm(true) },
          ]} />
        </div>

        <div className="page-content"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '12px 14px' : '16px 24px',
            paddingBottom: isMobile ? 'calc(80px + env(safe-area-inset-bottom))' : '48px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <StatStrip items={statChips} isMobile={isMobile} />

          <DataList<Invoice>
            title="Invoice list"
            isMobile={isMobile}
            rows={filtered}
            rowKey={inv => inv.id}
            loading={loading}
            loadingText="Loading..."
            emptyText={search ? `No results for "${search}"` : 'No invoices found. Create your first invoice to get started.'}
            onRowClick={inv => setViewingInvoice(inv)}
            rowActions={() => [
              { label: 'Edit invoice', onClick: inv => openEdit(inv) },
              { label: 'Delete invoice', danger: true, onClick: inv => handleDeleteInvoice(inv.id) },
            ]}
            tabs={FILTER_TABS.map(t => ({ ...t, count: countByStatus(t.value) }))}
            activeTab={filterStatus}
            onTabChange={setFilterStatus}
            columns={[
              {
                key: 'customer',
                label: 'Customer',
                width: 'minmax(0,1.5fr)',
                render: inv => (
                  <PersonCell
                    name={`${inv.customers?.first_name || ''} ${inv.customers?.last_name || ''}`.trim() || 'Unknown customer'}
                    sub={[inv.customers?.suburb || 'No suburb', `${inv.line_items?.length || 0} item${inv.line_items?.length === 1 ? '' : 's'}`].join(' · ')}
                  />
                ),
              },
              {
                key: 'number',
                label: 'Invoice',
                width: '110px',
                hideOnMobile: false,
                render: inv => <TextCell strong>{inv.invoice_number}</TextCell>,
              },
              {
                key: 'created',
                label: 'Created',
                width: '110px',
                hideOnMobile: true,
                render: inv => <TextCell>{new Date(inv.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}</TextCell>,
              },
              {
                key: 'due',
                label: 'Due',
                width: '110px',
                mobileLabel: 'Due',
                render: inv => {
                  const late = inv.status === 'sent' && isLate(inv)
                  return (
                    <div style={{ fontSize: 13, fontWeight: 600, color: late ? RED : TEXT3, whiteSpace: 'nowrap' }}>
                      {inv.due_date ? new Date(inv.due_date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}
                    </div>
                  )
                },
              },
              {
                key: 'status',
                label: 'Status',
                width: '124px',
                render: inv => {
                  const late = inv.status === 'sent' && isLate(inv)
                  return (
                    <StatusSelect
                      value={late ? 'overdue' : inv.status}
                      options={Object.entries(STATUS_STYLES).map(([k, v]) => ({ value: k, label: v.label }))}
                      onChange={v => updateStatus(inv.id, v)}
                      tone={late ? 'danger' : STATUS_TONE[inv.status] || 'muted'}
                      label="Invoice status"
                    />
                  )
                },
              },
              {
                key: 'amount',
                label: 'Amount',
                width: '100px',
                align: 'right',
                render: inv => <TextCell strong>{money(Number(inv.total || 0))}</TextCell>,
              },
            ]}
          />
        </div>
      </div>

      {showForm && (
        <Modal
          title={editing ? `Edit ${editing.invoice_number}` : 'New invoice'}
          size="lg"
          busy={saving || savingCustomer}
          onClose={closeForm}
          footer={
            <>
              <button type="button" onClick={closeForm} style={BTN.secondary}>Cancel</button>
              <button type="button" onClick={handleSave} disabled={saving || savingCustomer || !form.customer_id} style={{ ...BTN.primary, ...(saving || savingCustomer || !form.customer_id ? BTN.disabled : {}) }}>
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Create invoice'}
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
                  onChange={id => setForm(f => ({ ...f, customer_id: id, job_id: jobs.some(j => j.id === f.job_id && j.customer_id === id) ? f.job_id : '' }))}
                  businessId={businessId}
                  onCreated={c => setCustomers(prev => [...prev, c].sort((a, b) => String(a.first_name).localeCompare(String(b.first_name))))}
                  isMobile={isMobile}
                  onBusy={setSavingCustomer}
                />
              )}

              {(() => {
                const options = jobs.filter(j => j.customer_id === form.customer_id)
                if (!form.customer_id || options.length === 0 || editing?.status === 'paid') return null
                return (
                  <div>
                    <label style={lbl}>For job</label>
                    <Select style={inp} value={form.job_id} onChange={e => setForm(f => ({ ...f, job_id: e.target.value }))}>
                      <option value="">Not linked to a job</option>
                      {options.map(j => (
                        <option key={j.id} value={j.id}>{jobLabel(j)}</option>
                      ))}
                    </Select>
                  </div>
                )
              })()}

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={lbl}>Due date</label>
                  <input type="date" className="jb-date" style={inp} disabled={editing?.status === 'paid'} value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
                </div>
                <div>
                  <label style={lbl}>GST rate (%)</label>
                  <input type="number" style={inp} disabled={editing?.status === 'paid'} value={form.tax_rate} onChange={e => setForm(f => ({ ...f, tax_rate: e.target.value }))} placeholder="10" />
                </div>
              </div>

              <fieldset disabled={editing?.status === 'paid'} style={{ border: 'none', padding: 0, margin: 0, minWidth: 0, opacity: editing?.status === 'paid' ? 0.55 : 1 }}>
                <label style={lbl}>Line items</label>
                <div style={{ border: `1px solid ${BORDER}`, borderRadius: '12px', overflow: 'hidden' }}>
                  <div style={{ display: isMobile ? 'none' : 'grid', gridTemplateColumns: '1fr 60px 90px 32px', background: '#F8FAFC', padding: '10px 12px', borderBottom: `1px solid ${BORDER}` }}>
                    {['Description', 'Qty', 'Unit $', ''].map(h => (
                      <div key={h} style={{ fontSize: '11px', fontWeight: 700, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.4px', display: isMobile && h !== 'Description' ? 'none' : 'block' }}>{h}</div>
                    ))}
                  </div>
                  {form.line_items.map((item, idx) => {
                    const cell: React.CSSProperties = { ...inp, height: isMobile ? '42px' : '34px', border: isMobile ? `1px solid ${FIELD_LINE}` : 'none', background: isMobile ? WHITE : 'transparent', padding: isMobile ? '0 14px' : '0 8px' }
                    const mini: React.CSSProperties = { display: isMobile ? 'block' : 'none', fontSize: '11px', fontWeight: 700, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '4px' }
                    return (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 60px 90px 32px', gap: isMobile ? '10px' : '0', padding: isMobile ? '12px' : '8px 12px', borderTop: idx === 0 ? 'none' : `1px solid ${BORDER}`, alignItems: isMobile ? 'end' : 'center' }}>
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
                        <button onClick={() => removeLine(idx)} aria-label="Remove line" style={{ background: 'none', border: isMobile ? `1px solid ${BORDER}` : 'none', borderRadius: isMobile ? '10px' : 0, cursor: 'pointer', color: RED, fontSize: isMobile ? '14px' : '18px', fontFamily: FONT, fontWeight: 700, lineHeight: 1, height: isMobile ? '40px' : '34px', gridColumn: isMobile ? '1 / -1' : undefined }}>
                          {isMobile ? 'Remove this line' : '×'}
                        </button>
                      </div>
                    )
                  })}
                  <div style={{ padding: '10px 12px', borderTop: `1px solid ${BORDER}`, background: WHITE }}>
                    <button onClick={addLine} style={{ background: 'none', border: 'none', cursor: 'pointer', color: TEAL, fontSize: '13px', fontFamily: FONT, fontWeight: 700 }}>
                      + Add line
                    </button>
                    <PriceListPicker onPick={line => setForm(f => ({ ...f, line_items: withPicked(f.line_items, line) }))} />
                  </div>
                </div>
              </fieldset>

              {editing?.status === 'paid' && <div style={{ fontSize: 12.5, color: TEXT3 }}>This invoice is paid, so only the notes can be changed.</div>}

              {(() => {
                const taxRate = typedNumber(form.tax_rate, 10)
                const { subtotal, tax_amount, total } = calcTotals(form.line_items, taxRate)
                return (
                  <div style={{ background: '#F8FAFC', border: `1px solid ${BORDER}`, borderRadius: '12px', padding: '16px 18px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ fontSize: '13px', color: TEXT3, fontWeight: 500 }}>Subtotal</span>
                      <span style={{ fontSize: '13px', color: TEXT, fontWeight: 700 }}>{money(subtotal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <span style={{ fontSize: '13px', color: TEXT3, fontWeight: 500 }}>GST ({taxRate}%)</span>
                      <span style={{ fontSize: '13px', color: TEXT, fontWeight: 700 }}>{money(tax_amount)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${BORDER}`, paddingTop: '10px' }}>
                      <span style={{ fontSize: '15px', fontWeight: 700, color: TEXT }}>Total</span>
                      <span style={{ fontSize: '15px', fontWeight: 800, color: TEAL_DARK }}>{money(total)}</span>
                    </div>
                  </div>
                )
              })()}

              <div>
                <label style={lbl}>Notes</label>
                <textarea style={{ ...inp, height: '76px', padding: '10px 12px', resize: 'none' as const }} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Payment terms, bank details, etc." />
              </div>

          </div>
        </Modal>
      )}

      {viewingInvoice && (
        <Modal
          size="xl"
          flush
          onClose={() => setViewingInvoice(null)}
          title={
            <>
              <span style={{ fontSize: 15, fontWeight: 700, color: TEXT, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{viewingInvoice.invoice_number}</span>
              <StatusSelect
                value={viewingInvoice.status}
                onChange={v => updateStatus(viewingInvoice.id, v)}
                options={Object.entries(STATUS_STYLES).map(([k, v]) => ({ value: k, label: v.label }))}
                tone={STATUS_TONE[viewingInvoice.status] || 'muted'}
                label="Invoice status"
              />
              {viewingInvoice.payment_reported_at && viewingInvoice.status !== 'paid' && <Status label="Customer says they have paid" tone="warn" size={12} />}
            </>
          }
          headerExtra={
            <>
              {viewingInvoice.customers && (
                <button type="button" onClick={() => setShowSend(true)} style={{ ...BTN.primary, ...BTN_SM }}>Send</button>
              )}
              {viewingInvoice.customers && (
                <button type="button" onClick={() => setShowContact(true)} style={{ ...BTN.secondary, ...BTN_SM }}>Contact</button>
              )}
              <button type="button" onClick={() => openEdit(viewingInvoice)} style={{ ...BTN.secondary, ...BTN_SM }}>Edit</button>
              <button
                type="button"
                onClick={() => handleDeleteInvoice(viewingInvoice.id)}
                disabled={deletingInvoiceId === viewingInvoice.id}
                style={{ ...BTN.danger, ...BTN_SM, ...(deletingInvoiceId === viewingInvoice.id ? BTN.disabled : {}) }}
              >
                <IconTrash size={14} /> Delete
              </button>
              {!isMobile && (
                <button type="button" onClick={() => printElement('invoice-print', viewingInvoice.invoice_number)} style={{ ...BTN.secondary, ...BTN_SM }}>Print</button>
              )}
            </>
          }
        >
          <div style={{ padding: isMobile ? '20px 16px' : '32px 36px' }} id="invoice-print">
              {(() => {
                const inv = viewingInvoice
                const total = Number(inv.total) || 0
                const paidAmt = Number(inv.amount_paid) || 0
                const owing = Math.max(0, total - paidAmt)
                const settled = inv.status === 'paid' || (total > 0 && owing <= 0)
                // GST charged and an ABN saved: headed "Tax invoice", with the ABN and each item's quantity and price
                const taxInvoice = isTaxInvoice(inv, businessInfo?.abn)
                const fmt = (d: string) => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })
                const initial = (businessInfo?.name || '?').trim().charAt(0).toUpperCase()
                const custName = [inv.customers?.first_name, inv.customers?.last_name].filter(Boolean).join(' ')
                const custAddress = [inv.customers?.address, inv.customers?.suburb].filter(Boolean).join(', ')
                const what = inv.line_items?.[0]?.description ? `${inv.line_items[0].description}${inv.line_items.length > 1 ? ` and ${inv.line_items.length - 1} more` : ''}` : ''
                const facts: [string, string][] = [['Invoice', inv.invoice_number], ['Issued', fmt(inv.created_at)]]
                if (inv.due_date) facts.push(['Due', fmt(inv.due_date)])
                if (what) facts.push(['For', what])
                const linkedJob = inv.job_id ? jobs.find(j => j.id === inv.job_id) : undefined
                const row = (k: string, v: string, strong = false, color = TEXT) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, padding: strong ? '10px 0 0' : '8px 0 0', marginTop: strong ? 10 : 0, borderTop: strong ? `1px solid ${BORDER}` : 'none', fontSize: strong ? 15 : 14, fontWeight: strong ? 800 : 600, color }}>
                    <span style={{ color: strong ? color : TEXT3, fontWeight: strong ? 800 : 400 }}>{k}</span><span style={{ whiteSpace: 'nowrap' }}>{v}</span>
                  </div>
                )
                return (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: isMobile ? 20 : 26 }}>
                      {businessInfo?.logo_url ? (
                        <img src={businessInfo.logo_url} alt="Logo" style={{ height: 44, width: 'auto', maxWidth: 120, objectFit: 'contain', flexShrink: 0 }} />
                      ) : (
                        <span style={{ width: 44, height: 44, borderRadius: 12, background: TEAL, color: WHITE, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 800, flexShrink: 0, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>{initial}</span>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 17, fontWeight: 700, color: TEXT }}>{businessInfo?.name || 'Your Business'}</div>
                        {taxInvoice && <div style={{ fontSize: 12.5, color: TEXT3, marginTop: 2 }}>ABN {businessInfo?.abn}</div>}
                        {(businessInfo?.phone || businessInfo?.email) && <div style={{ fontSize: 12.5, color: TEXT3, marginTop: 2 }}>{[businessInfo?.phone, businessInfo?.email].filter(Boolean).join(' · ')}</div>}
                      </div>
                    </div>

                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: TEAL_DARK, marginBottom: 6 }}>{taxInvoice ? 'Tax invoice' : 'Invoice'}</div>
                    <div style={{ fontSize: isMobile ? 24 : 28, fontWeight: 800, color: TEXT, letterSpacing: '-0.02em', marginBottom: 16, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{inv.invoice_number}</div>

                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr)' : 'minmax(0,0.9fr) minmax(0,1.1fr)', gap: 12, marginBottom: 22 }}>
                      <div style={{ background: '#13212B', color: WHITE, borderRadius: 14, padding: 20, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' } as React.CSSProperties}>
                        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#9FB4BF', marginBottom: 8 }}>{settled ? 'Paid in full' : 'Amount due'}</div>
                        <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2 }}>{money(settled ? total : owing)}</div>
                        {!settled && inv.due_date && <div style={{ fontSize: 14, color: '#C9D6DD', marginTop: 6 }}>Due {fmt(inv.due_date)}</div>}
                        {settled && inv.paid_at && <div style={{ fontSize: 14, color: '#C9D6DD', marginTop: 6 }}>Paid {fmt(inv.paid_at)}</div>}
                      </div>
                      <div style={{ background: '#F8FAFC', borderRadius: 14, padding: '14px 18px' }}>
                        {facts.map(([k, v]) => (
                          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, padding: '5px 0', fontSize: 14 }}>
                            <span style={{ color: TEXT3 }}>{k}</span><span style={{ color: TEXT, fontWeight: 700, textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span>
                          </div>
                        ))}
                        {linkedJob && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, padding: '5px 0', fontSize: 14 }}>
                            <span style={{ color: TEXT3 }}>Job</span>
                            <button type="button" onClick={() => router.push(`/dashboard/jobs?open=${linkedJob.id}`)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: FONT, fontSize: 14, fontWeight: 700, color: TEAL_DARK, textAlign: 'right', overflowWrap: 'anywhere' }}>
                              {jobLabel(linkedJob)}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ marginBottom: 22 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>Bill to</div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: TEXT }}>{custName}</div>
                      {custAddress && <div style={{ fontSize: 13, color: TEXT2, marginTop: 2 }}>{custAddress}</div>}
                      {(inv.customers?.phone || inv.customers?.email) && <div style={{ fontSize: 13, color: TEXT3, marginTop: 2 }}>{[inv.customers?.phone, inv.customers?.email].filter(Boolean).join(' · ')}</div>}
                    </div>

                    <div style={{ borderTop: `1px solid ${BORDER}`, marginBottom: 22 }}>
                      {inv.line_items?.map((item, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 14, padding: '11px 0' }}>
                          <span style={{ fontSize: 14, color: TEXT2, overflowWrap: 'anywhere' }}>
                            {item.description}
                            {taxInvoice
                              ? <span style={{ display: 'block', fontSize: 12.5, color: TEXT3, marginTop: 2 }}>{item.qty} × {money(item.unit_price)}</span>
                              : Number(item.qty) !== 1 && <span style={{ color: TEXT3 }}> × {item.qty}</span>}
                          </span>
                          <span style={{ fontSize: 14, color: TEXT, fontWeight: 700, whiteSpace: 'nowrap' }}>{money(item.qty * item.unit_price)}</span>
                        </div>
                      ))}
                      <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 8 }}>
                        {row('Subtotal', money(inv.subtotal), false, TEXT)}
                        {row(`GST (${inv.tax_rate}%)`, money(inv.tax_amount), false, TEXT)}
                        {row(Number(inv.tax_amount) > 0 ? 'Total including GST' : 'Total', money(total), true, TEXT)}
                        {paidAmt > 0 && row('Paid', money(paidAmt), false, TEAL_DARK)}
                        {paidAmt > 0 && !settled && row('Amount due', money(owing), true, TEXT)}
                      </div>
                    </div>
                  </>
                )
              })()}

              {(businessSettings?.bank_name || businessSettings?.bsb || businessSettings?.account_number) && (
                <div style={{ background: '#F8FAFC', border: `1px solid ${BORDER}`, borderRadius: '12px', padding: '18px 20px', marginBottom: '20px', breakInside: 'avoid' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '12px' }}>Payment details</div>
                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '8px' }}>
                    {businessSettings.bank_name && <div style={{ display: 'flex', gap: '8px' }}><span style={{ fontSize: '12px', color: TEXT3, fontWeight: 500, width: '100px', flexShrink: 0 }}>Bank</span><span style={{ fontSize: '13px', color: TEXT, fontWeight: 700 }}>{businessSettings.bank_name}</span></div>}
                    {businessSettings.account_name && <div style={{ display: 'flex', gap: '8px' }}><span style={{ fontSize: '12px', color: TEXT3, fontWeight: 500, width: '100px', flexShrink: 0 }}>Account name</span><span style={{ fontSize: '13px', color: TEXT, fontWeight: 700 }}>{businessSettings.account_name}</span></div>}
                    {businessSettings.bsb && <div style={{ display: 'flex', gap: '8px' }}><span style={{ fontSize: '12px', color: TEXT3, fontWeight: 500, width: '100px', flexShrink: 0 }}>BSB</span><span style={{ fontSize: '13px', color: TEXT, fontWeight: 700, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{businessSettings.bsb}</span></div>}
                    {businessSettings.account_number && <div style={{ display: 'flex', gap: '8px' }}><span style={{ fontSize: '12px', color: TEXT3, fontWeight: 500, width: '100px', flexShrink: 0 }}>Account no.</span><span style={{ fontSize: '13px', color: TEXT, fontWeight: 700, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{businessSettings.account_number}</span></div>}
                    {termsText(businessSettings.payment_terms) && <div style={{ display: 'flex', gap: '8px' }}><span style={{ fontSize: '12px', color: TEXT3, fontWeight: 500, width: '100px', flexShrink: 0 }}>Terms</span><span style={{ fontSize: '13px', color: TEXT, fontWeight: 700 }}>{termsText(businessSettings.payment_terms)}</span></div>}
                  </div>
                </div>
              )}

              {(viewingInvoice.notes || businessSettings?.invoice_notes) && (
                <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: '18px', breakInside: 'avoid' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '8px' }}>Notes</div>
                  {viewingInvoice.notes && <div style={{ fontSize: '13px', color: TEXT2, lineHeight: 1.6, marginBottom: '6px' }}>{viewingInvoice.notes}</div>}
                  {businessSettings?.invoice_notes && <div style={{ fontSize: '13px', color: TEXT3, lineHeight: 1.6 }}>{businessSettings.invoice_notes}</div>}
                </div>
              )}
            </div>
        </Modal>
      )}

      {deleteInvoiceId && (
        <ConfirmDialog
          title={`Delete ${invoices.find(i => i.id === deleteInvoiceId)?.invoice_number || 'this invoice'}?`}
          message="This will permanently delete the invoice. This cannot be undone."
          busy={deletingInvoiceId === deleteInvoiceId}
          busyLabel="Deleting..."
          onCancel={() => setDeleteInvoiceId(null)}
          onConfirm={() => reallyDeleteInvoice(deleteInvoiceId)}
        />
      )}

      {viewingInvoice && showSend && (
        <SendInvoiceModal
          invoice={viewingInvoice}
          sender={senderFrom(businessInfo)}
          payment={businessSettings}
          isMobile={isMobile}
          onClose={() => setShowSend(false)}
          onSent={(id, status, to) => {
            setShowSend(false)
            setInvoices(prev => prev.map(i => i.id === id ? { ...i, status } : i))
            setViewingInvoice(prev => prev && prev.id === id ? { ...prev, status } : prev)
            setNotice(`Invoice sent to ${to}`)
          }}
        />
      )}

      {notice && <Toast message={notice} onClose={() => setNotice('')} />}
      {errorNotice && <Toast message={errorNotice} tone="error" onClose={() => setErrorNotice('')} />}

      {viewingInvoice && (
        <ContactDrawer
          customer={{ ...(viewingInvoice.customers || {}), id: viewingInvoice.customers?.id || (viewingInvoice as any).customer_id }}
          isOpen={showContact}
          onClose={() => setShowContact(false)}
          isMobile={isMobile}
        />
      )}
    </div>
  )
}
