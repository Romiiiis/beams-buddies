// The short guided tours shown to trial customers, one per page. Each step points at something on the page
// by its visible text. If a step's target is not on screen (for example the menu on a phone) the step is
// shown in the middle of the screen instead, so a tour never breaks when the page changes.

export type TourStep = {
  title: string
  body: string
  /** Visible text of the thing to point at (first line, any case). */
  text?: string
  /** 'main' = inside the page (default), 'menu' = the side menu. */
  scope?: 'main' | 'menu'
}

export const TOURS: Record<string, TourStep[]> = {
  '/dashboard': [
    { title: 'Your dashboard', body: 'This is your day at a glance. We will take a quick look at what each part shows.' },
    { title: 'The numbers along the top', text: 'Total Customers', body: 'Customers, upcoming and overdue jobs, what you are owed and what you have earned. They update as you work.' },
    { title: 'Today’s schedule', text: 'Today’s schedule', body: 'Every visit booked for today, in time order. Open one to see the job, the customer and the address.' },
    { title: 'Add a job', text: 'Add job', body: 'The quickest way to put work in the diary. Choose a customer, what is being done and when.' },
    { title: 'Bookings', text: 'Bookings', body: 'The month at a glance. A dot marks a day with work booked, and you can click a day to see it.' },
    { title: 'Unpaid invoices', text: 'Unpaid Invoices', body: 'Money you are still owed, so nothing slips through. Open it to send a reminder.' },
    { title: 'The menu', text: 'Customers', scope: 'menu', body: 'Everything else lives here: customers, jobs, the calendar, quotes, invoices, reports and marketing.' },
  ],
  '/dashboard/customers': [
    { title: 'Your customers', body: 'Everyone you work for lives here, with their history in one place.' },
    { title: 'Add a customer', text: 'New customer', body: 'Start with a name, phone and email, then add their address. You can add more later.' },
    { title: 'Search', text: 'Search', body: 'Find anyone by name, phone or suburb.' },
    { title: 'Who needs attention', text: 'Overdue', body: 'These tabs show who is overdue for service, who is due soon and who is on track.' },
    { title: 'Open a customer', body: 'Open any customer to see their jobs, invoices, emails and the whole history of the relationship.' },
  ],
  '/dashboard/jobs': [
    { title: 'Your jobs', body: 'A job is the work you do for a customer, such as a service or a repair. Repeat work can come back on a schedule.' },
    { title: 'Add a job', text: 'Add job', body: 'Choose the customer, what is being serviced and how often it repeats. It then shows on your calendar.' },
    { title: 'QR codes', text: 'QR codes', body: 'Print a QR code for a piece of equipment. Scanning it shows its history. QR asset records are part of the Pro plan.' },
    { title: 'Filters', text: 'Overdue', body: 'Jump straight to jobs that are overdue, due soon or on track.' },
  ],
  '/dashboard/calendar': [
    { title: 'Your calendar', body: 'Book visits and see who is working where.' },
    { title: 'Book a visit', text: 'New visit', body: 'Pick the job, the day and time, and who is going. The customer can be told the booking is on its way.' },
    { title: 'Day, week or month', text: 'Week', body: 'Switch the view to suit how you plan.' },
    { title: 'Your crew', text: 'Add team', body: 'Add the people who go out on jobs so you can assign visits and see who is free.' },
    { title: 'Checklists', text: 'Checklists', body: 'Make a checklist for a type of job so your crew ticks off each step on site.' },
  ],
  '/dashboard/schedule': [
    { title: 'Service schedule', body: 'Repeat work and when each job is next due, so you never forget a service.' },
    { title: 'Add a job', text: 'Add job', body: 'Add a job and choose how often it repeats.' },
    { title: 'Due dates', text: 'Overdue', body: 'Overdue, due soon and on track, so you can see who to call first.' },
  ],
  '/dashboard/quotes': [
    { title: 'Quotes', body: 'Price the work, send it, and see when the customer says yes.' },
    { title: 'New quote', text: 'New quote', body: 'Add the customer and your line items. You can send it by email for them to review and accept.' },
    { title: 'Where each quote is up to', text: 'Draft', body: 'Draft, sent, accepted, declined or expired, all in one list.' },
  ],
  '/dashboard/invoices': [
    { title: 'Invoices', body: 'Get paid faster. Turn finished work into an invoice and track what is owed.' },
    { title: 'New invoice', text: 'New invoice', body: 'Create an invoice for a customer, or build one from an accepted quote.' },
    { title: 'Overdue', text: 'Overdue', body: 'See who has not paid yet. Reminders can be sent for you.' },
    { title: 'Reports', text: 'View reports', body: 'See how much you have invoiced and collected.' },
  ],
  '/dashboard/leads': [
    { title: 'Leads', body: 'Enquiries that have not become customers yet.' },
    { title: 'Add a lead', text: 'Add lead', body: 'Note down a new enquiry so you can follow it up, then turn it into a customer when they say yes.' },
  ],
  '/dashboard/reports': [
    { title: 'Reports', body: 'How your business is going, in plain numbers.' },
    { title: 'Pick the period', text: '1 month', body: 'Look at the last month, quarter, half year, year or all time.' },
    { title: 'Money', text: 'Invoiced', body: 'What you invoiced, what you collected and what is still outstanding or overdue.' },
    { title: 'Print', text: 'Print', body: 'Print or save a report to share with your accountant.' },
  ],
  '/dashboard/marketing': [
    { title: 'Marketing and automations', body: 'Emails that send themselves, so repeat work and payments do not rely on your memory.' },
    { title: 'Reminders', text: 'Send reminders', body: 'Remind customers when their service is coming up.' },
    { title: 'Automations', text: 'Check reminder automation', body: 'Switch each automation on or off. Reminders, overdue nudges and review requests are part of the Pro plan.' },
    { title: 'Your own wording', text: 'Wording', body: 'Edit what each email says. Custom wording is part of the Business plan.' },
  ],
  '/dashboard/promotions': [
    { title: 'Promotions', body: 'Send a special offer to your customers in a few steps. Promotions are the marketing emails add-on.' },
    { title: 'Send yourself a test', text: 'Send me a test', body: 'See exactly what your customers will get before anyone else does.' },
  ],
  '/dashboard/settings': [
    { title: 'Settings', body: 'Your business details are filled in from your sign-up. Check them here.' },
    { title: 'Save your changes', text: 'Save changes', body: 'Changes to your details, payments and reviews are saved with this button.' },
    { title: 'Connect your email', text: 'Connect Gmail', body: 'Connect Gmail or Outlook to read and send customer emails from Jobyra.' },
  ],
}

export function tourFor(pathname: string): TourStep[] | null {
  const clean = pathname.replace(/\/+$/, '') || '/dashboard'
  const key = Object.keys(TOURS).sort((a, b) => b.length - a.length).find(k => clean === k || (k !== '/dashboard' && clean.startsWith(k + '/')))
  return key ? TOURS[key] : null
}

/** What this page is included in, shown while on trial so people know what each package covers. */
export const PAGE_PLAN_NOTE: Record<string, string> = {
  '/dashboard': 'Part of every plan, including Starter.',
  '/dashboard/customers': 'Part of every plan, including Starter.',
  '/dashboard/leads': 'Part of every plan, including Starter.',
  '/dashboard/jobs': 'Jobs are in every plan. QR asset records are part of Pro.',
  '/dashboard/calendar': 'Part of every plan, including Starter.',
  '/dashboard/schedule': 'Part of every plan, including Starter.',
  '/dashboard/quotes': 'Part of every plan, including Starter.',
  '/dashboard/invoices': 'Part of every plan, including Starter.',
  '/dashboard/reports': 'Basic reports are in every plan. Reports by crew and job type are part of Business.',
  '/dashboard/marketing': 'Reminders, overdue nudges and review requests are part of Pro. Your own email wording is part of Business.',
  '/dashboard/promotions': 'Promotions are the marketing emails add-on.',
  '/dashboard/settings': 'Part of every plan. Xero and MYOB sync is part of Pro.',
}

export function planNoteFor(pathname: string): string | null {
  const clean = pathname.replace(/\/+$/, '') || '/dashboard'
  return PAGE_PLAN_NOTE[clean] ?? null
}
