// Free times from the business's own calendar, and booking one. Same rules as online booking (lib/booking-slots).
import type { SupabaseClient } from '@supabase/supabase-js'
import { computeSlots, safeZone, type Slot } from '@/lib/booking-slots'
import type { ReceptionistSettings } from '@/lib/receptionist/settings'
import { plain } from '@/lib/receptionist/settings'

const DAYS = 21

export const slotDate = (s: Slot, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(s.startMs)
export const slotTime = (s: Slot, tz: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(s.startMs)

/** "Tuesday 29 December at 9:00 am" */
export function spokenTime(ms: number, tz: string) {
  const day = new Intl.DateTimeFormat('en-AU', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(ms).replace(',', '')
  const time = new Intl.DateTimeFormat('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(ms)
  return `${day} at ${time}`
}

export async function freeSlots(db: SupabaseClient, businessId: string, timezone: string, s: ReceptionistSettings, now = new Date()): Promise<Slot[]> {
  const tz = safeZone(timezone)
  const horizon = new Date(now.getTime() + (DAYS + 2) * 86400000).toISOString()
  const { data: staff } = await db.from('staff_members').select('id, work_days, work_start, work_end').eq('business_id', businessId).eq('active', true)
  const ids = (staff || []).map(x => x.id as string)
  const [{ data: visits, error }, { data: timeOff }] = await Promise.all([
    db.from('job_visits').select('staff_id, start_at, end_at, status').eq('business_id', businessId).neq('status', 'cancelled').gt('end_at', now.toISOString()).lt('start_at', horizon),
    ids.length ? db.from('staff_time_off').select('staff_id, start_date, end_date').in('staff_id', ids) : Promise.resolve({ data: [] as { staff_id: string; start_date: string; end_date: string }[] }),
  ])
  // If the calendar cannot be read, offer nothing rather than risk a double booking
  if (error) return []
  return computeSlots({ tz, now, staff: staff || [], timeOff: timeOff || [], visits: visits || [], durationMin: s.booking_minutes, days: DAYS, minNoticeHours: s.notice_hours })
}

/** A short spread of choices: the day asked for, or else a morning and an afternoon on each of the next three free days. */
export function offer(slots: Slot[], tz: string, date?: string): { date: string; time: string; say: string }[] {
  const wanted = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
  let pick = wanted ? slots.filter(s => slotDate(s, tz) === wanted).slice(0, 8) : []
  if (!pick.length) {
    const days = new Map<string, Slot[]>()
    for (const s of slots) {
      const d = slotDate(s, tz)
      if (wanted && d < wanted) continue
      if (!days.has(d)) days.set(d, [])
      days.get(d)!.push(s)
    }
    pick = [...days.values()].slice(0, 3).flatMap(day => {
      const later = day.slice(1).find(s => slotTime(s, tz) >= '13:00')
      return later ? [day[0], later] : [day[0]]
    })
  }
  return pick.map(s => ({ date: slotDate(s, tz), time: slotTime(s, tz), say: spokenTime(s.startMs, tz) }))
}

const KIND: Record<string, string> = { installation: 'install', service: 'service', repair: 'repair', quote: 'quote', site_visit: 'quote' }

export type VisitDetails = { name: string; phone: string; address: string; suburb: string; job: string; jobType: string }

/** Books a time only if it is still free. Returns the visit id and start, or null if it has gone. */
export async function bookSlot(
  db: SupabaseClient,
  businessId: string,
  timezone: string,
  s: ReceptionistSettings,
  date: string,
  time: string,
  details: VisitDetails,
): Promise<{ visitId: string; startMs: number } | null> {
  const tz = safeZone(timezone)
  const slots = await freeSlots(db, businessId, tz, s)
  const slot = slots.find(x => slotDate(x, tz) === date && slotTime(x, tz) === time.padStart(5, '0'))
  if (!slot) return null
  const notes = [
    'Booked by the AI receptionist.',
    details.phone && `Phone: ${details.phone}`,
    [details.address, details.suburb].filter(Boolean).join(', ') && `Address: ${[details.address, details.suburb].filter(Boolean).join(', ')}`,
    details.job && `Job: ${details.job}`,
  ].filter(Boolean).join('\n')
  const { data, error } = await db
    .from('job_visits')
    .insert({
      business_id: businessId,
      staff_id: slot.staffId,
      title: plain([details.name, details.job].filter(Boolean).join(' - '), 120) || 'Booked by the receptionist',
      kind: KIND[details.jobType] ?? 'other',
      start_at: new Date(slot.startMs).toISOString(),
      end_at: new Date(slot.endMs).toISOString(),
      status: 'scheduled',
      notes: notes.slice(0, 2000),
    })
    .select('id')
    .single()
  if (error || !data) {
    console.error('receptionist: booking failed', error)
    return null
  }
  return { visitId: data.id as string, startMs: slot.startMs }
}
