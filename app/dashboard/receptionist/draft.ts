// The Receptionist page edits a copy of the settings with prices and the mobile number as typed text.
import { cleanSettings, type PriceType, type ReceptionistSettings } from '@/lib/receptionist/settings'
import { isAuMobile, showPhone, toE164 } from '@/lib/receptionist/phone'

export type DraftService = { name: string; priceType: PriceType; min: string; max: string; unit: string; note: string }
export type Draft = Omit<ReceptionistSettings, 'services'> & { services: DraftService[] }

export const toDraft = (s: ReceptionistSettings): Draft => ({
  ...s,
  services: s.services.map(x => ({ ...x, min: x.min === null ? '' : String(x.min), max: x.max === null ? '' : String(x.max) })),
  owner_mobile: s.owner_mobile ? showPhone(s.owner_mobile) : '',
})

export const fromDraft = (d: Draft): ReceptionistSettings => cleanSettings({ ...d, owner_mobile: toE164(d.owner_mobile) ?? '' })

export const emptyService = (name = ''): DraftService => ({ name, priceType: 'quote', min: '', max: '', unit: '', note: '' })

const isPrice = (text: string) => {
  const n = Number(text.replace(/[$,\s]/g, ''))
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000
}

/** What to fix before saving, or null. Completely empty rows are simply dropped. */
export function problemWith(d: Draft, receptionistNumber: string | null): string | null {
  for (const s of d.services) {
    const name = s.name.trim()
    if (!name) {
      if (s.min.trim() || s.max.trim() || s.unit.trim() || s.note.trim()) return 'Give every service a name, or remove the unfinished one.'
      continue
    }
    if (s.priceType === 'quote') continue
    const min = s.min.trim()
    const max = s.max.trim()
    if (s.priceType === 'range' && (!min || !max)) return `Add both prices for “${name}”, or choose a different kind of price.`
    if (s.priceType !== 'range' && !min) return `Add a price for “${name}”, or set it to Quote only.`
    if (!isPrice(min) || (s.priceType === 'range' && !isPrice(max))) return `The price for “${name}” should be a number.`
  }
  if (d.faqs.some(f => !!f.q.trim() !== !!f.a.trim())) return 'Each common question needs both a question and an answer.'
  const mobile = d.owner_mobile.trim()
  if (mobile && !isAuMobile(mobile)) return 'Your mobile should be an Australian mobile, like 0412 345 678.'
  if (mobile && receptionistNumber && toE164(mobile) === receptionistNumber) return 'Your mobile cannot be the receptionist’s own number.'
  return null
}
