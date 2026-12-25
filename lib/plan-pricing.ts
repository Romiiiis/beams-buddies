// Plan and add-on prices, in AUD with no GST added (not GST registered). The plan prices match the website's pricing page. This one file is
// used by the Plans page, the checkout page and the server, so what is shown is always what is charged.

export type PlanId = 'starter' | 'pro' | 'business'
export type AddonId = 'ai_receptionist' | 'marketing_emails' | 'sms_credits'

export const SIZES = [
  { label: 'Just me', users: '1', band: 'solo' },
  { label: '2-5 people', users: 'Up to 5', band: 'team_2_5' },
  { label: '6-10 people', users: 'Up to 10', band: 'team_6_10' },
  { label: '11-15 people', users: 'Up to 15', band: 'team_11_15' },
  { label: '16+ people', users: '16 or more', band: 'team_16_plus' },
] as const
export const CUSTOM_SIZE = SIZES.length - 1

export const PLAN_PRICES: Record<PlanId, number[]> = {
  starter: [49, 89, 149, 199],
  pro: [79, 129, 219, 289],
  business: [129, 229, 339, 429],
}
export const PLAN_NAMES: Record<PlanId, string> = { starter: 'Starter', pro: 'Pro', business: 'Business' }

// Add-on monthly prices. The Business plan pays less for Marketing and is quoted its own price for the Receptionist.
// The SMS credits price is still a placeholder.
// `soon` means not switched on yet: shown as "Coming soon", and the checkout route refuses to sell it.
// `listPrice` shows the price beside "Coming soon". A `businessPrice` of null means a custom price, never charged by checkout.
export const ADDONS: { id: AddonId; name: string; blurb: string; price: number; businessPrice: number | null; soon?: boolean; listPrice?: boolean }[] = [
  { id: 'ai_receptionist', name: 'Receptionist', blurb: 'An AI receptionist that will answer calls and enquiries for you and pass them on as leads.', price: 99, businessPrice: null, soon: true, listPrice: true },
  { id: 'marketing_emails', name: 'Marketing', blurb: 'Promotions and marketing emails for your customers.', price: 59, businessPrice: 49 },
  { id: 'sms_credits', name: 'Extra SMS credits', blurb: 'Extra text messages for busy months, once text messaging is available.', price: 15, businessPrice: 15, soon: true },
]

export const ANNUAL_DISCOUNT = 0.85
const isPlan = (p: string): p is PlanId => p === 'starter' || p === 'pro' || p === 'business'
export const isPlanId = isPlan
export const isAddonId = (a: string): a is AddonId => ADDONS.some(x => x.id === a)

// Monthly price shown for a plan and team size (already reduced when billed annually). 0 when the team is 16 or more.
export function planMonthly(plan: PlanId, size: number, annual: boolean): number {
  const base = PLAN_PRICES[plan][size]
  if (base === undefined) return 0
  return annual ? Math.round(base * ANNUAL_DISCOUNT) : base
}
export function addonMonthly(addon: AddonId, plan: PlanId, annual: boolean): number {
  const a = ADDONS.find(x => x.id === addon)!
  const base = plan === 'business' ? a.businessPrice : a.price
  if (base === null) return 0
  return annual ? Math.round(base * ANNUAL_DISCOUNT) : base
}

// True when this plan's price for the add-on is agreed by hand, so checkout must not sell it
export function isCustomPrice(addon: string, plan: string): boolean {
  return plan === 'business' && ADDONS.find(x => x.id === addon)?.businessPrice === null
}

// The Business plan is arranged by us, not bought online. Only an account we have already moved to it
// (Admin page) may pay for it or change it; everyone else is sent to the contact form.
export function needsContact(plan: string, currentPlan: string | null | undefined): boolean {
  return plan === 'business' && currentPlan !== 'business'
}
export const BUSINESS_CONTACT_URL = `${(process.env.NEXT_PUBLIC_MARKETING_URL || 'https://www.jobuls.com.au').replace(/\/$/, '')}/contact?plan=business`
export const BUSINESS_CONTACT_MESSAGE = 'The Business plan is set up by our team. Send us a message at jobuls.com.au/contact and we will switch you over.'

// Launch offer: each plan is shown with its higher "was" price crossed out beside the price actually charged.
// Switch it off by setting SALE_ON to false. The same rule is used on the website's pricing page.
// The "was" price should be a price you have genuinely charged or will charge once the offer ends.
export const SALE_ON = true
export function planWas(plan: PlanId, size: number, annual: boolean): number | null {
  const base = PLAN_PRICES[plan][size]
  if (!SALE_ON || base === undefined) return null
  const was = Math.round((base * 1.6) / 10) * 10 - 1
  return annual ? Math.round(was * ANNUAL_DISCOUNT) : was
}

// What each plan says about itself, shared by the Plans page and checkout (wording matches the website).
export const PLAN_INFO: { id: PlanId; name: string; audience: string; lead: string; details: string[] }[] = [
  { id: 'starter', name: 'Starter', audience: 'Quote, book, do the work and get paid.', lead: 'Includes', details: ['Customer and site records', 'Quotes with online approval', 'Calendar and team scheduling', 'Field app with checklists and photos', 'Invoices and card payment links', 'Booking, quote and invoice emails', 'Email support'] },
  { id: 'pro', name: 'Pro', audience: 'Save time on reminders, follow-ups and bookkeeping.', lead: 'All Starter features, plus', details: ['QR asset records', 'Service reminders by email', 'On-my-way and visit-moved emails', 'Overdue invoice reminders', 'Review requests after a job'] },
  { id: 'business', name: 'Business', audience: 'See how every crew and job type is performing.', lead: 'All Pro features, plus', details: ['Reporting by crew and job type', 'Your own wording on automatic emails', 'Lower add-on prices', 'Priority support'] },
]
