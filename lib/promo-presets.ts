import type { PromoCampaign } from '@/lib/promo-campaign'
import { kitFor, seasonBadge, type PromoKit } from '@/lib/promo-kits'

/** The kinds of promotion a business can send. Each one starts from its own wording and benefits. */
export type PromoKind = 'service' | 'installation' | 'quote' | 'repair' | 'custom'

export const PROMO_KINDS: { id: PromoKind; label: string; blurb: string; offerHint: string; timesHint: string }[] = [
  { id: 'service', label: 'Service', blurb: 'Seasonal tune-up or yearly service', offerHint: '$50 OFF', timesHint: 'Mon to Fri, 7am to 5pm' },
  { id: 'installation', label: 'Installation', blurb: 'New split, ducted or multi-head system', offerHint: '$300 OFF', timesHint: 'Installs booked from next week' },
  { id: 'quote', label: 'Free quote', blurb: 'Invite people to ask for a price', offerHint: '$50 OFF', timesHint: 'Visits Mon to Sat' },
  { id: 'repair', label: 'Repair', blurb: 'Fast help when a system stops working', offerHint: '$50 OFF', timesHint: 'Same-day call-outs, 7am to 5pm' },
  { id: 'custom', label: 'Custom promotion', blurb: 'Your own promotion in the same email design. You write each section.', offerHint: '$50 OFF', timesHint: 'Mon to Fri, 7am to 5pm' },
]

export type PromoSystem = 'any' | 'split' | 'ducted' | 'multi'

export const PROMO_SYSTEMS: { id: PromoSystem; label: string; noun: string }[] = [
  { id: 'any', label: 'Any system', noun: 'AC' },
  { id: 'split', label: 'Split system', noun: 'split system' },
  { id: 'ducted', label: 'Ducted', noun: 'ducted system' },
  { id: 'multi', label: 'Multi-head', noun: 'multi-head system' },
]

/** What the person types in. Everything else in the email is filled from these. */
export type PromoInputs = {
  kind: PromoKind
  system: PromoSystem
  offerType: 'percent' | 'dollar'
  offerAmount: string // just the number, e.g. "10"
  start: string // optional first day, as YYYY-MM-DD from the date picker
  deadline: string // last day, as YYYY-MM-DD from the date picker
  area: string // e.g. "Sydney and Wollongong"
  times: string // optional, e.g. "Mon to Fri, 7am to 5pm"
}

export const DEFAULT_PROMO_INPUTS: PromoInputs = { kind: 'service', system: 'any', offerType: 'dollar', offerAmount: '', start: '', deadline: '', area: '', times: '' }

/** The offer as it reads in the email: "10% OFF", "$10 OFF", or the person's own words. Empty until something is entered. */
export function offerText(i: Pick<PromoInputs, 'offerType' | 'offerAmount'>) {
  const n = i.offerAmount.replace(/[^\d.]/g, '').replace(/^0+(?=\d)/, '')
  if (!n || Number.isNaN(Number(n)) || Number(n) <= 0) return ''
  return i.offerType === 'percent' ? `${n}% OFF` : `$${n} OFF`
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-12-30" as "30 December". Anything that is not a picked date reads as empty. */
export const niceDate = (iso: string) => (ISO.test(iso) ? `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : '')
const niceDateYear = (iso: string) => (ISO.test(iso) ? `${niceDate(iso)} ${iso.slice(0, 4)}` : '')

const HERO = { src: '/promo/hero-scene.jpg', alt: 'A bright, comfortable living room kept cool by air conditioning' }

/** Builds the whole email from the type and the few things the person fills in. */
export function buildPromo(i: PromoInputs, brand = 'our team', industry?: string | null): PromoCampaign {
  if (i.kind === 'custom') return buildCustomPromo(i)
  // Air conditioning keeps the detailed wording below; every other trade is written from its own kit
  if (industry && industry !== 'hvac') return buildFromKit(i, brand, kitFor(industry))
  const sys = PROMO_SYSTEMS.find(s => s.id === i.system) || PROMO_SYSTEMS[0]
  const noun = sys.noun
  const long = noun === 'AC' ? 'air conditioner' : noun
  const offer = offerText(i) || (i.offerType === 'percent' ? '[X% OFF]' : '[$X OFF]')
  const end = niceDateYear(i.deadline)
  const begin = niceDateYear(i.start)
  const endsBase = end ? (begin ? `Offer runs ${begin} to ${end}.` : `Offer ends ${end}.`) : 'Offer ends [DATE].'
  const times = i.times.trim()
  const endsText = times ? `${endsBase} We are available ${times}.` : endsBase
  const area = i.area.trim()
  const footerTagline = area ? `Your local air conditioning experts in ${area}` : 'Your local air conditioning experts'

  const common = {
    preheader: `${offer}. ${endsBase}`,
    offerValue: offer,
    limitedLabel: 'LIMITED-TIME OFFER',
    heroImage: HERO.src,
    heroImageAlt: HERO.alt,
    includedHeading: 'What\u2019s included?',
    endsText,
    footerTagline,
  }
  const licensed = { icon: 'shield' as const, label: 'Licensed technicians' }
  const satisfaction = { icon: 'thumbs' as const, label: 'Satisfaction guaranteed' }

  if (i.kind === 'installation') {
    return {
      ...common,
      subject: i.system === 'any' ? 'Upgrade to a new air conditioner' : `Thinking about a new ${noun}?`,
      badge: 'NEW SYSTEM OFFER',
      offerLine: `On your new ${long}`,
      headline: 'Upgrade to cooler, more comfortable living.',
      intro: `Enjoy cool summers and warm winters with a professionally installed ${long} from ${brand}. We help you choose the right size and brand, then install it properly.`,
      buttonText: 'GET YOUR INSTALL QUOTE',
      whyHeading: 'Why upgrade your air conditioner?',
      whyIntro: 'A modern, correctly sized system keeps your home comfortable all year and costs less to run.',
      benefits: [
        { icon: 'snowflake', title: 'Comfort all year', text: 'Cool in summer and warm in winter.' },
        { icon: 'coins', title: 'Lower energy bills', text: 'Modern systems use far less power.' },
        { icon: 'home', title: 'Right size for you', text: 'Matched to your home and how you live.' },
      ],
      includedIntro: 'A complete installation, from advice to the final walkthrough.',
      included: ['Free on-site measure and advice', 'Professional installation', 'Full system test and walkthrough', 'Neat, tidy finish'],
      trust: [licensed, { icon: 'wrench', label: 'Quality workmanship' }, satisfaction],
    }
  }

  if (i.kind === 'quote') {
    return {
      ...common,
      subject: `Get a free quote for your ${noun === 'AC' ? 'air conditioning' : noun}`,
      badge: 'FREE QUOTE',
      offerLine: 'On-site, no obligation',
      headline: 'Get a clear price for your air conditioning.',
      intro: `Tell ${brand} what you have in mind and we will send a straightforward quote for your ${noun === 'AC' ? 'air conditioning' : noun}, with no pressure and no surprises.`,
      buttonText: 'REQUEST A FREE QUOTE',
      whyHeading: 'How your free quote works',
      whyIntro: 'Three simple steps, and you stay in control the whole way.',
      benefits: [
        { icon: 'clipboard', title: 'Tell us what you need', text: 'A quick call or reply is all it takes.' },
        { icon: 'home', title: 'We take a look', text: 'A friendly visit to measure up and advise.' },
        { icon: 'coins', title: 'Clear written price', text: 'Know the cost before you decide.' },
      ],
      includedIntro: 'Everything you need to make a confident decision.',
      included: ['Friendly on-site visit', 'Advice on the right system and size', 'Clear written quote', 'No pressure, no obligation'],
      trust: [licensed, { icon: 'people', label: 'Reliable service' }, satisfaction],
    }
  }

  if (i.kind === 'repair') {
    return {
      ...common,
      subject: 'Air conditioner not working? We can help',
      badge: 'REPAIR SPECIAL',
      offerLine: `Off your ${noun === 'AC' ? 'A/C' : noun} repair`,
      headline: 'Fast fixes to get you cool again.',
      intro: `If your system is noisy, weak or has stopped working, ${brand} will find the fault and explain your options before any work begins.`,
      buttonText: 'BOOK A REPAIR',
      whyHeading: 'Why act on A/C problems early?',
      whyIntro: 'Small faults tend to grow. A quick look now can save a lot of hassle in the heat.',
      benefits: [
        { icon: 'wrench', title: 'Find the fault', text: 'We diagnose it properly the first time.' },
        { icon: 'clock', title: 'Quicker fix', text: 'Get back to a cool, comfortable home.' },
        { icon: 'coins', title: 'Avoid bigger bills', text: 'Catch problems before they get costly.' },
      ],
      includedIntro: 'A straightforward repair with no surprises.',
      included: ['Full fault diagnosis', 'Clear explanation and price before work', 'Repair by licensed technicians', 'Cooling test when finished'],
      trust: [licensed, { icon: 'clock', label: 'Prompt service' }, satisfaction],
    }
  }

  return {
    ...common,
    subject: i.system === 'any' ? 'A cooler home starts with a summer tune-up' : `Keep your ${noun} running at its best`,
    badge: seasonBadge('SUMMER SPECIAL'),
    offerLine: `Your summer ${noun} tune-up`,
    headline: 'Stay cool and\ncomfortable\nthis summer.',
    intro: `Keep your home or business cool, efficient and reliable with a professional ${noun} tune-up from ${brand}.`,
    buttonText: 'BOOK YOUR SERVICE',
    whyHeading: `Why service your ${noun} this summer?`,
    whyIntro: 'Regular maintenance keeps your system running at its best when you need it most, helping you stay cool, reduce energy costs and avoid unexpected breakdowns during peak summer.',
    benefits: [
      { icon: 'snowflake', title: 'Better cooling', text: 'Keep your space comfortable, even on the hottest days.' },
      { icon: 'coins', title: 'Lower running costs', text: 'A clean, efficient system uses less energy.' },
      { icon: 'calendar', title: 'Fewer breakdowns', text: 'Reduce the risk of costly repairs during peak season.' },
    ],
    includedIntro: 'A comprehensive AC service to keep your system running at its best throughout the summer.',
    included: ['Full AC service and system check', 'Cooling performance assessment', 'Filter clean or replacement'],
    trust: [licensed, { icon: 'people', label: 'Reliable service' }, satisfaction],
  }
}

/** The two details a person must confirm before anything is sent. Everything else is filled in for them. */
export const promoNeedsConfirm = (i: PromoInputs) => ({ offer: !offerText(i), deadline: !niceDate(i.deadline) })

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The promotion types a business can pick, worded for its trade. Air conditioning keeps the original list. */
export function promoKindsFor(industry?: string | null): typeof PROMO_KINDS {
  if (!industry || industry === 'hvac') return PROMO_KINDS
  const kit = kitFor(industry)
  const out: typeof PROMO_KINDS = [
    { id: 'service', label: cap(kit.svc), blurb: `Seasonal offer on your ${kit.svc}`, offerHint: '$50 OFF', timesHint: 'Mon to Fri, 7am to 5pm' },
  ]
  if (kit.inst) out.push({ id: 'installation', label: cap(kit.inst), blurb: `Offer on a ${kit.inst}`, offerHint: '$300 OFF', timesHint: 'Booked from next week' })
  out.push({ id: 'quote', label: 'Free quote', blurb: 'Invite people to ask for a price', offerHint: '$50 OFF', timesHint: 'Visits Mon to Sat' })
  out.push({ id: 'repair', label: cap(kit.rep), blurb: `Fast help with a ${kit.rep}`, offerHint: '$50 OFF', timesHint: 'Same-day call-outs, 7am to 5pm' })
  out.push(PROMO_KINDS[PROMO_KINDS.length - 1])
  return out
}

/** A promotion with nothing pre-written: the same email design, and the business fills in each section itself. */
function buildCustomPromo(i: PromoInputs): PromoCampaign {
  const offer = offerText(i) || (i.offerType === 'percent' ? '[X% OFF]' : '[$X OFF]')
  const end = niceDateYear(i.deadline)
  const begin = niceDateYear(i.start)
  const endsBase = end ? (begin ? `Offer runs ${begin} to ${end}.` : `Offer ends ${end}.`) : 'Offer ends [DATE].'
  const times = i.times.trim()
  const area = i.area.trim()
  return {
    subject: '', preheader: `${offer}. ${endsBase}`, badge: '', offerValue: offer, offerLine: '', limitedLabel: 'LIMITED-TIME OFFER',
    headline: '', intro: '', buttonText: '', heroImage: '', heroImageAlt: '',
    whyHeading: '', whyIntro: '', benefits: [], includedHeading: '', includedIntro: '', included: [], trust: [],
    endsText: times ? `${endsBase} We are available ${times}.` : endsBase,
    footerTagline: area ? `Serving ${area}` : '',
  }
}

/** The three boxes a custom promotion must have before it can be sent. */
export const CUSTOM_PROMO_REQUIRED = ['subject', 'headline', 'buttonText'] as const

/** Only air conditioning has a choice of system type; for other trades the box is hidden. */
export const promoHasSystems = (industry?: string | null) => !industry || industry === 'hvac'

/** Everything in the email for a non-HVAC trade, built from that trade's kit and the few things the person fills in. */
function buildFromKit(i: PromoInputs, brand: string, kit: PromoKit): PromoCampaign {
  const offer = offerText(i) || (i.offerType === 'percent' ? '[X% OFF]' : '[$X OFF]')
  const end = niceDateYear(i.deadline)
  const begin = niceDateYear(i.start)
  const endsBase = end ? (begin ? `Offer runs ${begin} to ${end}.` : `Offer ends ${end}.`) : 'Offer ends [DATE].'
  const times = i.times.trim()
  const area = i.area.trim()
  const common = {
    preheader: `${offer}. ${endsBase}`,
    offerValue: offer,
    limitedLabel: 'LIMITED-TIME OFFER',
    // The photos supplied are for air conditioning, so other trades send without a photo until they have their own
    heroImage: '',
    heroImageAlt: '',
    includedHeading: 'What’s included?',
    endsText: times ? `${endsBase} We are available ${times}.` : endsBase,
    footerTagline: area ? `Your local ${kit.tag} in ${area}` : `Your local ${kit.tag}`,
  }
  const licensed = { icon: 'shield' as const, label: kit.lic }
  const reliable = { icon: 'people' as const, label: 'Reliable service' }
  const satisfaction = { icon: 'thumbs' as const, label: 'Satisfaction guaranteed' }

  if (i.kind === 'installation' && kit.inst) {
    return {
      ...common,
      subject: `Thinking about a ${kit.inst}?`,
      badge: 'NEW INSTALL OFFER',
      offerLine: `On your ${kit.inst}`,
      headline: `A ${kit.inst},\ndone properly.`,
      intro: `${brand} will help you choose the right option, then do the ${kit.work} neatly and check it before we leave.`,
      buttonText: 'GET YOUR INSTALL QUOTE',
      whyHeading: 'Why choose a professional install?',
      whyIntro: 'The right product, fitted correctly the first time, saves hassle and money later.',
      benefits: [
        { icon: 'wrench', title: 'Done properly', text: 'Fitted by people who do this every day.' },
        { icon: 'clipboard', title: 'Right for you', text: 'Matched to your home and budget.' },
        { icon: 'coins', title: 'Clear pricing', text: 'Know the cost before we start.' },
      ],
      includedIntro: 'A complete job, from advice to the final walkthrough.',
      included: ['Free advice and measure-up', 'Professional installation', 'Testing and walkthrough', 'Tidy site when we finish'],
      trust: [licensed, { icon: 'wrench', label: 'Quality workmanship' }, satisfaction],
    }
  }

  if (i.kind === 'quote') {
    return {
      ...common,
      subject: `Get a free quote for your ${kit.work}`,
      badge: 'FREE QUOTE',
      offerLine: 'No obligation',
      headline: `Get a clear price\nfor your ${kit.work}.`,
      intro: `Tell ${brand} what you have in mind and we will send a straightforward quote, with no pressure and no surprises.`,
      buttonText: 'REQUEST A FREE QUOTE',
      whyHeading: 'How your free quote works',
      whyIntro: 'Three simple steps, and you stay in control the whole way.',
      benefits: [
        { icon: 'clipboard', title: 'Tell us what you need', text: 'A quick call or reply is all it takes.' },
        { icon: 'home', title: 'We take a look', text: 'We check the job and talk through options.' },
        { icon: 'coins', title: 'Clear written price', text: 'Know the cost before you decide.' },
      ],
      includedIntro: 'Everything you need to make a confident decision.',
      included: ['Friendly visit or call', 'Advice on the best option', 'Clear written quote', 'No pressure, no obligation'],
      trust: [licensed, reliable, satisfaction],
    }
  }

  if (i.kind === 'repair') {
    return {
      ...common,
      subject: `Need a ${kit.rep}? We can help`,
      badge: 'REPAIR SPECIAL',
      offerLine: `Off your ${kit.rep}`,
      headline: kit.repHead,
      intro: `If something is not right, ${brand} will find the cause and explain your options and the price before any work begins.`,
      buttonText: 'BOOK A REPAIR',
      whyHeading: 'Why fix it early?',
      whyIntro: 'Small problems tend to grow. A quick look now can save a lot of hassle later.',
      benefits: [
        { icon: 'wrench', title: 'Find the cause', text: 'We diagnose it properly the first time.' },
        { icon: 'clock', title: 'Quicker fix', text: 'Get back to normal sooner.' },
        { icon: 'coins', title: 'Avoid bigger bills', text: 'Catch problems before they get costly.' },
      ],
      includedIntro: 'A straightforward repair with no surprises.',
      included: ['Full diagnosis', 'Clear explanation and price before work', 'Repair by qualified people', 'Tested when finished'],
      trust: [licensed, { icon: 'clock', label: 'Prompt service' }, satisfaction],
    }
  }

  return {
    ...common,
    subject: `Book your ${kit.svc}`,
    badge: seasonBadge(kit.season),
    offerLine: `Your ${kit.svc}`,
    headline: kit.head,
    intro: `Keep your ${kit.thing} in top shape with a professional ${kit.svc} from ${brand}. Book a time that suits you.`,
    buttonText: 'BOOK YOUR SERVICE',
    whyHeading: `Why book a ${kit.svc}?`,
    whyIntro: `Regular care catches small problems early, so everything keeps working when you need it most.`,
    benefits: kit.benefits,
    includedIntro: `What your ${kit.svc} covers.`,
    included: kit.checks,
    trust: [licensed, reliable, satisfaction],
  }
}
