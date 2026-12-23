import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import type { EmailContent } from '@/lib/email-theme'
import { unsubscribeApiUrl, unsubscribePageUrl, unsubscribeToken } from '@/lib/unsubscribe-token'
import { unsubscribedEmails } from '@/lib/unsubscribed'
import { overdueContent, publicInvoiceUrl, publicQuoteUrl, quoteContent, renderAutomation, reviewContent, senderFrom, serviceContent, visitContent } from '@/lib/automation-email'
import { applyCopy, type EmailCopy } from '@/lib/email-copy'
import { syncBilling } from '@/lib/billing-server'
import { bookingUrl } from '@/lib/booking-token'
import { nextServiceDate, toYMD } from '@/lib/service'
import { buildEntitlements, type Entitlement, type FeatureKey } from '@/lib/entitlements'
import { customContent } from '@/lib/automation-email'
import { jobDoneDue, lastJobDue, quoteSentDue } from '@/lib/custom-automation'
import { AUTOMATION_DEFAULT_DAYS, overdueDue, quoteDue, reviewDue, serviceDue, visitDue } from '@/lib/automation-rules'
import { SEND_DOMAIN } from '@/lib/brand'

// Runs once a day (see vercel.json). For every business with an automation switched on, sends the
// matching customer emails through Resend, at most once per job / invoice / quote.
//
// Security: only callable with the CRON_SECRET (Vercel sends it as a Bearer token). It uses the
// service-role key because no user is signed in, so every query below is filtered by business_id.

export const maxDuration = 60

const DEFAULT_SEND_DOMAIN = SEND_DOMAIN
const DOMAIN = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const PER_BUSINESS_LIMIT = 30

type Kind = 'service' | 'overdue' | 'quote' | 'review' | 'visit' | 'custom'
type BuiltIn = Exclude<Kind, 'custom'>

function safeDisplayName(name: string) {
  return name.replace(/[\r\n<>"\\]/g, '').trim().slice(0, 80) || 'Jobuls'
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const apiKey = process.env.RESEND_API_KEY
  if (!secret || !serviceKey || !apiKey) {
    return NextResponse.json({ error: 'not_configured', message: 'Automations need CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY and RESEND_API_KEY.' }, { status: 503 })
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // Catch up on subscriptions first, so a lapsed account sends nothing today
  const { data: subscribers } = await db.from('business_billing').select('business_id')
  for (const s of subscribers || []) await syncBilling(db, s.business_id, true).catch(() => null)

  const { data: enabledRows } = await db.from('automation_settings').select('business_id, kind, days, subject, intro, closing').eq('enabled', true)
  // Owner-level pause: businesses with auto_reminders_enabled = false are manual only, whatever
  // they have switched on in Marketing (e.g. Avalanche Air / info@avalancheair.com.au for now)
  const { data: pausedRows } = await db.from('businesses').select('id').eq('auto_reminders_enabled', false)
  const paused = new Set((pausedRows || []).map(b => b.id as string))
  const byBusiness = new Map<string, Set<BuiltIn>>()
  const daysFor = new Map<string, number>()
  const copyFor = new Map<string, EmailCopy>()
  for (const r of enabledRows || []) {
    if (paused.has(r.business_id)) continue
    if (!byBusiness.has(r.business_id)) byBusiness.set(r.business_id, new Set())
    byBusiness.get(r.business_id)!.add(r.kind as BuiltIn)
    copyFor.set(`${r.business_id}:${r.kind}`, { subject: r.subject, intro: r.intro, closing: r.closing })
    daysFor.set(`${r.business_id}:${r.kind}`, Number(r.days) > 0 ? Number(r.days) : AUTOMATION_DEFAULT_DAYS[r.kind as BuiltIn])
  }

  // Custom automations the businesses wrote themselves
  type Custom = { id: string; business_id: string; trigger: 'job_done' | 'quote_sent' | 'last_job'; days: number; subject: string; body: string }
  const { data: customRows } = await db.from('custom_automations').select('id, business_id, trigger, days, subject, body').eq('enabled', true)
  const customsFor = new Map<string, Custom[]>()
  for (const r of (customRows || []) as Custom[]) {
    if (paused.has(r.business_id)) continue
    if (!customsFor.has(r.business_id)) customsFor.set(r.business_id, [])
    customsFor.get(r.business_id)!.push(r)
    if (!byBusiness.has(r.business_id)) byBusiness.set(r.business_id, new Set())
  }

  const summary: Record<string, number> = { service: 0, overdue: 0, quote: 0, review: 0, visit: 0, custom: 0, failed: 0 }

  for (const [businessId, kinds] of byBusiness) {
    const [{ data: business }, { data: settings }] = await Promise.all([
      db.from('businesses').select('name, phone, email, logo_url, email_domain, email_domain_verified, timezone, industry').eq('id', businessId).single(),
      db.from('business_settings').select('*').eq('business_id', businessId).maybeSingle(),
    ])
    if (!business) continue

    // Plan check: only send the kinds this business's plan includes. If the check fails, send nothing.
    const { data: entRows, error: entError } = await db.rpc('business_entitlements', { p_business: businessId })
    if (entError || !Array.isArray(entRows)) {
      console.error('Entitlement check failed, skipping business:', businessId, entError)
      continue
    }
    const ent = buildEntitlements(entRows as Entitlement[])
    const needs: Record<BuiltIn, FeatureKey> = { service: 'service_reminders', overdue: 'overdue_reminders', review: 'review_requests', visit: 'service_reminders', quote: 'document_emails' }
    for (const k of Array.from(kinds)) if (!ent.has(needs[k])) kinds.delete(k)
    const myCustoms = ent.has('custom_email_wording') ? customsFor.get(businessId) || [] : []
    if (kinds.size === 0 && myCustoms.length === 0) continue
    const ownWording = ent.has('custom_email_wording')

    const sender = senderFrom(business)
    // This server's date is UTC, still yesterday when the job runs each Australian morning
    const zone = String((business as any).timezone || 'Australia/Sydney')
    const replyTo = sender.email && EMAIL.test(sender.email) ? sender.email : undefined
    const ownDomain = String((business as any).email_domain || '').trim().toLowerCase()
    const sendDomain = (business as any).email_domain_verified && DOMAIN.test(ownDomain) ? ownDomain : DEFAULT_SEND_DOMAIN
    let budget = PER_BUSINESS_LIMIT
    const copyOf = (k: BuiltIn) => (ownWording ? copyFor.get(`${businessId}:${k}`) : undefined)
    const days = (k: BuiltIn) => daysFor.get(`${businessId}:${k}`) ?? AUTOMATION_DEFAULT_DAYS[k]

    // Claims the right to send (unique key stops duplicates), sends, and releases the claim if sending fails
    async function deliver(kind: Kind, refId: string, cycle: string, to: string, mail: { subject: string; html: string; text: string }, stopToken?: string) {
      if (budget <= 0 || !EMAIL.test(to)) return false
      const { data: claim, error } = await db
        .from('automation_log')
        .insert({ business_id: businessId, kind, ref_id: refId, cycle, to_email: to, subject: mail.subject, body_html: stopToken ? mail.html.split(unsubscribePageUrl(stopToken)).join('#') : mail.html })
        .select('id')
        .single()
      if (error || !claim) return false // already sent (or could not record), so do not send
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: `${safeDisplayName(sender.name)} <reminders@${sendDomain}>`,
          to: [to],
          ...(replyTo ? { reply_to: replyTo } : {}),
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          ...(stopToken ? { headers: { 'List-Unsubscribe': `<${unsubscribeApiUrl(stopToken)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
        }),
      })
      const result = await res.json().catch(() => ({}))
      if (!res.ok) {
        console.error('Automation send failed:', kind, res.status, result)
        await db.from('automation_log').delete().eq('id', claim.id)
        summary.failed++
        return false
      }
      await db.from('automation_log').update({ provider_id: (result as any)?.id ?? null }).eq('id', claim.id)
      budget--
      summary[kind]++
      return true
    }

    const emailOf = (c: any) => String(c?.email || '').trim()

    // Service reminders, review requests and the business's own emails can be unsubscribed from. Messages about a
    // booked visit, a quote or an invoice still go. If the list cannot be read, the optional ones wait for tomorrow.
    const optedOut = kinds.has('service') || kinds.has('review') || myCustoms.length ? await unsubscribedEmails(db, businessId) : null
    async function deliverOptional(kind: Kind, refId: string, cycle: string, to: string, customerId: string, content: EmailContent) {
      const token = unsubscribeToken(String(customerId || ''))
      if (!optedOut || !token || optedOut.has(to.toLowerCase())) return false
      return deliver(kind, refId, cycle, to, renderAutomation({ ...content, unsubscribeUrl: unsubscribePageUrl(token) }, sender), token)
    }

    if (kinds.has('service') || kinds.has('review')) {
      const { data: jobs } = await db
        .from('jobs')
        .select('*, customers(first_name, last_name, email, phone, address, suburb), customer_sites(label, address, suburb, state, postcode)')
        .eq('business_id', businessId)

      for (const job of jobs || []) {
        const to = emailOf(job.customers)
        if (!to) continue

        if (kinds.has('service')) {
          if (serviceDue(job, days('service'), zone)) {
            const next = nextServiceDate(job)
            await deliverOptional('service', job.id, next ? toYMD(next) : '', to, job.customer_id, applyCopy(serviceContent(job, sender, bookingUrl(job.id), business.industry), sender, copyOf('service')))
          }
        }

        if (kinds.has('review')) {
          const url = String(settings?.google_review_url || '').trim()
          if (/^https:\/\//i.test(url) && reviewDue(job, days('review'), zone)) {
            await deliverOptional('review', job.id, '', to, job.customer_id, applyCopy(reviewContent(job, sender, url, business.industry), sender, copyOf('review')))
          }
        }
      }
    }

    if (kinds.has('overdue')) {
      const { data: invoices } = await db
        .from('invoices')
        .select('*, customers(first_name, last_name, suburb, phone, email, address)')
        .eq('business_id', businessId)
        .in('status', ['sent', 'overdue'])
      for (const inv of invoices || []) {
        const to = emailOf(inv.customers)
        if (to && overdueDue(inv, days('overdue'), zone)) {
          await deliver('overdue', inv.id, '', to, renderAutomation(applyCopy(overdueContent(inv, sender, settings, publicInvoiceUrl(inv.public_token)), sender, copyOf('overdue')), sender))
        }
      }
    }

    if (kinds.has('visit')) {
      const tz = String((business as any).timezone || 'Australia/Sydney')
      const ymdIn = (d: Date) => {
        try {
          return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
        } catch {
          return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
        }
      }
      const asDay = (ymd: string) => {
        const [y, m, dd] = ymd.split('-').map(Number)
        return new Date(y, m - 1, dd)
      }
      const nowD = new Date()
      const today = asDay(ymdIn(nowD))
      const { data: visits } = await db
        .from('job_visits')
        .select('*, customers(first_name, last_name, email, address, suburb, state, postcode), jobs(brand, model), staff_members!job_visits_staff_id_fkey(name), customer_sites(label, address, suburb, state, postcode)')
        .eq('business_id', businessId)
        .eq('status', 'scheduled')
        .gt('start_at', nowD.toISOString())
        .lt('start_at', new Date(nowD.getTime() + (days('visit') + 2) * 86400000).toISOString())
      // Reminders sent by hand count too, so nobody is told twice
      const ids = (visits || []).map(v => v.id as string)
      const { data: manual } = ids.length ? await db.from('visit_reminders').select('visit_id, for_start').in('visit_id', ids) : { data: [] as { visit_id: string; for_start: string }[] }
      const manualSent = new Set((manual || []).map(m => `${m.visit_id}:${new Date(m.for_start).toISOString()}`))
      for (const v of visits || []) {
        const to = emailOf(v.customers)
        const startIso = new Date(v.start_at).toISOString()
        if (!to || manualSent.has(`${v.id}:${startIso}`)) continue
        if (!visitDue(v, days('visit'), today, nowD, iso => asDay(ymdIn(new Date(iso))))) continue
        const sentOk = await deliver('visit', v.id, startIso, to, renderAutomation(applyCopy(visitContent(v, sender, tz), sender, copyOf('visit')), sender))
        if (sentOk) await db.from('visit_reminders').insert({ business_id: businessId, visit_id: v.id, for_start: v.start_at, to_email: to, source: 'auto' })
      }
    }

    if (kinds.has('quote')) {
      const { data: quotes } = await db
        .from('quotes')
        .select('*, customers(first_name, last_name, email)')
        .eq('business_id', businessId)
        .eq('status', 'sent')
      for (const q of quotes || []) {
        const to = emailOf(q.customers)
        if (to && quoteDue(q, days('quote'), zone)) {
          await deliver('quote', q.id, '', to, renderAutomation(applyCopy(quoteContent(q, sender, publicQuoteUrl(q.public_token)), sender, copyOf('quote')), sender))
        }
      }
    }

    if (myCustoms.length) {
      const wantJobs = myCustoms.some(c => c.trigger === 'job_done' || c.trigger === 'last_job')
      const wantQuotes = myCustoms.some(c => c.trigger === 'quote_sent')
      const { data: cJobs } = wantJobs
        ? await db.from('jobs').select('id, customer_id, install_date, customers(first_name, email)').eq('business_id', businessId).not('install_date', 'is', null)
        : { data: [] as any[] }
      const { data: cQuotes } = wantQuotes
        ? await db.from('quotes').select('id, customer_id, status, created_at, customers(first_name, email)').eq('business_id', businessId).eq('status', 'sent')
        : { data: [] as any[] }
      // Each customer's most recent job date, for the "since their last job" trigger
      const lastJob = new Map<string, { date: string; customer: any }>()
      for (const j of (cJobs || []) as any[]) {
        const d = String(j.install_date || '')
        if (j.customer_id && d && (!lastJob.has(j.customer_id) || d > lastJob.get(j.customer_id)!.date)) lastJob.set(j.customer_id, { date: d, customer: j.customers })
      }
      for (const a of myCustoms) {
        if (a.trigger === 'job_done') {
          for (const j of (cJobs || []) as any[]) {
            const to = emailOf(j.customers)
            if (to && jobDoneDue(j, a.days, zone)) await deliverOptional('custom', j.id, a.id, to, j.customer_id, customContent(j.customers, a, sender))
          }
        } else if (a.trigger === 'quote_sent') {
          for (const q of (cQuotes || []) as any[]) {
            const to = emailOf(q.customers)
            if (to && quoteSentDue(q, a.days, zone)) await deliverOptional('custom', q.id, a.id, to, q.customer_id, customContent(q.customers, a, sender))
          }
        } else {
          for (const [customerId, last] of lastJob) {
            const to = emailOf(last.customer)
            if (to && lastJobDue(last.date, a.days, zone)) await deliverOptional('custom', customerId, `${a.id}:${last.date}`, to, customerId, customContent(last.customer, a, sender))
          }
        }
      }
    }
  }

  // Message copies are for looking back at recent emails; clear the wording after 90 days (the log rows stay)
  const cutoff = new Date(Date.now() - 90 * 86400000).toISOString()
  await Promise.all(
    ['automation_log', 'reminder_emails', 'visit_messages'].map(table =>
      db.from(table).update({ body_html: null }).lt('sent_at', cutoff).not('body_html', 'is', null)
    )
  )

  return NextResponse.json({ ok: true, businesses: byBusiness.size, sent: summary })
}
