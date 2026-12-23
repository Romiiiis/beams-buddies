import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { APP_URL, SEND_DOMAIN } from '@/lib/brand'
import { renderEmail, renderText, type EmailContent } from '@/lib/email-theme'
import { pushConfig, sendPush, serviceClient } from '@/lib/push-server'

// A staff member sets off: mark the visit and tell the business by email and phone notification.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const db = serviceClient()
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const visitId = String((await request.json().catch(() => null))?.visitId || '')
  if (!db || !token || !UUID.test(visitId)) return json({ error: 'bad_request', message: 'Please sign in again.' }, 400)

  // Asked as the person themselves, so the database decides whether this is their job
  const me = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const [{ data: job }, { data: who }] = await Promise.all([me.rpc('staff_job', { p_visit: visitId }), me.rpc('current_staff')])
  const staff = (who as { business_id: string; name: string; timezone: string }[] | null)?.[0]
  if (!job || !staff) return json({ error: 'not_allowed', message: 'You do not have access to this job.' }, 403)
  const first = job.status === 'scheduled'
  const { error } = await me.rpc('staff_set_status', { p_visit: visitId, p_status: 'on_the_way' })
  if (error) return json({ error: 'failed', message: 'That did not save. Please try again.' }, 500)
  if (!first) return json({ ok: true, told: false }) // already sent once

  const time = new Date(job.start_at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: staff.timezone })
  const where = [job.customer, job.address].filter(Boolean).join(', ')
  const title = `${staff.name} is on the way`
  const line = `${job.title} at ${time}${where ? `, ${where}` : ''}`

  const [{ data: business }, { data: owners }, { data: devices }] = await Promise.all([
    db.from('businesses').select('email').eq('id', staff.business_id).single(),
    db.from('users').select('email').eq('business_id', staff.business_id),
    db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('business_id', staff.business_id),
  ])
  const usable = (e: unknown): e is string => typeof e === 'string' && EMAIL.test(e) && !e.endsWith('@pending.jobuls.app')
  const to = usable(business?.email) ? [business.email] : (owners || []).map(o => o.email).filter(usable)

  let emailed = false
  const apiKey = process.env.RESEND_API_KEY
  if (apiKey && to.length) {
    const c: EmailContent = {
      kind: 'custom', subject: title, preheader: line, label: 'On the way', headline: title,
      greeting: 'Hi,', paragraphs: [`${staff.name} has just set off.`, line],
      closing: [], button: { text: 'Open the calendar', href: `${APP_URL}/dashboard/calendar` }, signoff: 'Jobuls',
      footer: 'You are getting this because someone on your team tapped I am on the way.',
    }
    const sender = { name: 'Jobuls' }
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `Jobuls <schedule@${SEND_DOMAIN}>`, to, subject: c.subject, html: renderEmail('letter', c, sender), text: renderText(c, sender) }),
    }).catch(() => null)
    emailed = !!sent?.ok
    if (!sent?.ok) console.error('On the way email failed:', sent?.status)
  }

  let pushed = 0
  const config = devices?.length ? await pushConfig(db) : null
  if (config) pushed = await sendPush(db, config, devices!, { title, body: line, url: '/dashboard/calendar', tag: `way-${visitId}` })

  return json({ ok: true, told: emailed || pushed > 0 })
}
