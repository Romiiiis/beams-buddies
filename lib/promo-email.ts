import type { EmailSender } from '@/lib/email-theme'
import { APP_URL } from '@/lib/brand'

/** The reusable, image-led campaign content behind Jobuls's promotional email style. */
export type PromoEmailSection = {
  kicker: string
  headline: string
  body: string
  image?: string
  imageAlt?: string
  background: string
  foreground: string
  buttonText?: string
  buttonHref?: string
}

export type PromoEmailContent = {
  subject: string
  preheader: string
  eyebrow: string
  headline: string
  intro: string
  offerValue: string
  offerDetails: string
  heroImage: string
  heroImageAlt: string
  primaryButtonText: string
  primaryButtonHref: string
  sections: PromoEmailSection[]
  closingHeadline: string
  closing: string
  preferencesUrl?: string
}

export const PROMO_STYLE_NAME = 'Cool blue HVAC'

export const SAMPLE_PROMO_EMAIL: PromoEmailContent = {
  subject: 'A cooler home starts with a summer tune-up',
  preheader: 'Book your seasonal air conditioning service before the summer rush.',
  eyebrow: 'SUMMER SERVICE OFFER',
  headline: 'IS YOUR A/C SUMMER-READY?',
  intro: 'Get ahead of the first heatwave. Book a professional tune-up and feel confident your system is ready for the warmer months.',
  offerValue: '[X% OFF]',
  offerDetails: 'when you book your summer tune-up by [DATE]',
  heroImage: '/promo/avalanche-tech-hero.jpg',
  heroImageAlt: 'An air conditioning technician servicing an outdoor condenser before summer',
  primaryButtonText: 'BOOK YOUR SUMMER TUNE-UP',
  primaryButtonHref: 'tel:',
  sections: [
    {
      kicker: 'WHAT YOUR TUNE-UP COVERS',
      headline: 'A LITTLE PREP. A LOT MORE COMFORT.',
      body: 'We check airflow, filters, coils and key system components, then let you know what we find before any extra work is done.',
      image: '/promo/avalanche-service-detail.jpg',
      imageAlt: 'A technician checking a wall-mounted air conditioning unit with diagnostic equipment',
      background: '#E8F2F7',
      foreground: '#123C53',
      buttonText: 'ASK ABOUT A TUNE-UP',
      buttonHref: 'tel:',
    },
    {
      kicker: 'LOCAL, PROFESSIONAL SERVICE',
      headline: 'READY BEFORE THE HEAT ARRIVES.',
      body: 'Book with your local air conditioning team and get clear advice, professional care and a home that is ready for summer.',
      background: '#F3F7F9',
      foreground: '#123C53',
      buttonText: 'GET IN TOUCH',
      buttonHref: 'tel:',
    },
  ],
  closingHeadline: 'LET’S GET YOUR HOME SUMMER-READY.',
  closing: 'Reply to this email or call our team to book your tune-up. We will confirm your appointment and explain the service before we begin.',
}

const esc = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const FONT = "Arial, Helvetica, sans-serif"
const NAVY = '#123C53'
const BLUE = '#167FA3'
const ICE = '#E8F2F7'
const PALE = '#FFFFFF'
const INK = '#183448'
const MUTED = '#526878'
const PROMO_ASSETS = new Set([
  '/promo/cool-living-room.jpg',
  '/promo/filter-cleaning.jpg',
  '/promo/avalanche-tech-hero.jpg',
  '/promo/avalanche-service-detail.jpg',
])

function imageUrl(path: string, assetOrigin: string) {
  const safePath = PROMO_ASSETS.has(path) ? path : '/promo/cool-living-room.jpg'
  return assetOrigin ? `${assetOrigin.replace(/\/$/, '')}${safePath}` : safePath
}

function businessImageUrl(path: string, businessId: string, supabaseOrigin: string) {
  try {
    const value = new URL(path)
    const base = new URL(supabaseOrigin)
    const prefix = `/storage/v1/object/public/business-logos/${businessId}/promo/`
    const filename = value.pathname.slice(prefix.length)
    if (value.origin === base.origin && businessId && value.pathname.startsWith(prefix) && /^[A-Za-z0-9._-]{1,180}$/.test(filename)) return value.toString()
  } catch {
    // Non-URL paths are validated against the built-in assets below.
  }
  return ''
}

function safeImage(path: unknown, businessId: string, supabaseOrigin: string) {
  const value = typeof path === 'string' ? path.trim() : ''
  return PROMO_ASSETS.has(value) || businessImageUrl(value, businessId, supabaseOrigin) ? value : ''
}

function safeText(value: unknown, max: number) {
  if (typeof value !== 'string') return null
  const clean = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
  return clean.length <= max ? clean : null
}

function safeCampaignHref(value: unknown) {
  if (typeof value !== 'string') return null
  const href = value.trim()
  return href.length <= 500 && (href === 'tel:' || href === '#' || /^https:\/\//i.test(href) || /^mailto:[^\s<>]+$/i.test(href)) ? href : null
}

/** Validate and normalize campaign data before it is stored or rendered. */
export function sanitizePromoEmailContent(value: unknown, businessId: string, supabaseOrigin: string): PromoEmailContent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  const subject = safeText(input.subject, 150)
  const preheader = safeText(input.preheader, 180)
  const eyebrow = safeText(input.eyebrow, 90)
  const headline = safeText(input.headline, 120)
  const intro = safeText(input.intro, 1200)
  const offerValue = safeText(input.offerValue ?? '', 60)
  const offerDetails = safeText(input.offerDetails ?? '', 240)
  const heroImage = safeImage(input.heroImage, businessId, supabaseOrigin)
  const heroImageAlt = safeText(input.heroImageAlt, 180)
  const primaryButtonText = safeText(input.primaryButtonText, 40)
  const primaryButtonHref = safeCampaignHref(input.primaryButtonHref)
  const closingHeadline = safeText(input.closingHeadline, 120)
  const closing = safeText(input.closing, 800)
  const preferencesUrl = input.preferencesUrl === undefined || input.preferencesUrl === '' ? '' : safeCampaignHref(input.preferencesUrl)
  if ([subject, preheader, eyebrow, headline, intro, offerValue, offerDetails, heroImageAlt, primaryButtonText, primaryButtonHref, closingHeadline, closing].some(item => item === null) || !subject || !headline || !primaryButtonText || !heroImage || preferencesUrl === null) return null
  if (!Array.isArray(input.sections) || input.sections.length > 3) return null

  const sections: PromoEmailSection[] = []
  for (const item of input.sections) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const section = item as Record<string, unknown>
    const kicker = safeText(section.kicker, 90)
    const sectionHeadline = safeText(section.headline, 120)
    const body = safeText(section.body, 1200)
    const imageAlt = safeText(section.imageAlt ?? '', 180)
    const background = safeText(section.background, 7)
    const foreground = safeText(section.foreground, 7)
    const buttonText = section.buttonText === undefined || section.buttonText === '' ? '' : safeText(section.buttonText, 40)
    const buttonHref = section.buttonHref === undefined || section.buttonHref === '' ? '' : safeCampaignHref(section.buttonHref)
    const image = section.image === undefined || section.image === '' ? '' : safeImage(section.image, businessId, supabaseOrigin)
    if ([kicker, sectionHeadline, body, imageAlt, background, foreground, buttonText, buttonHref].some(field => field === null) || (section.image && !image)) return null
    if (background && !/^#[\da-f]{6}$/i.test(background)) return null
    if (foreground && !/^#[\da-f]{6}$/i.test(foreground)) return null
    if (Boolean(buttonText) !== Boolean(buttonHref)) return null
    sections.push({
      kicker: kicker!, headline: sectionHeadline!, body: body!,
      ...(image ? { image } : {}), imageAlt: imageAlt!,
      background: sections.length % 2 === 0 ? ICE : '#FFFFFF', foreground: NAVY,
      ...(buttonText ? { buttonText: buttonText!, buttonHref: buttonHref! } : {}),
    })
  }

  return {
    subject: subject!, preheader: preheader!, eyebrow: eyebrow!, headline: headline!, intro: intro!,
    offerValue: offerValue!, offerDetails: offerDetails!,
    heroImage, heroImageAlt: heroImageAlt!, primaryButtonText: primaryButtonText!, primaryButtonHref: primaryButtonHref!,
    sections, closingHeadline: closingHeadline!, closing: closing!, ...(preferencesUrl ? { preferencesUrl } : {}),
  }
}

/** Campaign offer placeholders are useful while drafting, but must be filled before sending. */
export function hasPromoOfferPlaceholder(content: PromoEmailContent) {
  return /\[[^\]]{1,40}\]/.test(content.offerValue) || /\[[^\]]{1,40}\]/.test(content.offerDetails)
}

export function renderPromoText(content: PromoEmailContent, sender: EmailSender) {
  const plainHref = (href: string) => {
    if (href !== 'tel:') return href
    const phone = String(sender.phone || '').replace(/[^\d+]/g, '')
    return /^\+?\d{6,15}$/.test(phone) ? 'tel:' + phone : sender.email ? 'mailto:' + sender.email : '#'
  }
  const lines = [
    content.eyebrow,
    content.headline,
    content.intro,
    ...(content.offerValue ? [content.offerValue] : []),
    ...(content.offerDetails ? [content.offerDetails] : []),
    content.primaryButtonText + ': ' + plainHref(content.primaryButtonHref),
    ...content.sections.flatMap(section => [section.kicker, section.headline, section.body, ...(section.buttonText ? [section.buttonText + ': ' + plainHref(section.buttonHref || '#')] : [])]),
    content.closingHeadline,
    content.closing,
    sender.name || 'Your local team',
    sender.phone || '',
    sender.email || '',
    content.preferencesUrl ? `To stop receiving promotional emails: ${content.preferencesUrl}` : 'To update your email preferences, reply to this email or contact us.',
  ]
  return lines.filter(Boolean).join('\n\n')
}

function button(text: string, href: string, background: string, foreground: string) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td align="center" bgcolor="${background}" style="border-radius:24px;"><a href="${esc(href || '#')}" style="display:inline-block;padding:13px 22px;color:${foreground};font-family:${FONT};font-size:13px;font-weight:bold;letter-spacing:.04em;text-decoration:none;border-radius:24px;">${esc(text)}</a></td></tr></table>`
}

function safeColor(value: string, fallback: string) {
  return /^#[\da-f]{6}$/i.test(value) ? value : fallback
}

function safeHref(value: string, sender: EmailSender) {
  const href = String(value || '').trim()
  if (href === 'tel:') {
    const phone = String(sender.phone || '').replace(/[^\d+]/g, '')
    if (/^\+?\d{6,15}$/.test(phone)) return `tel:${phone}`
    return sender.email ? `mailto:${sender.email}` : '#'
  }
  if (/^https:\/\//i.test(href) || /^mailto:[^\s<>]+$/i.test(href) || /^tel:\+?\d{6,15}$/i.test(href) || /^\/(?!\/)/.test(href) || href === '#') return href
  return '#'
}

function sectionBlock(section: PromoEmailSection, index: number, assetOrigin: string, sender: EmailSender, businessId: string, supabaseOrigin: string) {
  const background = safeColor(section.background, ICE)
  const foreground = safeColor(section.foreground, INK)
  const image = section.image
    ? `<tr><td style="padding:0;"><img src="${esc(PROMO_ASSETS.has(section.image) ? imageUrl(section.image, assetOrigin) : businessImageUrl(section.image, businessId, supabaseOrigin))}" width="640" alt="${esc(section.imageAlt || '')}" style="display:block;width:100%;max-width:640px;height:auto;border:0;"></td></tr>`
    : ''
  const cta = section.buttonText && section.buttonHref
    ? `<tr><td align="center" bgcolor="${background}" style="padding:2px 20px 28px;background:${background};">${button(section.buttonText, safeHref(section.buttonHref, sender), BLUE, '#FFFFFF')}</td></tr>`
    : ''
  return `<tr><td bgcolor="${background}" style="background:${background};padding:25px 25px 7px;text-align:center;font-family:${FONT};color:${foreground};">
    <div style="font-size:10px;line-height:16px;font-weight:bold;letter-spacing:.13em;">${esc(section.kicker)}</div>
    <div style="padding-top:7px;font-size:23px;line-height:27px;font-weight:900;letter-spacing:-.04em;">${esc(section.headline)}</div>
    <div style="padding:9px 7px 18px;font-size:13px;line-height:20px;">${esc(section.body)}</div>
  </td></tr>
  ${image}
  ${cta}
  ${index < 1 ? `<tr><td bgcolor="#DCE8EE" height="10" style="height:10px;background:#DCE8EE;font-size:0;line-height:0;">&nbsp;</td></tr>` : ''}`
}

/** Render the email-safe promotional campaign. */
export function renderPromoEmail(content: PromoEmailContent, sender: EmailSender, assetOrigin = APP_URL, businessId = '', supabaseOrigin = '') {
  const brand = sender.name || 'Your local air conditioning team'
  const initials = brand.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'HV'
  const brandMark = sender.logoUrl
    ? `<img src="${esc(sender.logoUrl)}" alt="${esc(brand)} logo" style="display:block;max-width:38px;max-height:38px;width:auto;height:auto;border:0;margin:0 auto;">`
    : `<span style="font-family:${FONT};font-size:15px;line-height:20px;font-weight:800;color:${NAVY};">${esc(initials)}</span>`
  const brandHeader = `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="left"><tr><td width="52" height="52" align="center" valign="middle" bgcolor="#D9EDF5" style="width:52px;height:52px;background:#D9EDF5;border-radius:50%;">${brandMark}</td><td align="left" valign="middle" style="padding-left:13px;font-family:${FONT};"><div style="font-size:17px;line-height:22px;font-weight:800;letter-spacing:-.02em;color:#FFFFFF;">${esc(brand)}</div><div style="padding-top:4px;font-size:11px;line-height:14px;color:#C8E2ED;">Heating &middot; cooling &middot; service</div></td></tr></table>`
  const primaryHref = safeHref(content.primaryButtonHref, sender)
  const sections = content.sections.map((section, index) => sectionBlock(section, index, assetOrigin, sender, businessId, supabaseOrigin)).join('')
  const footerContact = [sender.phone, sender.email].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ')
  const preferencesHref = content.preferencesUrl ? safeHref(content.preferencesUrl, sender) : '#'
  const preference = content.preferencesUrl && preferencesHref !== '#'
    ? `To stop receiving promotional emails, <a href="${esc(preferencesHref)}" style="color:#46556A;text-decoration:underline;">manage your preferences</a>.`
    : 'To update your email preferences, reply to this email or contact us.'
  const heroSource = PROMO_ASSETS.has(content.heroImage) ? imageUrl(content.heroImage, assetOrigin) : businessImageUrl(content.heroImage, businessId, supabaseOrigin)
  const hero = `<img src="${esc(heroSource)}" width="640" alt="${esc(content.heroImageAlt)}" style="display:block;width:100%;max-width:640px;height:auto;border:0;">`
  const offer = content.offerValue || content.offerDetails
    ? `<tr><td bgcolor="#FFFFFF" align="center" style="padding:24px 22px 23px;background:#FFFFFF;font-family:${FONT};color:${NAVY};">
        <div style="font-size:10px;line-height:15px;font-weight:bold;letter-spacing:.16em;color:${BLUE};">A SEASONAL OFFER FOR YOUR HOME</div>
        ${content.offerValue ? `<div style="padding-top:5px;font-size:38px;line-height:42px;font-weight:900;letter-spacing:-.055em;color:${NAVY};">${esc(content.offerValue)}</div>` : ''}
        ${content.offerDetails ? `<div style="padding-top:5px;font-size:15px;line-height:21px;font-weight:700;color:${INK};">${esc(content.offerDetails)}</div>` : ''}
      </td></tr>`
    : ''
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${esc(content.subject)}</title></head>
  <body style="margin:0;padding:0;background:${PALE};-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(content.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${PALE}" style="background:${PALE};border-collapse:collapse;">
      <tr><td align="center" style="padding:0;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${NAVY}" style="width:100%;max-width:640px;background:${NAVY};border-collapse:collapse;">
          <tr><td align="left" bgcolor="${NAVY}" style="padding:15px 22px 13px;background:${NAVY};">${brandHeader}</td></tr>
          <tr><td align="center" bgcolor="${NAVY}" style="padding:20px 20px 17px;background:${NAVY};font-family:${FONT};color:#FFFFFF;">
            <div style="font-size:10px;line-height:15px;font-weight:bold;letter-spacing:.16em;text-transform:uppercase;color:#C8E2ED;">${esc(content.eyebrow)}</div>
            <div style="padding:9px 0 0;font-size:31px;line-height:32px;font-weight:900;letter-spacing:-.05em;">${esc(content.headline)}</div>
          </td></tr>
          <tr><td bgcolor="${ICE}" align="center" style="padding:19px 25px 16px;background:${ICE};font-family:${FONT};color:${INK};">
            <div style="font-size:14px;line-height:21px;font-weight:600;">${esc(content.intro)}</div>
          </td></tr>
          <tr><td style="padding:0;">${hero}</td></tr>
          ${offer}
          <tr><td bgcolor="${ICE}" align="center" style="padding:18px 20px 23px;background:${ICE};">${button(content.primaryButtonText, primaryHref, BLUE, '#FFFFFF')}</td></tr>
          ${sections}
          <tr><td bgcolor="${NAVY}" align="center" style="padding:27px 24px 10px;background:${NAVY};font-family:${FONT};color:#FFFFFF;">
            <div style="font-size:21px;line-height:25px;font-weight:900;letter-spacing:-.035em;">${esc(content.closingHeadline)}</div>
            <div style="padding:9px 3px 18px;font-size:13px;line-height:20px;color:#E1EEF4;">${esc(content.closing)}</div>
          </td></tr>
          <tr><td bgcolor="${NAVY}" align="center" style="padding:0 20px 27px;background:${NAVY};">${button(content.primaryButtonText, primaryHref, BLUE, '#FFFFFF')}</td></tr>
          <tr><td bgcolor="#FFFFFF" align="center" style="padding:18px 20px 21px;background:#FFFFFF;font-family:${FONT};color:${MUTED};">
            <div style="font-size:12px;line-height:18px;font-weight:bold;color:${INK};">${esc(brand)}</div>
            ${footerContact ? `<div style="padding-top:3px;font-size:11px;line-height:17px;">${footerContact}</div>` : ''}
            <div style="padding-top:9px;font-size:10px;line-height:16px;">You received this seasonal update because you are a customer of ${esc(brand)}. ${preference}</div>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body></html>`
}
