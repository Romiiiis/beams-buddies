import { SAMPLE_PROMO_EMAIL, type PromoEmailContent } from '@/lib/promo-email'

/** The kinds of promotion a business can send. Each one starts from its own wording and imagery. */
export type PromoKind = 'service' | 'installation' | 'quote' | 'repair'

export const PROMO_KINDS: { id: PromoKind; label: string; blurb: string; offerHint: string; timesHint: string }[] = [
  { id: 'service', label: 'Service', blurb: 'Seasonal tune-up or yearly service', offerHint: '15% OFF', timesHint: 'Mon to Fri, 7am to 5pm' },
  { id: 'installation', label: 'Installation', blurb: 'New split, ducted or multi-head system', offerHint: '$300 OFF', timesHint: 'Installs booked from next week' },
  { id: 'quote', label: 'Free quote', blurb: 'Invite people to ask for a price', offerHint: 'FREE ON-SITE QUOTE', timesHint: 'Visits Mon to Sat' },
  { id: 'repair', label: 'Repair', blurb: 'Fast help when a system stops working', offerHint: '$50 OFF REPAIRS', timesHint: 'Same-day call-outs, 7am to 5pm' },
]

export type PromoSystem = 'any' | 'split' | 'ducted' | 'multi'

export const PROMO_SYSTEMS: { id: PromoSystem; label: string; noun: string }[] = [
  { id: 'any', label: 'Any system', noun: 'air conditioning' },
  { id: 'split', label: 'Split system', noun: 'split system' },
  { id: 'ducted', label: 'Ducted', noun: 'ducted system' },
  { id: 'multi', label: 'Multi-head', noun: 'multi-head system' },
]

/** What the person types in. Everything else in the email is filled from these. */
export type PromoInputs = {
  kind: PromoKind
  system: PromoSystem
  offer: string // e.g. "15% OFF" or "$100 OFF"
  start: string // optional first day, as YYYY-MM-DD from the date picker
  deadline: string // last day, as YYYY-MM-DD from the date picker
  area: string // e.g. "Sydney and Wollongong"
  times: string // optional, e.g. "Mon to Fri, 7am to 5pm"
}

export const DEFAULT_PROMO_INPUTS: PromoInputs = { kind: 'service', system: 'any', offer: '', start: '', deadline: '', area: '', times: '' }

const upper = (s: string) => s.toUpperCase()
const ISO = /^\d{4}-\d{2}-\d{2}$/
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-12-30" as "30 December". Anything that is not a picked date reads as empty. */
export const niceDate = (iso: string) => (ISO.test(iso) ? `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : '')

const IMAGES = {
  hero: { src: '/promo/avalanche-tech-hero.jpg', alt: 'An air conditioning technician at work on an outdoor unit' },
  detail: { src: '/promo/avalanche-service-detail.jpg', alt: 'A technician checking a wall-mounted air conditioning unit' },
  living: { src: '/promo/cool-living-room.jpg', alt: 'A cool, comfortable living room' },
  filter: { src: '/promo/filter-cleaning.jpg', alt: 'A technician cleaning an air conditioner filter' },
}

/** Builds the whole email from the type and the few things the person fills in. */
function buildBase(i: PromoInputs): PromoEmailContent {
  const sys = PROMO_SYSTEMS.find(s => s.id === i.system) || PROMO_SYSTEMS[0]
  const noun = sys.noun
  const offer = i.offer.trim() || '[X% OFF]'
  const end = niceDate(i.deadline)
  const begin = niceDate(i.start)
  const by = end ? (begin ? `between ${begin} and ${end}` : `by ${end}`) : 'by [DATE]'
  const where = i.area.trim() ? `Proudly serving ${i.area.trim()}.` : 'Local, professional service you can rely on.'
  const base = { ...SAMPLE_PROMO_EMAIL }
  const sec = (idx: number) => ({ ...SAMPLE_PROMO_EMAIL.sections[idx] })

  if (i.kind === 'installation') {
    return {
      ...base,
      subject: i.system === 'any' ? 'Upgrade your comfort with a new air conditioner' : `Thinking about a new ${noun}?`,
      preheader: `${offer} a new ${noun} ${by}.`,
      eyebrow: 'NEW INSTALLATION OFFER',
      headline: i.system === 'any' ? 'READY FOR A NEW A/C?' : upper(`Ready for a new ${noun}?`),
      intro: `Enjoy cool summers and warm winters with a professionally installed ${noun}. We help you choose the right size and brand, then install it properly.`,
      offerValue: offer,
      offerDetails: `on a new ${noun} installation ${by}`,
      heroImage: IMAGES.living.src, heroImageAlt: IMAGES.living.alt,
      primaryButtonText: 'GET YOUR INSTALL QUOTE',
      sections: [
        { ...sec(0), kicker: 'WHAT YOU GET', headline: 'THE RIGHT SYSTEM, INSTALLED PROPERLY.', body: `We recommend the right size ${noun} for your home, install it neatly, and explain how to get the most from it before we leave.`, image: IMAGES.hero.src, imageAlt: IMAGES.hero.alt, buttonText: 'ASK ABOUT INSTALLATION' },
        { ...sec(1), kicker: 'LOCAL AND TRUSTED', headline: 'ADVICE YOU CAN TRUST.', body: `${where} Ask us for a no-pressure on-site visit and a clear written price.`, buttonText: 'GET IN TOUCH' },
      ],
      closingHeadline: 'LET’S FIND THE RIGHT SYSTEM FOR YOUR HOME.',
      closing: 'Reply to this email or call our team and we will arrange a time to talk through your options.',
    }
  }

  if (i.kind === 'quote') {
    return {
      ...base,
      subject: `Get a free quote for your ${noun}`,
      preheader: `Ask for a clear, no-obligation price ${by}.`,
      eyebrow: 'FREE QUOTE',
      headline: 'WANT A CLEAR PRICE?',
      intro: `Tell us what you have in mind and we will send a straightforward quote for your ${noun}, with no pressure and no surprises.`,
      offerValue: offer,
      offerDetails: `when you request a quote ${by}`,
      heroImage: IMAGES.detail.src, heroImageAlt: IMAGES.detail.alt,
      primaryButtonText: 'REQUEST A FREE QUOTE',
      sections: [
        { ...sec(0), kicker: 'HOW IT WORKS', headline: 'ASK. WE LOOK. YOU DECIDE.', body: 'Reply with a few details about your home, or let us pop out for a quick look. You get a clear written quote and time to decide.', image: undefined, imageAlt: '', buttonText: 'REQUEST A QUOTE' },
        { ...sec(1), kicker: 'NO OBLIGATION', headline: 'A QUOTE IS ALWAYS FREE.', body: `${where} Ask us anything about brands, sizes and running costs.`, buttonText: 'GET IN TOUCH' },
      ],
      closingHeadline: 'LET’S GET YOU A PRICE.',
      closing: 'Reply to this email or call our team and we will get your quote started.',
    }
  }

  if (i.kind === 'repair') {
    return {
      ...base,
      subject: 'Air conditioner not working? We can help',
      preheader: `Fast, friendly repairs. ${offer} ${by}.`,
      eyebrow: 'REPAIRS AND FAULTS',
      headline: 'A/C NOT KEEPING UP?',
      intro: 'If your system is noisy, weak or has stopped working, our technicians can find the fault and explain your options before any work begins.',
      offerValue: offer,
      offerDetails: `on repairs when you book ${by}`,
      heroImage: IMAGES.hero.src, heroImageAlt: IMAGES.hero.alt,
      primaryButtonText: 'BOOK A REPAIR',
      sections: [
        { ...sec(0), kicker: 'WHAT WE DO', headline: 'FIND THE FAULT. FIX IT RIGHT.', body: 'We diagnose the problem, tell you what we found and what it will cost, and only carry out the work once you are happy.', image: IMAGES.detail.src, imageAlt: IMAGES.detail.alt, buttonText: 'BOOK A REPAIR' },
        { ...sec(1), kicker: 'LOCAL, FAST', headline: 'BACK TO COMFORTABLE.', body: `${where} Call us and we will find the earliest time to help.`, buttonText: 'CALL US' },
      ],
      closingHeadline: 'LET’S GET YOUR A/C WORKING AGAIN.',
      closing: 'Reply to this email or call our team and we will book a time to look at it.',
    }
  }

  // Service is the starting design
  return {
    ...base,
    subject: i.system === 'any' ? SAMPLE_PROMO_EMAIL.subject : `Keep your ${noun} running at its best`,
    preheader: `Book your service ${by} and get ${offer}.`,
    headline: i.system === 'any' ? SAMPLE_PROMO_EMAIL.headline : upper(`Is your ${noun} ready?`),
    offerValue: offer,
    offerDetails: `when you book your service ${by}`,
    primaryButtonText: 'BOOK YOUR SERVICE',
    sections: [
      { ...sec(0), buttonText: 'ASK ABOUT A SERVICE' },
      { ...sec(1), body: `${where} Book with your local team for clear advice and professional care.` },
    ],
  }
}

export function buildPromo(i: PromoInputs): PromoEmailContent {
  const c = buildBase(i)
  const times = i.times.trim()
  return times ? { ...c, closing: `${c.closing} We are available ${times}.` } : c
}

/** The two details a person must confirm before anything is sent. Everything else is filled in for them. */
export const promoNeedsConfirm = (i: PromoInputs) => ({ offer: !i.offer.trim(), deadline: !niceDate(i.deadline) })
