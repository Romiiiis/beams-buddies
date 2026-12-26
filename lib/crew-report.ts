// Reporting by crew and job type: who did the work, for how long, and what was billed on those jobs.
// It only imports pure helpers, so it also runs in Node tests.
//
// How the figures are counted:
// - Only visits marked completed count as work done. Visits and hours are counted on the day of the visit.
// - Hours are the clocked time where anyone clocked on to the visit, otherwise its booked time.
// - Billed money is counted on the day the invoice was made, without GST (sent, paid and overdue invoices only).
//   An invoice is shared between the completed visits on its job, by how long each visit took. An invoice with no
//   job, or whose job has no completed visit yet, cannot be tied to anyone, so it is shown apart.
// - Labour cost is hours times each person's cost per hour (set in Team). Someone with no cost set is not valued.

import { BILLED_STATUSES, type TimeLike, timeByVisit, visitWork } from './job-costing'
import { VISIT_KINDS } from './schedule'
import { pctChange, round2, sumInto, toTime, type Bucket, type Cell, type SeriesPoint, type Window } from './report-data'

export type CVisit = { id: string; job_id: string | null; staff_id: string | null; kind: string | null; status: string; start_at: string; end_at: string }
export type CStaff = { id: string; name: string; active?: boolean | null; hourly_cost?: number | string | null }
export type CInvoice = { job_id: string | null; subtotal: number | string | null; status: string; created_at: string }

export type CrewRow = {
  /** null = visits nobody was assigned to */
  id: string | null
  name: string
  /** false for someone no longer on the team */
  active: boolean
  visits: number
  jobs: number
  hours: number
  avgHours: number
  billed: number
  /** null when no cost per hour is set */
  labour: number | null
}

export type TypeRow = { kind: string; label: string; visits: number; hours: number; avgHours: number; billed: number; topCrew: string | null }

export type CrewFigures = {
  rows: CrewRow[]
  types: TypeRow[]
  completed: number
  cancelled: number
  /** Started in the period but never marked done or cancelled */
  open: number
  hours: number
  /** People with at least one completed visit */
  crewActive: number
  /** Completed as a whole percent of completed, cancelled and left open; null when there were none */
  rate: number | null
  /** Billed money that could be tied to a visit */
  billed: number
  /** Billed money with no job, or a job with no completed visit */
  unattributed: { amount: number; invoices: number }
  labour: number
  /** Hours by people with no cost per hour set, so they are not valued */
  unvaluedHours: number
  /** The same two counts for the period before, or null for All time */
  previous: { completed: number; hours: number } | null
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

const inRange = (iso: string | null | undefined, s: Date | null, e: Date | null) => {
  if (!s || !e) return false
  const t = toTime(iso)
  return t !== null && t >= s.getTime() && t < e.getTime()
}

const OPEN_STATUSES = ['scheduled', 'on_the_way', 'in_progress']

export const kindLabel = (kind: string | null | undefined) => VISIT_KINDS.find(k => k.value === kind)?.label ?? 'Other'

/** "3.5 h", or "42 h" once it is over ten. */
export function fmtHours(h: number) {
  const n = h < 10 ? Math.round(h * 10) / 10 : Math.round(h)
  return `${n} h`
}

type Worked = (v: CVisit) => { staff_id: string | null; hours: number }[]

const workedWith = (time?: TimeLike[]): Worked => {
  const clocked = timeByVisit(time)
  return v => visitWork(v, clocked.get(v.id))
}

const hoursOf = (work: { hours: number }[]) => work.reduce((a, w) => a + w.hours, 0)

function tally(visits: CVisit[], s: Date | null, e: Date | null, now: Date, worked: Worked) {
  let completed = 0
  let cancelled = 0
  let open = 0
  let hours = 0
  for (const v of visits) {
    if (!inRange(v.start_at, s, e)) continue
    if (v.status === 'completed') {
      completed += 1
      hours += hoursOf(worked(v))
    } else if (v.status === 'cancelled') {
      cancelled += 1
    } else if (OPEN_STATUSES.includes(v.status) && (toTime(v.start_at) as number) <= now.getTime()) {
      open += 1
    }
  }
  return { completed, cancelled, open, hours: round2(hours) }
}

/** Shares each billed invoice of the period between the completed visits on its job, by hours. */
function allocate(visits: CVisit[], invoices: CInvoice[], s: Date, e: Date, worked: Worked) {
  const byJob = new Map<string, { id: string; h: number }[]>()
  for (const v of visits) {
    if (v.status !== 'completed' || !v.job_id) continue
    const h = hoursOf(worked(v))
    if (h <= 0) continue
    const list = byJob.get(v.job_id)
    if (list) list.push({ id: v.id, h })
    else byJob.set(v.job_id, [{ id: v.id, h }])
  }

  const billedByVisit = new Map<string, number>()
  let amount = 0
  let count = 0
  for (const inv of invoices) {
    if (!BILLED_STATUSES.includes(inv.status) || !inRange(inv.created_at, s, e)) continue
    const subtotal = num(inv.subtotal)
    if (subtotal === 0) continue
    const list = inv.job_id ? byJob.get(inv.job_id) : undefined
    if (!list) {
      amount += subtotal
      count += 1
      continue
    }
    const total = list.reduce((a, x) => a + x.h, 0)
    for (const x of list) billedByVisit.set(x.id, (billedByVisit.get(x.id) || 0) + (subtotal * x.h) / total)
  }
  return { billedByVisit, unattributed: { amount: round2(amount), invoices: count } }
}

export function crewFigures(opts: { visits: CVisit[]; staff: CStaff[]; invoices: CInvoice[]; win: Window; now: Date; time?: TimeLike[] }): CrewFigures {
  const { visits, staff, invoices, win, now } = opts
  const staffById = new Map(staff.map(s => [s.id, s]))
  const nameOf = (id: string | null) => (id === null ? 'Not assigned' : staffById.get(id)?.name || 'Former team member')

  const worked = workedWith(opts.time)
  const t = tally(visits, win.start, win.end, now, worked)
  const prev = win.prevStart && win.prevEnd ? tally(visits, win.prevStart, win.prevEnd, now, worked) : null
  const { billedByVisit, unattributed } = allocate(visits, invoices, win.start, win.end, worked)

  type Acc = { visits: number; hours: number; jobs: Set<string>; billed: number }
  const byStaff = new Map<string, Acc>()
  const byKind = new Map<string, { visits: number; hours: number; billed: number; crewHours: Map<string, number> }>()
  const staffAcc = (id: string | null) => {
    const key = id ?? ''
    let a = byStaff.get(key)
    if (!a) byStaff.set(key, (a = { visits: 0, hours: 0, jobs: new Set(), billed: 0 }))
    return a
  }
  const kindAcc = (kind: string) => {
    let a = byKind.get(kind)
    if (!a) byKind.set(kind, (a = { visits: 0, hours: 0, billed: 0, crewHours: new Map() }))
    return a
  }
  const kindOf = (v: CVisit) => (VISIT_KINDS.some(k => k.value === v.kind) ? (v.kind as string) : 'other')

  for (const v of visits) {
    if (v.status !== 'completed') continue
    // Each person on the visit, with the hours they put in
    const people = new Map<string | null, number>()
    for (const w of worked(v)) people.set(w.staff_id, (people.get(w.staff_id) || 0) + w.hours)
    const total = [...people.values()].reduce((a, h) => a + h, 0)
    const share = billedByVisit.get(v.id) || 0
    if (share) {
      for (const [id, h] of people) staffAcc(id).billed += total > 0 ? (share * h) / total : share / people.size
      kindAcc(kindOf(v)).billed += share
    }
    if (!inRange(v.start_at, win.start, win.end)) continue
    const k = kindAcc(kindOf(v))
    k.visits += 1
    k.hours += total
    for (const [id, h] of people) {
      const s = staffAcc(id)
      s.visits += 1
      s.hours += h
      if (v.job_id) s.jobs.add(v.job_id)
      const key = id ?? ''
      k.crewHours.set(key, (k.crewHours.get(key) || 0) + h)
    }
  }

  let labour = 0
  let unvaluedHours = 0
  const rows: CrewRow[] = [...byStaff.entries()].map(([key, a]) => {
    const id = key === '' ? null : key
    const rate = id ? num(staffById.get(id)?.hourly_cost) : 0
    const cost = rate > 0 ? round2(a.hours * rate) : null
    if (cost === null) unvaluedHours += a.hours
    else labour += cost
    return {
      id,
      name: nameOf(id),
      active: id === null ? true : staffById.get(id)?.active !== false && staffById.has(id),
      visits: a.visits,
      jobs: a.jobs.size,
      hours: round2(a.hours),
      avgHours: a.visits > 0 ? round2(a.hours / a.visits) : 0,
      billed: round2(a.billed),
      labour: cost,
    }
  })
  rows.sort((a, b) => b.hours - a.hours || b.billed - a.billed || a.name.localeCompare(b.name))

  const types: TypeRow[] = [...byKind.entries()].map(([kind, a]) => {
    let top: string | null = null
    let topHours = 0
    for (const [key, h] of a.crewHours) {
      if (h > topHours) {
        topHours = h
        top = key
      }
    }
    return {
      kind,
      label: kindLabel(kind),
      visits: a.visits,
      hours: round2(a.hours),
      avgHours: a.visits > 0 ? round2(a.hours / a.visits) : 0,
      billed: round2(a.billed),
      topCrew: top === null ? null : nameOf(top === '' ? null : top),
    }
  })
  types.sort((a, b) => b.hours - a.hours || b.billed - a.billed || a.label.localeCompare(b.label))

  const due = t.completed + t.cancelled + t.open
  return {
    rows,
    types,
    completed: t.completed,
    cancelled: t.cancelled,
    open: t.open,
    hours: t.hours,
    crewActive: rows.filter(r => r.id !== null && r.visits > 0).length,
    rate: due > 0 ? Math.round((t.completed / due) * 100) : null,
    billed: round2([...billedByVisit.values()].reduce((a, x) => a + x, 0)),
    unattributed,
    labour: round2(labour),
    unvaluedHours: round2(unvaluedHours),
    previous: prev ? { completed: prev.completed, hours: prev.hours } : null,
  }
}

/** The four figures across the top. */
export function crewStrip(f: CrewFigures, words: string): Cell[] {
  const left = [f.cancelled > 0 ? `${f.cancelled} cancelled` : '', f.open > 0 ? `${f.open} not marked done` : ''].filter(Boolean).join(', ')
  return [
    { label: 'Visits completed', value: String(f.completed), sub: words, delta: pctChange(f.completed, f.previous ? f.previous.completed : null) },
    { label: 'Hours on site', value: fmtHours(f.hours), sub: 'completed visits', delta: pctChange(f.hours, f.previous ? f.previous.hours : null) },
    { label: 'Crew working', value: String(f.crewActive), sub: 'with a completed visit' },
    { label: 'Completion rate', value: f.rate === null ? '-' : `${f.rate}%`, sub: left || 'of the visits that were due' },
  ]
}

/** Hours worked per point on the chart. */
export function crewSeries(visits: CVisit[], buckets: Bucket[], time?: TimeLike[]): SeriesPoint[] {
  const worked = workedWith(time)
  return sumInto(
    visits.filter(v => v.status === 'completed'),
    buckets,
    v => v.start_at,
    v => hoursOf(worked(v)),
  )
}
