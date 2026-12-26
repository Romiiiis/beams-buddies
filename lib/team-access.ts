// What a team member may use besides their own jobs. The owner ticks it on the Team page.
// The database enforces it (supabase/migrations/20270103_team_access.sql); this file only decides what to show.

export const AREAS = ['customers', 'quotes', 'schedule', 'leads', 'invoices', 'reports', 'messaging'] as const
export type Area = (typeof AREAS)[number]

export const AREA_TEXT: Record<Area, { label: string; hint: string }> = {
  customers: { label: 'Customers and service reminders', hint: 'See, add and change customers and their equipment.' },
  quotes: { label: 'Quotes', hint: 'Write and send quotes.' },
  schedule: { label: 'The whole team’s calendar', hint: 'Book, move and assign jobs for everyone.' },
  leads: { label: 'Leads', hint: 'Follow up enquiries and book them in.' },
  invoices: { label: 'Invoices and payments', hint: 'Send invoices and record payments.' },
  reports: { label: 'Reports and money', hint: 'Dashboard totals, reports, job costs and pay rates.' },
  messaging: { label: 'Marketing and customer emails', hint: 'Automatic emails and the email inbox.' },
}

export const LEVELS: { key: string; name: string; access: Area[] }[] = [
  { key: 'field', name: 'Field crew', access: [] },
  { key: 'senior', name: 'Senior field crew', access: ['customers', 'quotes'] },
  { key: 'lead', name: 'Crew lead', access: ['customers', 'quotes', 'schedule'] },
  { key: 'manager', name: 'Manager', access: [...AREAS] },
]

/** Keeps the ticks in one order. */
export const sortAreas = (picked: readonly string[]): Area[] => AREAS.filter(a => picked.includes(a))

/** Ticks or unticks one area, along with whatever it cannot work without. */
export function toggleArea(current: readonly string[], area: Area, on: boolean): Area[] {
  const set = new Set<string>(current)
  if (on) {
    set.add(area)
    if (area === 'leads') set.add('schedule')
    set.add('customers')
  } else {
    set.delete(area)
    if (area === 'schedule') set.delete('leads')
    if (area === 'customers') set.clear()
  }
  return sortAreas([...set])
}

/** The level whose ticks match exactly, or 'custom'. */
export function levelOf(access: readonly string[]): string {
  const mine = sortAreas(access).join()
  return LEVELS.find(l => sortAreas(l.access).join() === mine)?.key ?? 'custom'
}

// Which area each dashboard screen needs. A screen that is not listed is the owner's only.
const SCREENS: Record<string, Area> = {
  '': 'reports',
  customers: 'customers',
  jobs: 'customers',
  schedule: 'customers',
  qrcodes: 'customers',
  quotes: 'quotes',
  calendar: 'schedule',
  leads: 'leads',
  invoices: 'invoices',
  reports: 'reports',
  marketing: 'messaging',
  inbox: 'messaging',
}

/** access is null for the owner, who can do everything. */
export const can = (access: readonly string[] | null, area: Area): boolean => !access || access.includes(area)

export function canOpen(href: string, access: readonly string[] | null): boolean {
  if (!access) return true
  const path = href.split(/[?#]/)[0]
  if (path !== '/dashboard' && !path.startsWith('/dashboard/')) return true
  const need = SCREENS[path.split('/')[2] || '']
  return !!need && access.includes(need)
}

/** Where a team member lands: the dashboard when they see the money, otherwise their own jobs. */
export const homeFor = (access: readonly string[]): string => (access.includes('reports') ? '/dashboard' : '/staff')
