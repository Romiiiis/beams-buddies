// Works out whether a job made money: what was billed, less what it cost. No imports, so it also runs in Node tests.
//
// Everything is counted without GST: GST charged to customers is passed on to the tax office, and GST paid on costs
// is claimed back, so neither is the business's money.

import { exGst, round2 } from './expenses'

type InvoiceLike = { subtotal: number | string | null; status: string }
type ExpenseLike = { amount: number | string; gst: number | string | null }
type VisitLike = { id?: string; start_at: string; end_at: string; status: string; staff_id: string | null }
/** One stretch of clocked time. ended_at is null while the clock is still running. */
export type TimeLike = { visit_id: string | null; staff_id: string | null; started_at: string; ended_at: string | null }

/** Invoices that count as money billed. Drafts are not sent yet and cancelled ones were withdrawn. */
export const BILLED_STATUSES = ['sent', 'paid', 'overdue']

export type JobCosting = {
  /** Billed to the customer, GST not included */
  income: number
  /** Materials and other costs recorded against the job, GST not included */
  expenses: number
  /** Clocked time (or the booked time of finished visits), valued at each technician's cost per hour */
  labour: number
  /** Hours clocked, or booked on finished visits */
  hours: number
  /** Hours done by someone with no cost per hour set, so they are not valued */
  unvaluedHours: number
  cost: number
  profit: number
  /** Profit as a share of what was billed; null before anything is billed */
  margin: number | null
}

export const hoursBetween = (startIso: string, endIso: string) => {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime()
  return Number.isFinite(ms) && ms > 0 ? ms / 3_600_000 : 0
}

/** "2 h 5 min", or "45 min" under an hour. */
export function fmtDuration(minutes: number) {
  const m = Math.max(0, Math.round(minutes))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}

/** Finished clock entries by the visit they were on. Under a minute is a mis-tap, so it is ignored. */
export function timeByVisit(time: TimeLike[] = []) {
  const map = new Map<string, TimeLike[]>()
  for (const t of time) {
    if (!t.visit_id || !t.ended_at || hoursBetween(t.started_at, t.ended_at) < 1 / 60) continue
    const list = map.get(t.visit_id)
    if (list) list.push(t)
    else map.set(t.visit_id, [t])
  }
  return map
}

/** Who worked on a visit and for how long: the clocked time where there is any, otherwise the booked time of a finished visit. */
export function visitWork(visit: VisitLike, clocked?: TimeLike[]): { staff_id: string | null; hours: number }[] {
  if (clocked?.length) return clocked.map(t => ({ staff_id: t.staff_id, hours: hoursBetween(t.started_at, t.ended_at as string) }))
  return visit.status === 'completed' ? [{ staff_id: visit.staff_id, hours: hoursBetween(visit.start_at, visit.end_at) }] : []
}

export function jobCosting(opts: {
  invoices: InvoiceLike[]
  expenses: ExpenseLike[]
  visits: VisitLike[]
  /** Clocked time on those visits */
  time?: TimeLike[]
  /** Cost of one hour for each technician, by their id */
  hourlyCost: Map<string, number> | Record<string, number>
}): JobCosting {
  const rate = (id: string | null) => {
    if (!id) return undefined
    const r = opts.hourlyCost instanceof Map ? opts.hourlyCost.get(id) : opts.hourlyCost[id]
    return typeof r === 'number' && r > 0 ? r : undefined
  }

  const income = round2(opts.invoices.filter(i => BILLED_STATUSES.includes(i.status)).reduce((s, i) => s + (Number(i.subtotal) || 0), 0))
  const expenses = round2(opts.expenses.reduce((s, e) => s + exGst(e), 0))

  let labour = 0
  let hours = 0
  let unvaluedHours = 0
  const clocked = timeByVisit(opts.time)
  for (const v of opts.visits) {
    for (const w of visitWork(v, v.id ? clocked.get(v.id) : undefined)) {
      hours += w.hours
      const r = rate(w.staff_id)
      if (r === undefined) unvaluedHours += w.hours
      else labour += w.hours * r
    }
  }
  labour = round2(labour)

  const cost = round2(expenses + labour)
  const profit = round2(income - cost)
  return { income, expenses, labour, hours: round2(hours), unvaluedHours: round2(unvaluedHours), cost, profit, margin: income > 0 ? Math.round((profit / income) * 1000) / 10 : null }
}
