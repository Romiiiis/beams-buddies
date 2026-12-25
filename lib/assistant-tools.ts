// The things the voice assistant can do. Every tool runs as the signed-in person (their own Supabase session), so the
// normal business-scoped rules apply: it can only see and change their own business's records.
//
// What it can NOT do, on purpose: delete anything, send an email or text, or take a payment. Those stay in the app.
// Every change it makes returns an "action" holding what is needed to undo it: a created row is removed again, an
// edited row gets its old values back.

import type { SupabaseClient } from '@supabase/supabase-js'
import { randomQuoteNumber } from '@/lib/quote-number'

export type AssistantAction = {
  id: string
  summary: string
  table: string
  row_id: string
  kind: 'create' | 'update'
  /** The old values of the columns that were changed (updates only) */
  before?: Record<string, unknown>
  /** Where to look at the record in the app */
  href?: string
  undone?: boolean
}

export type ToolCtx = {
  db: SupabaseClient
  businessId: string
  userId: string
  /** The person's timezone, for example Australia/Sydney */
  tz: string
  /** The business's industry id, used as the default kind of equipment for a new job */
  industry?: string | null
}

export type ToolOutcome = { result: unknown; action?: AssistantAction }

type Input = Record<string, any>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/
const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/

const text = (v: unknown, max = 500) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const longText = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
  return Number.isFinite(n) ? n : null
}
const round2 = (n: number) => Math.round(n * 100) / 100

// ── Time: the model speaks in the person's local time; the database stores UTC ─────────────────────────────────────

export function safeTimezone(tz: unknown): string {
  try {
    if (typeof tz === 'string' && tz) {
      new Intl.DateTimeFormat('en-AU', { timeZone: tz })
      return tz
    }
  } catch {
    // fall through
  }
  return 'Australia/Sydney'
}

function tzOffsetMs(ts: number, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(new Date(ts))
      .map(p => [p.type, p.value]),
  )
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - Math.floor(ts / 1000) * 1000
}

/** A local date and time ("2026-12-22T09:30") in a timezone, as the moment it really is. */
export function localToDate(local: string, tz: string): Date | null {
  const m = LOCAL_TIME.exec(local)
  if (!m) return null
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  let t = guess - tzOffsetMs(guess, tz)
  const again = tzOffsetMs(t, tz)
  if (guess - again !== t) t = guess - again
  const d = new Date(t)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Today's date in the timezone as YYYY-MM-DD. */
export function todayIn(tz: string, now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

export function whenText(iso: string, tz: string) {
  return new Date(iso).toLocaleString('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
}

function dayStart(date: string, tz: string) {
  return localToDate(`${date}T00:00`, tz)
}

// ── Small helpers ──────────────────────────────────────────────────────────────────────────────────────────────────

const money = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

type Line = { description: string; qty: number; unit_price: number }

function readLines(raw: unknown): Line[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return 'Give at least one line item (description, quantity and unit price).'
  if (raw.length > 30) return 'Too many line items.'
  const lines: Line[] = []
  for (const r of raw) {
    const description = text(r?.description, 200)
    const qty = num(r?.qty ?? 1)
    const unit = num(r?.unit_price)
    if (!description) return 'Every line item needs a description.'
    if (qty === null || qty <= 0) return `The quantity for "${description}" is not valid.`
    if (unit === null || unit < 0) return `The price for "${description}" is not valid.`
    lines.push({ description, qty, unit_price: round2(unit) })
  }
  return lines
}

function totals(lines: Line[], taxRate: number) {
  const subtotal = round2(lines.reduce((s, l) => s + l.qty * l.unit_price, 0))
  const tax_amount = round2(subtotal * (taxRate / 100))
  return { subtotal, tax_amount, total: round2(subtotal + tax_amount) }
}

const err = (message: string): ToolOutcome => ({ result: { error: message } })

function newAction(a: Omit<AssistantAction, 'id'>): AssistantAction {
  return { id: crypto.randomUUID(), ...a }
}

const fullName = (c: { first_name?: string | null; last_name?: string | null } | null | undefined) => [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || 'the customer'

async function customerName(ctx: ToolCtx, id: string) {
  const { data } = await ctx.db.from('customers').select('first_name, last_name').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  return data ? fullName(data) : null
}

/** The old values of some columns, kept so a change can be undone. */
async function snapshot(ctx: ToolCtx, table: string, id: string, cols: string[]) {
  const { data } = await ctx.db.from(table).select(cols.join(', ')).eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  return (data as unknown as Record<string, unknown>) || null
}

/** Applies an update to one of the business's rows and returns the undo action. */
async function updateRow(ctx: ToolCtx, table: string, id: string, patch: Record<string, unknown>, summary: string, href: string): Promise<ToolOutcome> {
  const cols = Object.keys(patch)
  const before = await snapshot(ctx, table, id, cols)
  if (!before) return err('That record was not found.')
  const { error } = await ctx.db.from(table).update(patch).eq('id', id).eq('business_id', ctx.businessId)
  if (error) return err(`It could not be saved: ${error.message}`)
  return { result: { ok: true, updated: cols }, action: newAction({ summary, table, row_id: id, kind: 'update', before, href }) }
}

const idOf = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v : null)

// ── Tool definitions the model sees ────────────────────────────────────────────────────────────────────────────────

const lineItemsSchema = {
  type: 'array',
  description: 'Line items. unit_price is each item\'s price WITHOUT GST; GST is added on top at tax_rate.',
  items: {
    type: 'object',
    properties: { description: { type: 'string' }, qty: { type: 'number' }, unit_price: { type: 'number' } },
    required: ['description', 'qty', 'unit_price'],
  },
}

const str = (description: string) => ({ type: 'string', description })

export const ASSISTANT_TOOLS = [
  {
    name: 'find_customers',
    description: 'Search the business\'s customers by name, phone, email or suburb. Always do this before changing or adding to an existing customer, and use the id it returns.',
    input_schema: { type: 'object', properties: { query: str('Part of a name, phone number, email or suburb') }, required: ['query'] },
  },
  {
    name: 'get_customer',
    description: 'Everything on file for one customer: details, jobs (equipment), quotes, invoices and upcoming visits.',
    input_schema: { type: 'object', properties: { customer_id: str('Customer id') }, required: ['customer_id'] },
  },
  {
    name: 'list_invoices',
    description: 'List invoices. filter: unpaid (sent or overdue, still owing), overdue, draft, paid or all.',
    input_schema: { type: 'object', properties: { filter: { type: 'string', enum: ['unpaid', 'overdue', 'draft', 'paid', 'all'] } } },
  },
  {
    name: 'list_visits',
    description: 'List calendar visits between two local dates, inclusive.',
    input_schema: { type: 'object', properties: { from_date: str('YYYY-MM-DD'), to_date: str('YYYY-MM-DD') }, required: ['from_date', 'to_date'] },
  },
  {
    name: 'list_leads',
    description: 'List leads, newest first. status: pending, maybe, booked, converted, incomplete or wrong_number (optional).',
    input_schema: { type: 'object', properties: { status: { type: 'string' } } },
  },
  {
    name: 'create_customer',
    description: 'Add a new customer. Check find_customers first so a customer is not added twice.',
    input_schema: {
      type: 'object',
      properties: { first_name: str('First name'), last_name: str('Last name'), phone: str('Phone'), email: str('Email'), address: str('Street address'), suburb: str('Suburb'), postcode: str('Postcode'), notes: str('Notes') },
      required: ['first_name'],
    },
  },
  {
    name: 'update_customer',
    description: 'Change a customer\'s details. Use append_note to add to their notes without losing what is there.',
    input_schema: {
      type: 'object',
      properties: { customer_id: str('Customer id'), first_name: str(''), last_name: str(''), phone: str(''), email: str(''), address: str(''), suburb: str(''), postcode: str(''), notes: str('Replaces the notes'), append_note: str('Added to the end of the notes') },
      required: ['customer_id'],
    },
  },
  {
    name: 'create_job',
    description: 'Add a job for a customer. A job is a piece of equipment or asset at the customer\'s property that is serviced on a schedule (for example an air conditioner, a hot water system, or a shop that is cleaned weekly).',
    input_schema: {
      type: 'object',
      properties: {
        customer_id: str('Customer id'), equipment_type: str('Kind of equipment, for example split_system'), brand: str(''), model: str(''), capacity_kw: { type: 'number' }, serial_number: str(''),
        install_location: str('Where on the property'), install_date: str('YYYY-MM-DD, default today'), warranty_expiry: str('YYYY-MM-DD'),
        service_interval_months: { type: 'number', description: 'How often it is serviced, in months. Default 12.' }, reminder_lead_days: { type: 'number' }, notes: str(''),
      },
      required: ['customer_id'],
    },
  },
  {
    name: 'update_job',
    description: 'Change a job\'s details. Use append_note to add to the notes.',
    input_schema: {
      type: 'object',
      properties: {
        job_id: str('Job id'), equipment_type: str(''), brand: str(''), model: str(''), capacity_kw: { type: 'number' }, serial_number: str(''), install_location: str(''),
        install_date: str('YYYY-MM-DD'), warranty_expiry: str('YYYY-MM-DD'), service_interval_months: { type: 'number' }, reminder_lead_days: { type: 'number' }, notes: str('Replaces the notes'), append_note: str('Added to the end of the notes'),
      },
      required: ['job_id'],
    },
  },
  {
    name: 'mark_serviced',
    description: 'Record that a job was serviced. This moves the job\'s next service date on.',
    input_schema: { type: 'object', properties: { job_id: str('Job id'), service_date: str('YYYY-MM-DD, default today (cannot be in the future)'), notes: str('What was done') }, required: ['job_id'] },
  },
  {
    name: 'create_quote',
    description: 'Create a draft quote for a customer. It is not sent to the customer.',
    input_schema: {
      type: 'object',
      properties: { customer_id: str('Customer id'), job_id: str('Optional job id this quote is for'), line_items: lineItemsSchema, tax_rate: { type: 'number', description: 'GST percent, default 10' }, valid_until: str('YYYY-MM-DD'), notes: str('') },
      required: ['customer_id', 'line_items'],
    },
  },
  {
    name: 'update_quote',
    description: 'Change a quote. An accepted quote can only have its notes changed.',
    input_schema: { type: 'object', properties: { quote_id: str('Quote id'), line_items: lineItemsSchema, tax_rate: { type: 'number' }, valid_until: str('YYYY-MM-DD'), notes: str('') }, required: ['quote_id'] },
  },
  {
    name: 'set_quote_status',
    description: 'Set a quote to draft, accepted, declined or expired. (Sending a quote is done in the app.)',
    input_schema: { type: 'object', properties: { quote_id: str('Quote id'), status: { type: 'string', enum: ['draft', 'accepted', 'declined', 'expired'] } }, required: ['quote_id', 'status'] },
  },
  {
    name: 'create_invoice',
    description: 'Create a draft invoice for a customer, optionally for one of their jobs. It is not sent to the customer.',
    input_schema: {
      type: 'object',
      properties: { customer_id: str('Customer id'), job_id: str('Optional job id this invoice is for'), line_items: lineItemsSchema, tax_rate: { type: 'number', description: 'GST percent, default 10' }, due_date: str('YYYY-MM-DD'), notes: str('') },
      required: ['customer_id', 'line_items'],
    },
  },
  {
    name: 'update_invoice',
    description: 'Change an invoice. A paid invoice can only have its notes changed.',
    input_schema: { type: 'object', properties: { invoice_id: str('Invoice id'), line_items: lineItemsSchema, tax_rate: { type: 'number' }, due_date: str('YYYY-MM-DD'), notes: str('') }, required: ['invoice_id'] },
  },
  {
    name: 'set_invoice_status',
    description: 'Set an invoice to draft, paid or cancelled. Marking it paid records it as paid in full. (Sending an invoice is done in the app.)',
    input_schema: { type: 'object', properties: { invoice_id: str('Invoice id'), status: { type: 'string', enum: ['draft', 'paid', 'cancelled'] } }, required: ['invoice_id', 'status'] },
  },
  {
    name: 'create_visit',
    description: 'Book a visit on the calendar. Times are the person\'s local time. Nobody is messaged.',
    input_schema: {
      type: 'object',
      properties: {
        start_local: str('Local date and time, YYYY-MM-DDTHH:mm'), duration_minutes: { type: 'number', description: 'Default 60' }, customer_id: str('Customer id'), job_id: str('Optional job id'),
        title: str('Short title, for example Annual service'), kind: { type: 'string', enum: ['service', 'install', 'repair', 'quote', 'other'] }, notes: str(''),
      },
      required: ['start_local'],
    },
  },
  {
    name: 'update_visit',
    description: 'Move, rename, cancel or complete a visit. Nobody is messaged about the change.',
    input_schema: {
      type: 'object',
      properties: { visit_id: str('Visit id'), start_local: str('New local start, YYYY-MM-DDTHH:mm'), duration_minutes: { type: 'number' }, title: str(''), notes: str(''), status: { type: 'string', enum: ['scheduled', 'completed', 'cancelled'] } },
      required: ['visit_id'],
    },
  },
  {
    name: 'create_lead',
    description: 'Add a new lead (an enquiry that is not a customer yet).',
    input_schema: {
      type: 'object',
      properties: { customer_name: str('Full name'), phone_number: str(''), address: str(''), suburb: str(''), job_type: str('What they want done'), issue_summary: str('The details'), preferred_date: str('YYYY-MM-DD') },
      required: ['customer_name'],
    },
  },
  {
    name: 'update_lead',
    description: 'Change a lead\'s details or status (pending, maybe, booked, incomplete, wrong_number). Turning a lead into a customer is done in the app.',
    input_schema: {
      type: 'object',
      properties: { lead_id: str('Lead id'), status: { type: 'string', enum: ['pending', 'maybe', 'booked', 'incomplete', 'wrong_number'] }, follow_up_note: str(''), customer_name: str(''), phone_number: str(''), address: str(''), suburb: str(''), job_type: str(''), issue_summary: str(''), preferred_date: str('YYYY-MM-DD') },
      required: ['lead_id'],
    },
  },
]

// ── The tools ──────────────────────────────────────────────────────────────────────────────────────────────────────

const clean = (s: string) => s.replace(/[,()%*\\"']/g, ' ').trim()

async function findCustomers(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const tokens = clean(text(input.query, 80)).split(/\s+/).filter(Boolean).slice(0, 4)
  if (tokens.length === 0) return err('Give a name, phone number, email or suburb to search for.')
  const first = tokens[0]
  const { data, error } = await ctx.db
    .from('customers')
    .select('id, first_name, last_name, phone, email, suburb')
    .eq('business_id', ctx.businessId)
    .or(['first_name', 'last_name', 'phone', 'email', 'suburb'].map(c => `${c}.ilike.%${first}%`).join(','))
    .limit(40)
  if (error) return err('The search failed.')
  const rest = tokens.slice(1).map(t => t.toLowerCase())
  const matches = (data || [])
    .filter(c => {
      const hay = [c.first_name, c.last_name, c.phone, c.email, c.suburb].join(' ').toLowerCase()
      return rest.every(t => hay.includes(t))
    })
    .slice(0, 8)
    .map(c => ({ id: c.id, name: fullName(c), phone: c.phone, email: c.email, suburb: c.suburb }))
  return { result: { count: matches.length, customers: matches } }
}

async function getCustomer(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.customer_id)
  if (!id) return err('That is not a valid customer id. Use find_customers first.')
  const [c, jobs, quotes, invoices, visits] = await Promise.all([
    ctx.db.from('customers').select('id, first_name, last_name, phone, email, address, suburb, postcode, notes').eq('id', id).eq('business_id', ctx.businessId).maybeSingle(),
    ctx.db.from('jobs').select('id, equipment_type, brand, model, install_location, install_date, next_service_date, service_interval_months, notes').eq('customer_id', id).order('created_at', { ascending: false }).limit(15),
    ctx.db.from('quotes').select('id, quote_number, status, total, valid_until').eq('customer_id', id).order('created_at', { ascending: false }).limit(10),
    ctx.db.from('invoices').select('id, invoice_number, status, total, amount_paid, due_date, job_id').eq('customer_id', id).order('created_at', { ascending: false }).limit(10),
    ctx.db.from('job_visits').select('id, title, status, start_at').eq('customer_id', id).neq('status', 'cancelled').gte('start_at', new Date().toISOString()).order('start_at').limit(5),
  ])
  if (!c.data) return err('That customer was not found.')
  return {
    result: {
      customer: c.data,
      jobs: jobs.data || [],
      quotes: quotes.data || [],
      invoices: (invoices.data || []).map(i => ({ ...i, owing: round2(Math.max(0, Number(i.total) - Number(i.amount_paid || 0))) })),
      upcoming_visits: (visits.data || []).map(v => ({ id: v.id, title: v.title, status: v.status, when: whenText(v.start_at, ctx.tz) })),
    },
  }
}

async function listInvoices(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const filter = text(input.filter, 20) || 'unpaid'
  let q = ctx.db.from('invoices').select('id, invoice_number, status, total, amount_paid, due_date, customers(first_name, last_name)').eq('business_id', ctx.businessId).order('created_at', { ascending: false }).limit(60)
  if (filter === 'unpaid' || filter === 'overdue') q = q.in('status', ['sent', 'overdue'])
  else if (filter === 'draft' || filter === 'paid') q = q.eq('status', filter)
  const { data, error } = await q
  if (error) return err('The invoices could not be loaded.')
  const today = todayIn(ctx.tz)
  let rows = (data || []).map((i: any) => ({
    id: i.id,
    number: i.invoice_number,
    customer: fullName(i.customers),
    status: i.status,
    total: Number(i.total),
    owing: round2(Math.max(0, Number(i.total) - Number(i.amount_paid || 0))),
    due_date: i.due_date,
    overdue: (i.status === 'overdue' || i.status === 'sent') && !!i.due_date && String(i.due_date).slice(0, 10) < today,
  }))
  if (filter === 'overdue') rows = rows.filter(r => r.overdue)
  return { result: { count: rows.length, invoices: rows.slice(0, 20) } }
}

async function listVisits(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const from = DATE.test(String(input.from_date)) ? dayStart(input.from_date, ctx.tz) : null
  const toDay = DATE.test(String(input.to_date)) ? dayStart(input.to_date, ctx.tz) : null
  if (!from || !toDay) return err('Give from_date and to_date as YYYY-MM-DD.')
  const to = new Date(toDay.getTime() + 24 * 3600 * 1000)
  const { data, error } = await ctx.db
    .from('job_visits')
    .select('id, title, status, start_at, end_at, customers(first_name, last_name), staff_members!job_visits_staff_id_fkey(name)')
    .eq('business_id', ctx.businessId)
    .neq('status', 'cancelled')
    .gte('start_at', from.toISOString())
    .lt('start_at', to.toISOString())
    .order('start_at')
    .limit(40)
  if (error) return err('The calendar could not be loaded.')
  return {
    result: {
      count: (data || []).length,
      visits: (data || []).map((v: any) => ({ id: v.id, title: v.title, status: v.status, when: whenText(v.start_at, ctx.tz), customer: v.customers ? fullName(v.customers) : null, technician: v.staff_members?.name || null })),
    },
  }
}

async function listLeads(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  let q = ctx.db.from('leads').select('id, customer_name, phone_number, suburb, job_type, issue_summary, status, preferred_date').eq('business_id', ctx.businessId).order('created_at', { ascending: false }).limit(20)
  const status = text(input.status, 20)
  if (status) q = q.eq('status', status)
  const { data, error } = await q
  if (error) return err('The leads could not be loaded.')
  return { result: { count: (data || []).length, leads: data || [] } }
}

async function createCustomer(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const first = text(input.first_name, 80)
  if (!first) return err('A first name is needed.')
  const row = {
    business_id: ctx.businessId,
    first_name: first,
    last_name: text(input.last_name, 80),
    phone: text(input.phone, 40) || null,
    email: text(input.email, 120) || null,
    address: text(input.address, 160) || null,
    suburb: text(input.suburb, 80) || null,
    postcode: text(input.postcode, 10) || null,
    notes: longText(input.notes) || null,
  }
  const { data, error } = await ctx.db.from('customers').insert(row).select('id').single()
  if (error || !data) return err(`The customer could not be added: ${error?.message || 'unknown error'}`)
  return { result: { ok: true, customer_id: data.id }, action: newAction({ summary: `Added customer ${fullName(row)}`, table: 'customers', row_id: data.id, kind: 'create', href: `/dashboard/customers/${data.id}` }) }
}

/** Builds the changed columns from the allowed ones the model supplied, with append_note joined onto the old notes. */
async function patchFrom(ctx: ToolCtx, table: string, id: string, input: Input, allowed: Record<string, 'text' | 'long' | 'num' | 'date'>): Promise<Record<string, unknown>> {
  const patch: Record<string, unknown> = {}
  for (const [col, kind] of Object.entries(allowed)) {
    if (input[col] === undefined || input[col] === null) continue
    if (kind === 'text') patch[col] = text(input[col], 200) || null
    else if (kind === 'long') patch[col] = longText(input[col]) || null
    else if (kind === 'num') {
      const n = num(input[col])
      if (n !== null) patch[col] = n
    } else if (kind === 'date') patch[col] = DATE.test(String(input[col])) ? input[col] : null
  }
  const addition = longText(input.append_note, 1000)
  if (addition) {
    const { data } = await ctx.db.from(table).select('notes').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
    const old = (data as any)?.notes ? String((data as any).notes).trim() : ''
    patch.notes = old ? `${old}\n${addition}` : addition
  }
  return patch
}

const CUSTOMER_FIELDS = { first_name: 'text', last_name: 'text', phone: 'text', email: 'text', address: 'text', suburb: 'text', postcode: 'text', notes: 'long' } as const

async function updateCustomer(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.customer_id)
  if (!id) return err('That is not a valid customer id. Use find_customers first.')
  const patch = await patchFrom(ctx, 'customers', id, input, CUSTOMER_FIELDS)
  if (patch.first_name === null) delete patch.first_name
  if (Object.keys(patch).length === 0) return err('Nothing to change was given.')
  const name = await customerName(ctx, id)
  if (!name) return err('That customer was not found.')
  return updateRow(ctx, 'customers', id, patch, `Updated ${name} (${Object.keys(patch).map(k => k.replace('_', ' ')).join(', ')})`, `/dashboard/customers/${id}`)
}

async function jobLabel(ctx: ToolCtx, id: string) {
  const { data } = await ctx.db.from('jobs').select('brand, model, equipment_type, customer_id, customers(first_name, last_name)').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  if (!data) return null
  const j = data as any
  return { what: [j.brand, j.model].filter(Boolean).join(' ') || String(j.equipment_type || 'job').replace(/_/g, ' '), customer: fullName(j.customers), customer_id: j.customer_id as string }
}

async function createJob(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const customerId = idOf(input.customer_id)
  if (!customerId) return err('That is not a valid customer id. Use find_customers first.')
  const name = await customerName(ctx, customerId)
  if (!name) return err('That customer was not found.')
  const row: Record<string, unknown> = {
    business_id: ctx.businessId,
    customer_id: customerId,
    equipment_type: text(input.equipment_type, 60) || 'other',
    brand: text(input.brand, 80) || null,
    model: text(input.model, 80) || null,
    capacity_kw: num(input.capacity_kw),
    serial_number: text(input.serial_number, 80) || null,
    install_location: text(input.install_location, 120) || null,
    install_date: DATE.test(String(input.install_date)) ? input.install_date : todayIn(ctx.tz),
    warranty_expiry: DATE.test(String(input.warranty_expiry)) ? input.warranty_expiry : null,
    service_interval_months: Math.min(120, Math.max(1, Math.round(num(input.service_interval_months) ?? 12))),
    reminder_lead_days: Math.min(120, Math.max(1, Math.round(num(input.reminder_lead_days) ?? 14))),
    notes: longText(input.notes) || null,
  }
  const { data, error } = await ctx.db.from('jobs').insert(row).select('id').single()
  if (error || !data) return err(`The job could not be added: ${error?.message || 'unknown error'}`)
  const what = [row.brand, row.model].filter(Boolean).join(' ') || String(row.equipment_type).replace(/_/g, ' ')
  return { result: { ok: true, job_id: data.id }, action: newAction({ summary: `Added job for ${name}: ${what}`, table: 'jobs', row_id: data.id, kind: 'create', href: `/dashboard/customers/${customerId}` }) }
}

const JOB_FIELDS = {
  equipment_type: 'text', brand: 'text', model: 'text', capacity_kw: 'num', serial_number: 'text', install_location: 'text',
  install_date: 'date', warranty_expiry: 'date', service_interval_months: 'num', reminder_lead_days: 'num', notes: 'long',
} as const

async function updateJob(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.job_id)
  if (!id) return err('That is not a valid job id. Use get_customer to see their jobs.')
  const patch = await patchFrom(ctx, 'jobs', id, input, JOB_FIELDS)
  if (patch.install_date === null) delete patch.install_date
  if (Object.keys(patch).length === 0) return err('Nothing to change was given.')
  const label = await jobLabel(ctx, id)
  if (!label) return err('That job was not found.')
  return updateRow(ctx, 'jobs', id, patch, `Updated ${label.customer}'s ${label.what} (${Object.keys(patch).map(k => k.replace(/_/g, ' ')).join(', ')})`, `/dashboard/customers/${label.customer_id}`)
}

async function markServiced(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.job_id)
  if (!id) return err('That is not a valid job id.')
  const label = await jobLabel(ctx, id)
  if (!label) return err('That job was not found.')
  const today = todayIn(ctx.tz)
  const date = DATE.test(String(input.service_date)) ? String(input.service_date) : today
  if (date > today) return err('A service cannot be recorded for a future date.')
  const { data, error } = await ctx.db.from('service_records').insert({ job_id: id, service_date: date, service_type: 'service', notes: longText(input.notes, 1000) || null }).select('id').single()
  if (error || !data) return err(`The service could not be recorded: ${error?.message || 'unknown error'}`)
  return { result: { ok: true }, action: newAction({ summary: `Recorded a service for ${label.customer}'s ${label.what} on ${date}`, table: 'service_records', row_id: data.id, kind: 'create', href: `/dashboard/customers/${label.customer_id}` }) }
}

async function checkJobBelongs(ctx: ToolCtx, jobId: string | null, customerId: string): Promise<string | null> {
  if (!jobId) return null
  const label = await jobLabel(ctx, jobId)
  if (!label) return 'That job was not found.'
  if (label.customer_id !== customerId) return 'That job belongs to a different customer.'
  return null
}

async function createQuote(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const customerId = idOf(input.customer_id)
  if (!customerId) return err('That is not a valid customer id. Use find_customers first.')
  const name = await customerName(ctx, customerId)
  if (!name) return err('That customer was not found.')
  const lines = readLines(input.line_items)
  if (typeof lines === 'string') return err(lines)
  const jobId = idOf(input.job_id)
  const bad = await checkJobBelongs(ctx, jobId, customerId)
  if (bad) return err(bad)
  const taxRate = num(input.tax_rate) ?? 10
  const t = totals(lines, taxRate)
  const taken: string[] = []
  for (let attempt = 0; attempt < 5; attempt++) {
    const quote_number = randomQuoteNumber(taken)
    const { data, error } = await ctx.db
      .from('quotes')
      .insert({ business_id: ctx.businessId, customer_id: customerId, job_id: jobId, quote_number, status: 'draft', line_items: lines, tax_rate: taxRate, ...t, notes: longText(input.notes) || '', valid_until: DATE.test(String(input.valid_until)) ? input.valid_until : null })
      .select('id')
      .single()
    if (data) return { result: { ok: true, quote_id: data.id, quote_number, total: t.total }, action: newAction({ summary: `Created quote ${quote_number} for ${name}, ${money(t.total)} including GST`, table: 'quotes', row_id: data.id, kind: 'create', href: `/dashboard/quotes?open=${data.id}` }) }
    if (error?.code === '23505') taken.push(quote_number)
    else return err(`The quote could not be saved: ${error?.message}`)
  }
  return err('The quote could not be saved. Please try again.')
}

async function updateDoc(ctx: ToolCtx, kind: 'quote' | 'invoice', input: Input): Promise<ToolOutcome> {
  const table = kind === 'quote' ? 'quotes' : 'invoices'
  const id = idOf(input[`${kind}_id`])
  if (!id) return err(`That is not a valid ${kind} id.`)
  const { data: current } = await ctx.db.from(table).select('*').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  if (!current) return err(`That ${kind} was not found.`)
  const number = String((current as any)[`${kind}_number`] || kind)
  const locked = kind === 'quote' ? current.status === 'accepted' : current.status === 'paid'
  const patch: Record<string, unknown> = {}
  if (input.notes !== undefined) patch.notes = longText(input.notes)
  if (!locked) {
    const dateCol = kind === 'quote' ? 'valid_until' : 'due_date'
    if (input[dateCol] !== undefined) patch[dateCol] = DATE.test(String(input[dateCol])) ? input[dateCol] : null
    if (input.line_items !== undefined || input.tax_rate !== undefined) {
      const lines = input.line_items !== undefined ? readLines(input.line_items) : (current.line_items as Line[])
      if (typeof lines === 'string') return err(lines)
      const taxRate = num(input.tax_rate) ?? Number(current.tax_rate ?? 10)
      Object.assign(patch, { line_items: lines, tax_rate: taxRate, ...totals(lines, taxRate) })
      if (kind === 'invoice' && Number(current.amount_paid || 0) > (patch.total as number) + 0.005) return err('The new total is less than what has already been paid on this invoice.')
    }
  } else if (Object.keys(patch).some(k => k !== 'notes') || input.line_items !== undefined || input.tax_rate !== undefined || input.valid_until !== undefined || input.due_date !== undefined) {
    return err(`This ${kind} is ${kind === 'quote' ? 'accepted' : 'paid'}, so only its notes can be changed.`)
  }
  if (Object.keys(patch).length === 0) return err('Nothing to change was given.')
  const href = kind === 'quote' ? `/dashboard/quotes?open=${id}` : `/dashboard/invoices?open=${id}`
  return updateRow(ctx, table, id, patch, `Updated ${number} (${Object.keys(patch).filter(k => !['subtotal', 'tax_amount'].includes(k)).map(k => k.replace(/_/g, ' ')).join(', ')})`, href)
}

async function setQuoteStatus(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.quote_id)
  const status = text(input.status, 20)
  if (!id || !['draft', 'accepted', 'declined', 'expired'].includes(status)) return err('Give a valid quote id and a status of draft, accepted, declined or expired.')
  const { data } = await ctx.db.from('quotes').select('quote_number').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  if (!data) return err('That quote was not found.')
  return updateRow(ctx, 'quotes', id, { status }, `Marked ${data.quote_number} as ${status}`, `/dashboard/quotes?open=${id}`)
}

async function createInvoice(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const customerId = idOf(input.customer_id)
  if (!customerId) return err('That is not a valid customer id. Use find_customers first.')
  const name = await customerName(ctx, customerId)
  if (!name) return err('That customer was not found.')
  const lines = readLines(input.line_items)
  if (typeof lines === 'string') return err(lines)
  const jobId = idOf(input.job_id)
  const bad = await checkJobBelongs(ctx, jobId, customerId)
  if (bad) return err(bad)
  const taxRate = num(input.tax_rate) ?? 10
  const t = totals(lines, taxRate)
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: next } = await ctx.db.rpc('next_invoice_number')
    if (typeof next !== 'string' || !next) return err('The invoice number could not be made. Please try again.')
    const { data, error } = await ctx.db
      .from('invoices')
      .insert({ business_id: ctx.businessId, customer_id: customerId, job_id: jobId, invoice_number: next, status: 'draft', line_items: lines, tax_rate: taxRate, ...t, amount_paid: 0, notes: longText(input.notes) || '', due_date: DATE.test(String(input.due_date)) ? input.due_date : null })
      .select('id')
      .single()
    if (data) return { result: { ok: true, invoice_id: data.id, invoice_number: next, total: t.total }, action: newAction({ summary: `Created invoice ${next} for ${name}, ${money(t.total)} including GST`, table: 'invoices', row_id: data.id, kind: 'create', href: `/dashboard/invoices?open=${data.id}` }) }
    if (error?.code !== '23505') return err(`The invoice could not be saved: ${error?.message}`)
  }
  return err('The invoice could not be saved. Please try again.')
}

async function setInvoiceStatus(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.invoice_id)
  const status = text(input.status, 20)
  if (!id || !['draft', 'paid', 'cancelled'].includes(status)) return err('Give a valid invoice id and a status of draft, paid or cancelled.')
  const { data: inv } = await ctx.db.from('invoices').select('invoice_number, status, total').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  if (!inv) return err('That invoice was not found.')
  const patch: Record<string, unknown> = { status }
  if (status === 'paid') {
    patch.paid_at = new Date().toISOString()
    patch.amount_paid = inv.total
  } else if (inv.status === 'paid') {
    // Leaving "paid": what is owed follows the payments actually recorded
    const { data: payments, error } = await ctx.db.from('invoice_payments').select('amount').eq('invoice_id', id)
    if (error) return err('The status could not be changed.')
    patch.paid_at = null
    patch.amount_paid = (payments || []).reduce((s, p) => s + Number(p.amount || 0), 0)
  }
  return updateRow(ctx, 'invoices', id, patch, `Marked ${inv.invoice_number} as ${status}`, `/dashboard/invoices?open=${id}`)
}

const KINDS = ['service', 'install', 'repair', 'quote', 'other']
const KIND_LABEL: Record<string, string> = { service: 'Service', install: 'Installation', repair: 'Repair', quote: 'Quote visit', other: 'Visit' }

async function createVisit(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const start = localToDate(String(input.start_local || ''), ctx.tz)
  if (!start) return err('start_local must look like 2026-12-22T09:30.')
  const duration = Math.min(720, Math.max(15, Math.round(num(input.duration_minutes) ?? 60)))
  const customerId = idOf(input.customer_id)
  const jobId = idOf(input.job_id)
  const kind = KINDS.includes(text(input.kind, 20)) ? text(input.kind, 20) : 'service'
  let name: string | null = null
  if (customerId) {
    name = await customerName(ctx, customerId)
    if (!name) return err('That customer was not found.')
    const bad = await checkJobBelongs(ctx, jobId, customerId)
    if (bad) return err(bad)
  } else if (kind !== 'other' && !text(input.title)) {
    return err('Say which customer this visit is for, or give it a title.')
  }
  let siteId: string | null = null
  if (jobId) {
    const { data } = await ctx.db.from('jobs').select('site_id').eq('id', jobId).maybeSingle()
    siteId = (data as any)?.site_id || null
  }
  const title = text(input.title, 120) || KIND_LABEL[kind]
  const { data, error } = await ctx.db
    .from('job_visits')
    .insert({ business_id: ctx.businessId, customer_id: customerId, job_id: jobId, site_id: siteId, title, kind, status: 'scheduled', start_at: start.toISOString(), end_at: new Date(start.getTime() + duration * 60000).toISOString(), notes: longText(input.notes, 1000) || null })
    .select('id')
    .single()
  if (error || !data) return err(`The visit could not be booked: ${error?.message || 'unknown error'}`)
  return { result: { ok: true, visit_id: data.id }, action: newAction({ summary: `Booked ${title}${name ? ` for ${name}` : ''}, ${whenText(start.toISOString(), ctx.tz)}`, table: 'job_visits', row_id: data.id, kind: 'create', href: `/dashboard/calendar?visit=${data.id}` }) }
}

async function updateVisit(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.visit_id)
  if (!id) return err('That is not a valid visit id. Use list_visits first.')
  const { data: visit } = await ctx.db.from('job_visits').select('title, start_at, end_at').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  if (!visit) return err('That visit was not found.')
  const patch: Record<string, unknown> = {}
  if (input.start_local !== undefined || input.duration_minutes !== undefined) {
    const oldStart = new Date(visit.start_at)
    const start = input.start_local !== undefined ? localToDate(String(input.start_local), ctx.tz) : oldStart
    if (!start) return err('start_local must look like 2026-12-22T09:30.')
    const oldDuration = (new Date(visit.end_at).getTime() - oldStart.getTime()) / 60000
    const duration = Math.min(720, Math.max(15, Math.round(num(input.duration_minutes) ?? oldDuration)))
    patch.start_at = start.toISOString()
    patch.end_at = new Date(start.getTime() + duration * 60000).toISOString()
  }
  if (input.title !== undefined) patch.title = text(input.title, 120) || visit.title
  if (input.notes !== undefined) patch.notes = longText(input.notes, 1000) || null
  if (input.status !== undefined) {
    if (!['scheduled', 'completed', 'cancelled'].includes(text(input.status, 20))) return err('status must be scheduled, completed or cancelled.')
    patch.status = text(input.status, 20)
  }
  if (Object.keys(patch).length === 0) return err('Nothing to change was given.')
  const what = patch.start_at ? `Moved ${visit.title} to ${whenText(String(patch.start_at), ctx.tz)}` : patch.status ? `Marked ${visit.title} as ${patch.status}` : `Updated ${visit.title}`
  return updateRow(ctx, 'job_visits', id, patch, what, `/dashboard/calendar?visit=${id}`)
}

async function createLead(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const name = text(input.customer_name, 120)
  if (!name) return err('A name is needed.')
  const row = {
    business_id: ctx.businessId,
    status: 'pending',
    customer_name: name,
    phone_number: text(input.phone_number, 40) || null,
    address: text(input.address, 160) || null,
    suburb: text(input.suburb, 80) || null,
    job_type: text(input.job_type, 80) || null,
    issue_summary: longText(input.issue_summary, 1000) || null,
    preferred_date: DATE.test(String(input.preferred_date)) ? input.preferred_date : null,
  }
  const { data, error } = await ctx.db.from('leads').insert(row).select('id').single()
  if (error || !data) return err(`The lead could not be added: ${error?.message || 'unknown error'}`)
  return { result: { ok: true, lead_id: data.id }, action: newAction({ summary: `Added lead ${name}`, table: 'leads', row_id: data.id, kind: 'create', href: '/dashboard/leads' }) }
}

async function updateLead(ctx: ToolCtx, input: Input): Promise<ToolOutcome> {
  const id = idOf(input.lead_id)
  if (!id) return err('That is not a valid lead id. Use list_leads first.')
  const { data: lead } = await ctx.db.from('leads').select('customer_name').eq('id', id).eq('business_id', ctx.businessId).maybeSingle()
  if (!lead) return err('That lead was not found.')
  const patch: Record<string, unknown> = {}
  for (const col of ['customer_name', 'phone_number', 'address', 'suburb', 'job_type'] as const) if (input[col] !== undefined) patch[col] = text(input[col], 160) || null
  if (patch.customer_name === null) delete patch.customer_name
  for (const col of ['issue_summary', 'follow_up_note'] as const) if (input[col] !== undefined) patch[col] = longText(input[col], 1000) || null
  if (input.preferred_date !== undefined) patch.preferred_date = DATE.test(String(input.preferred_date)) ? input.preferred_date : null
  if (input.status !== undefined) {
    if (!['pending', 'maybe', 'booked', 'incomplete', 'wrong_number'].includes(text(input.status, 20))) return err('status must be pending, maybe, booked, incomplete or wrong_number.')
    patch.status = text(input.status, 20)
  }
  if (Object.keys(patch).length === 0) return err('Nothing to change was given.')
  return updateRow(ctx, 'leads', id, patch, `Updated lead ${lead.customer_name} (${Object.keys(patch).map(k => k.replace(/_/g, ' ')).join(', ')})`, '/dashboard/leads')
}

const HANDLERS: Record<string, (ctx: ToolCtx, input: Input) => Promise<ToolOutcome>> = {
  find_customers: findCustomers,
  get_customer: getCustomer,
  list_invoices: listInvoices,
  list_visits: listVisits,
  list_leads: listLeads,
  create_customer: createCustomer,
  update_customer: updateCustomer,
  create_job: createJob,
  update_job: updateJob,
  mark_serviced: markServiced,
  create_quote: createQuote,
  update_quote: (ctx, input) => updateDoc(ctx, 'quote', input),
  set_quote_status: setQuoteStatus,
  create_invoice: createInvoice,
  update_invoice: (ctx, input) => updateDoc(ctx, 'invoice', input),
  set_invoice_status: setInvoiceStatus,
  create_visit: createVisit,
  update_visit: updateVisit,
  create_lead: createLead,
  update_lead: updateLead,
}

export async function runTool(ctx: ToolCtx, name: string, input: unknown): Promise<ToolOutcome> {
  const handler = HANDLERS[name]
  if (!handler) return err(`There is no tool called ${name}.`)
  try {
    return await handler(ctx, input && typeof input === 'object' ? (input as Input) : {})
  } catch (e: any) {
    return err(`Something went wrong: ${String(e?.message || e).slice(0, 200)}`)
  }
}
