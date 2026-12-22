// Custom automations (Marketing page): a time-based email a business writes itself.
import { dayIn, parseDateLocal, startOfDay, businessToday } from '@/lib/service'

export type CustomTrigger = 'job_done' | 'quote_sent' | 'last_job'

export const CUSTOM_TRIGGERS: { id: CustomTrigger; label: string; after: string; hint: string }[] = [
  { id: 'job_done', label: 'After a job is done', after: 'days after the job date', hint: 'For thank-yous, care tips or a follow-up check-in.' },
  { id: 'quote_sent', label: 'After a quote is sent', after: 'days after a quote is sent and not yet answered', hint: 'For a gentle nudge on quotes that have gone quiet.' },
  { id: 'last_job', label: 'Since their last job', after: 'days since their last job', hint: 'For a win-back note to customers you have not seen for a while.' },
]

export const CUSTOM_LIMITS = { name: 80, subject: 150, body: 3000, maxPerBusiness: 12 }

export const customWhen = (t: CustomTrigger, days: number) => `${days} day${days === 1 ? '' : 's'} ${CUSTOM_TRIGGERS.find(x => x.id === t)?.after.replace(/^days /, '') || ''}`

const daysSince = (iso?: string | null, timeZone?: string) => {
  const d = timeZone ? dayIn(iso, timeZone) : parseDateLocal(iso)
  const today = timeZone ? businessToday(timeZone) : startOfDay(new Date())
  return d ? Math.round((today.getTime() - d.getTime()) / 86400000) : null
}

/** True while a record is inside the sending window: `days` after the event, for up to 12 days after that. */
export function inWindow(since: number | null, days: number) {
  return since !== null && since >= days && since <= days + 12
}

export const jobDoneDue = (job: { install_date?: string | null }, days: number, timeZone?: string) => inWindow(daysSince(job.install_date, timeZone), days)
export const quoteSentDue = (q: { status?: string; created_at?: string | null }, days: number, timeZone?: string) => q.status === 'sent' && inWindow(daysSince(q.created_at, timeZone), days)
export const lastJobDue = (lastJobDate: string, days: number, timeZone?: string) => inWindow(daysSince(lastJobDate, timeZone), days)
