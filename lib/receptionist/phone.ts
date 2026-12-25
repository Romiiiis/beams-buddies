// Phone numbers: stored and matched in international form (+614...), shown the Australian way.

/** +61412345678 from "0412 345 678", "(02) 9999 1234", "+61 412 345 678" and so on. null if it is not a number. */
export function toE164(raw: unknown): string | null {
  const text = String(raw ?? '').trim()
  if (!text || /[a-z]/i.test(text)) return null
  let digits = text.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) digits = digits.slice(1).replace(/\+/g, '')
  else if (digits.startsWith('0011')) digits = digits.slice(4)
  else if (digits.startsWith('00')) digits = digits.slice(2)
  else if (digits.startsWith('0') && digits.length === 10) digits = `61${digits.slice(1)}`
  else if (/^1[38]00\d{6}$/.test(digits) || /^13\d{4}$/.test(digits)) digits = `61${digits}`
  else if (!(digits.startsWith('61') && digits.length === 11)) return null
  // Someone typing +61 0412... keeps a zero that does not belong
  if (digits.startsWith('610') && digits.length === 12) digits = `61${digits.slice(3)}`
  return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null
}

/** "0412 345 678" or "(02) 9999 1234" for Australian numbers; anything else is left as it is. */
export function showPhone(value: unknown): string {
  const e164 = toE164(value)
  if (!e164) return String(value ?? '').trim()
  if (!e164.startsWith('+61')) return e164
  const rest = e164.slice(3)
  if (/^4\d{8}$/.test(rest)) return `0${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`
  if (/^[2378]\d{8}$/.test(rest)) return `(0${rest[0]}) ${rest.slice(1, 5)} ${rest.slice(5)}`
  if (/^1[38]00\d{6}$/.test(rest)) return `${rest.slice(0, 4)} ${rest.slice(4, 7)} ${rest.slice(7)}`
  return e164
}

/** Only Australian mobiles get texts: landlines cannot read them, and overseas texts cost far more. */
export function isAuMobile(value: unknown): boolean {
  const e164 = toE164(value)
  return !!e164 && /^\+614\d{8}$/.test(e164)
}
