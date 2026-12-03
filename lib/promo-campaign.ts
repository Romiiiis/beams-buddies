import type { EmailSender } from '@/lib/email-theme'

/**
 * The base promotional email: ticket-style offer banner, headline, hero photo, three benefits, a "what's included"
 * list, a trust strip and a blue footer. Every word is data, so each promotion type only changes the content.
 */
export type PromoIcon = 'snowflake' | 'coins' | 'calendar' | 'shield' | 'people' | 'thumbs' | 'check' | 'wrench' | 'clipboard' | 'home' | 'clock'
export const PROMO_ICONS: PromoIcon[] = ['snowflake', 'coins', 'calendar', 'shield', 'people', 'thumbs', 'check', 'wrench', 'clipboard', 'home', 'clock']

export type PromoBenefit = { icon: PromoIcon; title: string; text: string }
export type PromoTrust = { icon: PromoIcon; label: string }

export type PromoCampaign = {
  subject: string
  preheader: string
  badge: string // "SUMMER SPECIAL"
  offerValue: string // "$50 OFF"
  offerLine: string // "Your summer AC tune-up"
  limitedLabel: string // "LIMITED-TIME OFFER"
  headline: string
  intro: string
  buttonText: string
  heroImage: string
  heroImageAlt: string
  whyHeading: string
  whyIntro: string
  benefits: PromoBenefit[]
  includedHeading: string
  includedIntro: string
  included: string[]
  trust: PromoTrust[]
  endsText: string // "Offer ends 31 January 2027."
  footerTagline: string
}

export const PROMO_HERO_ASSETS = new Set([
  '/promo/hero-scene.jpg',
  '/promo/hero-living-room.jpg',
  '/promo/cool-living-room.jpg',
  '/promo/filter-cleaning.jpg',
  '/promo/avalanche-tech-hero.jpg',
  '/promo/avalanche-service-detail.jpg',
])

const BLUE = '#0172B9'
const NAVY = '#0B1B3A'
const INK = '#1F2937'
const MUTED = '#475569'
const PALE = '#F3F6F9'
const LINE = '#B4BEC8'
const FONT = 'Arial, Helvetica, sans-serif'

const esc = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const clean = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim()
  return clean.length <= max ? clean : null
}

/** Check campaign data from the page before it is rendered or sent. Returns null if anything is out of bounds. */
export function sanitizePromoCampaign(value: unknown): PromoCampaign | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  const f = {
    subject: text(v.subject, 150), preheader: text(v.preheader, 180), badge: text(v.badge, 40), offerValue: text(v.offerValue, 60),
    offerLine: text(v.offerLine, 90), limitedLabel: text(v.limitedLabel, 40), headline: text(v.headline, 120), intro: text(v.intro, 600),
    buttonText: text(v.buttonText, 40), heroImageAlt: text(v.heroImageAlt, 180), whyHeading: text(v.whyHeading, 90), whyIntro: text(v.whyIntro, 400),
    includedHeading: text(v.includedHeading, 90), includedIntro: text(v.includedIntro, 300), endsText: text(v.endsText, 120), footerTagline: text(v.footerTagline, 90),
  }
  if (Object.values(f).some(x => x === null) || !f.subject || !f.headline || !f.buttonText) return null
  const heroImage = typeof v.heroImage === 'string' && PROMO_HERO_ASSETS.has(v.heroImage) ? v.heroImage : ''
  if (!heroImage) return null
  if (!Array.isArray(v.benefits) || v.benefits.length > 3 || !Array.isArray(v.included) || v.included.length > 6 || !Array.isArray(v.trust) || v.trust.length > 3) return null
  const benefits: PromoBenefit[] = []
  for (const b of v.benefits as Record<string, unknown>[]) {
    const title = text(b?.title, 60); const body = text(b?.text, 160)
    if (title === null || body === null || !PROMO_ICONS.includes(b?.icon as PromoIcon)) return null
    benefits.push({ icon: b.icon as PromoIcon, title, text: body })
  }
  const included: string[] = []
  for (const item of v.included as unknown[]) { const t = text(item, 100); if (t === null) return null; if (t) included.push(t) }
  const trust: PromoTrust[] = []
  for (const t of v.trust as Record<string, unknown>[]) {
    const label = text(t?.label, 50)
    if (label === null || !PROMO_ICONS.includes(t?.icon as PromoIcon)) return null
    trust.push({ icon: t.icon as PromoIcon, label })
  }
  return { ...(f as Record<string, string>), heroImage, benefits, included, trust } as PromoCampaign
}

/** Bracketed placeholders (for the offer or the end date) must be replaced before anything is sent. */
export const hasCampaignPlaceholder = (c: PromoCampaign) => /\[[^\]]{1,40}\]/.test(`${c.offerValue} ${c.endsText}`)

function phoneHref(sender: EmailSender) {
  const phone = String(sender.phone || '').replace(/[^\d+]/g, '')
  return /^\+?\d{6,15}$/.test(phone) ? 'tel:' + phone : sender.email ? 'mailto:' + sender.email : '#'
}

export type PromoRenderOptions = { assetOrigin?: string; unsubscribeUrl?: string }

const asset = (path: string, origin: string) => (origin ? origin.replace(/\/$/, '') : '') + path
const icon = (name: PromoIcon, size: number, origin: string) => `<img src="${esc(asset(`/promo/icons/${name}.png`, origin))}" width="${size}" height="${size}" alt="" style="display:block;margin:0 auto;border:0;width:${size}px;height:${size}px;">`

function button(label: string, href: string) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="width:100%;max-width:310px;"><tr><td align="center" bgcolor="${BLUE}" style="background:${BLUE};border-radius:2px;"><a href="${esc(href)}" style="display:block;padding:12px 14px;color:#FFFFFF;font-family:${FONT};font-size:19px;line-height:20px;font-weight:bold;text-decoration:none;">${esc(label)} &nbsp;&rarr;</a></td></tr></table>`
}

function ruledHeading(label: string) {
  const rule = `<div style="border-top:2px solid ${LINE};font-size:0;line-height:0;">&nbsp;</div>`
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
    <td valign="middle" width="18%" style="width:18%;padding-right:12px;">${rule}</td>
    <td valign="middle" align="center" class="rh" style="font-family:${FONT};font-size:29px;line-height:34px;font-weight:900;letter-spacing:-.02em;color:${NAVY};white-space:nowrap;">${esc(label)}</td>
    <td valign="middle" width="18%" style="width:18%;padding-left:12px;">${rule}</td>
  </tr></table>`
}

/** Render the promotional email as email-safe HTML. */
export function renderPromoCampaign(c: PromoCampaign, sender: EmailSender, opts: PromoRenderOptions = {}) {
  const origin = opts.assetOrigin ?? 'https://jobyra.app'
  const brand = sender.name || 'Your local air conditioning team'
  const href = phoneHref(sender)
  const logo = sender.logoUrl
    ? `<img src="${esc(sender.logoUrl)}" alt="${esc(brand)}" style="display:block;margin:0 auto;max-width:240px;max-height:84px;width:auto;height:auto;border:0;">`
    : `<div style="font-family:${FONT};font-size:26px;line-height:30px;font-weight:900;letter-spacing:-.03em;color:${BLUE};text-align:center;">${esc(brand)}</div>`

  const benefits = c.benefits.length
    ? `<tr><td style="padding:8px 14px 26px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>${c.benefits.map((b, i) => `
        <td width="33%" valign="top" align="center" style="padding:6px 8px;font-family:${FONT};${i > 0 ? `border-left:1px solid ${LINE};` : ''}">
          ${icon(b.icon, 44, origin)}
          <div style="padding-top:8px;font-size:16px;line-height:20px;font-weight:bold;color:${NAVY};">${esc(b.title)}</div>
          <div style="padding-top:5px;font-size:13px;line-height:18px;color:${INK};">${esc(b.text)}</div>
        </td>`).join('')}</tr></table></td></tr>`
    : ''

  const included = c.included.length
    ? `<tr><td align="center" style="padding:0 30px 20px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:384px;margin:0 auto;">${c.included.map((item, i) => `
        <tr><td width="40" valign="middle" align="center" style="padding:9px 0;${i > 0 ? `border-top:1px solid ${LINE};` : ''}">${icon('check', 22, origin)}</td>
        <td valign="middle" align="center" style="padding:9px 40px 9px 0;${i > 0 ? `border-top:1px solid ${LINE};` : ''}font-family:${FONT};font-size:16px;line-height:21px;font-weight:600;color:${NAVY};">${esc(item)}</td></tr>`).join('')}</table></td></tr>`
    : ''

  const trust = c.trust.length
    ? `<tr><td style="padding:0 40px 22px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#EFF3F6" style="background:#EFF3F6;border-radius:4px;"><tr>${c.trust.map((t, i) => `
        <td width="33%" valign="middle" align="center" style="padding:14px 6px;font-family:${FONT};${i > 0 ? `border-left:1px solid ${LINE};` : ''}">
          ${icon(t.icon, 38, origin)}
          <div style="padding-top:6px;font-size:15px;line-height:19px;font-weight:bold;color:${NAVY};">${esc(t.label)}</div>
        </td>`).join('')}</tr></table></td></tr>`
    : ''

  const unsub = opts.unsubscribeUrl
    ? `<a href="${esc(opts.unsubscribeUrl)}" style="color:#FFFFFF;text-decoration:underline;">Unsubscribe</a>`
    : 'Reply to this email to unsubscribe'

  const sceneUrl = asset(c.heroImage, origin)
  const ruleBlue = `<div style="border-top:2px solid ${BLUE};font-size:0;line-height:0;">&nbsp;</div>`

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${esc(c.subject)}</title>
  <style>@media (max-width:480px){.hl{font-size:36px !important;line-height:38px !important}.ov{font-size:40px !important;line-height:44px !important}.bd{font-size:15px !important;letter-spacing:.18em !important}.rh{font-size:23px !important;line-height:28px !important}.scene{padding-bottom:84px !important}.tk{padding-left:10px !important;padding-right:10px !important}}</style></head>
  <body style="margin:0;padding:0;background:#FFFFFF;-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(c.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="background:#FFFFFF;border-collapse:collapse;"><tr><td align="center" style="padding:0;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:640px;background:#FFFFFF;border-collapse:collapse;">
        <tr><td align="center" style="padding:20px 20px 14px;">${logo}</td></tr>

        <tr><td style="padding:0 30px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" background="${esc(asset('/promo/ticket-banner.png', origin))}" style="background:#FFFFFF url('${esc(asset('/promo/ticket-banner.png', origin))}') no-repeat center center;background-size:100% 100%;border-radius:12px;"><tr>
          <td class="tk" width="37%" align="center" valign="middle" style="padding:22px 12px 22px 24px;font-family:${FONT};"><div class="bd" style="font-size:20px;line-height:30px;font-weight:bold;letter-spacing:.24em;color:#FFFFFF;text-transform:uppercase;">${esc(c.badge)}</div></td>
          <td width="2" valign="middle" style="width:2px;font-size:0;line-height:0;"><div style="border-left:2px solid #A8D0EA;height:70px;font-size:0;line-height:0;">&nbsp;</div></td>
          <td class="tk" align="center" valign="middle" style="padding:14px 22px 16px 12px;font-family:${FONT};color:#FFFFFF;">
            <div class="ov" style="font-size:54px;line-height:58px;font-weight:900;font-style:italic;letter-spacing:-.02em;">${esc(c.offerValue)}</div>
            <div style="padding-top:1px;font-size:19px;line-height:23px;font-weight:bold;">${esc(c.offerLine)}</div>
          </td></tr></table></td></tr>

        <tr><td align="center" style="padding:18px 20px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:402px;"><tr>
          <td valign="middle" width="23%" style="width:23%;">${ruleBlue}</td>
          <td valign="middle" align="center" style="padding:0 12px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:bold;letter-spacing:.28em;color:${NAVY};white-space:nowrap;text-transform:uppercase;">${esc(c.limitedLabel)}</td>
          <td valign="middle" width="23%" style="width:23%;">${ruleBlue}</td></tr></table></td></tr>

        <tr><td class="scene" align="center" bgcolor="#FFFFFF" background="${esc(sceneUrl)}" style="background:#FFFFFF url('${esc(sceneUrl)}') no-repeat center bottom;background-size:100% auto;padding:8px 24px 125px;font-family:${FONT};color:${NAVY};">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:306px;margin:0 auto;"><tr><td align="center">
            <div class="hl" style="font-size:46px;line-height:46px;font-weight:900;letter-spacing:-.04em;">${esc(c.headline)}</div>
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin-top:6px;"><tr><td width="160" height="4" bgcolor="${BLUE}" style="width:160px;height:4px;background:${BLUE};font-size:0;line-height:0;">&nbsp;</td></tr></table>
            <div style="padding:16px 0 18px;font-size:14px;line-height:19px;font-weight:500;color:${INK};">${esc(c.intro)}</div>
            ${button(c.buttonText, href)}
          </td></tr></table>
        </td></tr>

        <tr><td bgcolor="${PALE}" align="center" style="background:${PALE};padding:20px 30px 6px;font-family:${FONT};color:${NAVY};">
          <div class="rh" style="font-size:27px;line-height:32px;font-weight:900;letter-spacing:-.025em;">${esc(c.whyHeading)}</div>
          <div style="padding-top:8px;font-size:14px;line-height:20px;color:${INK};">${esc(c.whyIntro)}</div>
        </td></tr>
        <tr><td bgcolor="${PALE}" style="background:${PALE};padding:0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${benefits}</table></td></tr>

        <tr><td style="padding:24px 40px 6px;">${ruledHeading(c.includedHeading)}</td></tr>
        <tr><td align="center" style="padding:6px 56px 14px;font-family:${FONT};font-size:14px;line-height:20px;color:${INK};">${esc(c.includedIntro)}</td></tr>
        ${included}
        ${trust}

        <tr><td align="center" style="padding:0 24px 12px;">${button(c.buttonText, href)}</td></tr>
        <tr><td align="center" style="padding:6px 20px 22px;font-family:${FONT};font-size:14px;line-height:20px;color:${NAVY};">${esc(c.endsText)}</td></tr>

        <tr><td bgcolor="${BLUE}" style="background:${BLUE};padding:0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
          <td valign="middle" style="padding:22px 12px 22px 24px;font-family:${FONT};color:#FFFFFF;">
            <div style="font-size:19px;line-height:24px;font-weight:bold;">${esc(brand)}</div>
            <div style="padding-top:3px;font-size:13px;line-height:18px;color:#E2F0F9;">${esc(c.footerTagline)}</div>
          </td>
          <td width="2" valign="middle" style="width:2px;font-size:0;line-height:0;"><div style="border-left:1px solid #A8D0EA;height:50px;font-size:0;line-height:0;">&nbsp;</div></td>
          <td valign="middle" align="center" style="padding:22px 20px 22px 14px;font-family:${FONT};color:#FFFFFF;">
            ${sender.phone ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td valign="middle" style="padding-right:8px;"><img src="${esc(asset('/promo/icons/phone.png', origin))}" width="22" height="22" alt="" style="display:block;border:0;"></td><td valign="middle" style="font-size:20px;line-height:24px;font-weight:bold;white-space:nowrap;"><a href="${esc(href)}" style="color:#FFFFFF;text-decoration:none;">${esc(sender.phone)}</a></td></tr></table>` : ''}
            <div style="padding-top:6px;font-size:14px;line-height:19px;">${unsub}</div>
          </td></tr></table></td></tr>
      </table>
    </td></tr></table>
  </body></html>`
}

export function renderPromoCampaignText(c: PromoCampaign, sender: EmailSender, unsubscribeUrl?: string) {
  return [
    `${c.badge}: ${c.offerValue} - ${c.offerLine}`,
    c.limitedLabel,
    c.headline,
    c.intro,
    `${c.buttonText}: ${phoneHref(sender)}`,
    c.whyHeading,
    c.whyIntro,
    ...c.benefits.map(b => `${b.title}: ${b.text}`),
    c.includedHeading,
    c.includedIntro,
    ...c.included.map(i => `- ${i}`),
    ...c.trust.map(t => t.label),
    c.endsText,
    [sender.name, sender.phone].filter(Boolean).join(' - '),
    unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : 'Reply to this email to unsubscribe.',
  ].filter(Boolean).join('\n\n')
}
