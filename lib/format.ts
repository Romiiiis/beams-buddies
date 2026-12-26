// One way to show money everywhere, so amounts always read the same.
//   money(1254)      -> $1,254.00   exact amounts: invoice and quote totals, line items, a customer's balance
//   moneyWhole(1254) -> $1,254      overview numbers: stat strips, charts

// A credit (such as a deposit taken off) reads -$600.00, not $-600.00
export function money(n: unknown) {
  const v = Number(n) || 0
  return (v <= -0.005 ? '-$' : '$') + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function moneyWhole(n: unknown) {
  const v = Math.round(Number(n) || 0)
  return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-AU')
}

// A typed number, where 0 is a real answer (no GST, due on receipt) and only an empty or unreadable box takes the default
export function typedNumber(value: unknown, fallback: number) {
  const n = parseFloat(String(value ?? ''))
  return Number.isFinite(n) ? n : fallback
}

// Payment terms as a person reads them. The setting is a number of days, and 0 means due on receipt.
export function termsText(days: unknown) {
  const text = String(days ?? '').trim()
  const n = Number(text)
  if (!text || !Number.isInteger(n)) return text
  return n === 0 ? 'Due on receipt' : `Due within ${n} day${n === 1 ? '' : 's'}`
}
