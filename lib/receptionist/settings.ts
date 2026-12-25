// What a business tells its receptionist, and the few shared words about what happened on a call.
// Safe to import from pages and API routes: no secrets and no server code here.

export type PriceType = 'fixed' | 'from' | 'range' | 'quote'

export type Service = {
  name: string
  priceType: PriceType
  min: number | null
  max: number | null
  /** "per unit", "per hour" ... */
  unit: string
  note: string
}

export type Faq = { q: string; a: string }

export type ReceptionistSettings = {
  enabled: boolean
  assistant_name: string
  greeting: string
  hours: string
  service_area: string
  notes: string
  urgent_notes: string
  services: Service[]
  faqs: Faq[]
  quote_prices: boolean
  take_bookings: boolean
  take_quotes: boolean
  auto_book: boolean
  booking_minutes: number
  notice_hours: number
  owner_mobile: string
  sms_owner: boolean
  sms_customer: boolean
  transfer_urgent: boolean
}

export const DEFAULT_SETTINGS: ReceptionistSettings = {
  enabled: false,
  assistant_name: 'Chloe',
  greeting: '',
  hours: '',
  service_area: '',
  notes: '',
  urgent_notes: '',
  services: [],
  faqs: [],
  quote_prices: true,
  take_bookings: true,
  take_quotes: true,
  auto_book: false,
  booking_minutes: 60,
  notice_hours: 12,
  owner_mobile: '',
  sms_owner: true,
  sms_customer: true,
  transfer_urgent: false,
}

export const LIMITS = {
  assistant_name: 40,
  greeting: 300,
  hours: 600,
  service_area: 600,
  notes: 4000,
  urgent_notes: 600,
  services: 80,
  faqs: 40,
  serviceName: 120,
  unit: 40,
  serviceNote: 240,
  question: 200,
  answer: 600,
} as const

export const OUTCOMES = ['booked', 'booking_request', 'quote_request', 'callback', 'urgent', 'enquiry', 'incomplete', 'wrong_number', 'spam'] as const
export type Outcome = (typeof OUTCOMES)[number]

export const OUTCOME_LABEL: Record<Outcome, string> = {
  booked: 'Booked in',
  booking_request: 'Wants a booking',
  quote_request: 'Wants a quote',
  callback: 'Call them back',
  urgent: 'Urgent',
  enquiry: 'Just asking',
  incomplete: 'Missed details',
  wrong_number: 'Wrong number',
  spam: 'Spam',
}

/** Outcomes the owner has to do something about, or should hear about straight away. */
export const ACTIONABLE: Outcome[] = ['booked', 'booking_request', 'quote_request', 'callback', 'urgent']

/** Drops control characters and the double braces the voice service treats as a blank to fill in. */
export function plain(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\{\{|\}\}/g, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .slice(0, max)
}

const oneLine = (value: unknown, max: number) => plain(value, max * 2).replace(/\s+/g, ' ').slice(0, max)

function money(value: unknown): number | null {
  if (value === '' || value === null || value === undefined) return null
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[$,\s]/g, ''))
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : null
}

const PRICE_TYPES: PriceType[] = ['fixed', 'from', 'range', 'quote']

export function cleanService(raw: unknown): Service | null {
  const r = (raw ?? {}) as Record<string, unknown>
  const name = oneLine(r.name, LIMITS.serviceName)
  if (!name) return null
  let priceType = PRICE_TYPES.includes(r.priceType as PriceType) ? (r.priceType as PriceType) : 'quote'
  let min = money(r.min)
  let max = money(r.max)
  // A price is only ever spoken if it is complete and makes sense
  if (priceType === 'range') {
    if (min === null && max === null) priceType = 'quote'
    else if (min === null) { priceType = 'fixed'; min = max; max = null }
    else if (max === null || max === min) { priceType = max === min ? 'fixed' : 'from'; max = null }
    else if (max < min) [min, max] = [max, min]
  } else {
    max = null
    if (priceType === 'quote') min = null
    else if (min === null) priceType = 'quote'
  }
  return { name, priceType, min, max, unit: oneLine(r.unit, LIMITS.unit), note: oneLine(r.note, LIMITS.serviceNote) }
}

export function cleanFaq(raw: unknown): Faq | null {
  const r = (raw ?? {}) as Record<string, unknown>
  const q = oneLine(r.q, LIMITS.question)
  const a = plain(r.a, LIMITS.answer)
  return q && a ? { q, a } : null
}

const whole = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)

/** Anything that came from the database or a form, made safe to use. Missing values take the defaults. */
export function cleanSettings(raw: unknown): ReceptionistSettings {
  const r = (raw ?? {}) as Record<string, unknown>
  const d = DEFAULT_SETTINGS
  const list = <T,>(value: unknown, clean: (x: unknown) => T | null, max: number) =>
    (Array.isArray(value) ? value : []).slice(0, max).map(clean).filter((x): x is T => x !== null)
  return {
    enabled: flag(r.enabled, d.enabled),
    assistant_name: oneLine(r.assistant_name, LIMITS.assistant_name) || d.assistant_name,
    greeting: oneLine(r.greeting, LIMITS.greeting),
    hours: plain(r.hours, LIMITS.hours),
    service_area: plain(r.service_area, LIMITS.service_area),
    notes: plain(r.notes, LIMITS.notes),
    urgent_notes: plain(r.urgent_notes, LIMITS.urgent_notes),
    services: list(r.services, cleanService, LIMITS.services),
    faqs: list(r.faqs, cleanFaq, LIMITS.faqs),
    quote_prices: flag(r.quote_prices, d.quote_prices),
    take_bookings: flag(r.take_bookings, d.take_bookings),
    take_quotes: flag(r.take_quotes, d.take_quotes),
    auto_book: flag(r.auto_book, d.auto_book),
    booking_minutes: whole(r.booking_minutes, 15, 480, d.booking_minutes),
    notice_hours: whole(r.notice_hours, 0, 336, d.notice_hours),
    owner_mobile: /^\+[1-9][0-9]{7,14}$/.test(String(r.owner_mobile ?? '')) ? String(r.owner_mobile) : '',
    sms_owner: flag(r.sms_owner, d.sms_owner),
    sms_customer: flag(r.sms_customer, d.sms_customer),
    transfer_urgent: flag(r.transfer_urgent, d.transfer_urgent),
  }
}

const dollars = (n: number) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`

/** The price of a service in words, or '' when it is quoted after a look. */
export function priceText(s: Service): string {
  const unit = s.unit ? ` ${s.unit}` : ''
  if (s.priceType === 'fixed' && s.min !== null) return `${dollars(s.min)}${unit}`
  if (s.priceType === 'from' && s.min !== null) return `from ${dollars(s.min)}${unit}`
  if (s.priceType === 'range' && s.min !== null && s.max !== null) return `${dollars(s.min)} to ${dollars(s.max)}${unit}`
  return ''
}
