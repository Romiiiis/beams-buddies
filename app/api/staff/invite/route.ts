import { createHash, randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { SITE_URL } from '@/lib/booking-token'
import { SEND_DOMAIN } from '@/lib/brand'
import { renderEmail, renderText, type EmailContent } from '@/lib/email-theme'
import { serviceClient, signedIn } from '@/lib/push-server'

// The owner gives a team member their own login (POST), or takes it away (DELETE).
// The invite link only ever goes to the team member's email, so only the holder of that inbox can use it.

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function owner(request: Request) {
  const db = serviceClient()
  if (!db) return { error: json({ error: 'not_configured', message: 'Team logins are not switched on yet.' }, 503) }
  const who = await signedIn(db, request)
  if (!who) return { error: json({ error: 'unauthorized', message: 'Please sign in again.' }, 401) }
  const staffId = String((await request.json().catch(() => null))?.staffId || '')
  const { data: staff } = await db.from('staff_members').select('id, name, email, active').eq('id', staffId).eq('business_id', who.businessId).maybeSingle()
  if (!staff) return { error: json({ error: 'not_found', message: 'Team member not found.' }, 404) }
  const { data: login } = await db.from('staff_logins').select('user_id, invite_expires').eq('staff_id', staff.id).maybeSingle()
  return { db, businessId: who.businessId, staff, login }
}

export async function POST(request: Request) {
  const o = await owner(request)
  if (o.error) return o.error
  const { db, businessId, staff, login } = o
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return json({ error: 'not_configured', message: 'Email is not switched on yet.' }, 503)
  const email = String(staff.email || '').trim().toLowerCase()
  if (!staff.active) return json({ error: 'inactive', message: 'Tick “On the team” and save first.' }, 400)
  if (!EMAIL.test(email)) return json({ error: 'no_email', message: 'Add their email address and save first.' }, 400)
  if (login?.user_id) return json({ error: 'already', message: 'They already have a login.' }, 400)

  // The plan's team size counts everyone who can sign in, the owner included
  const { data: biz } = await db.from('businesses').select('name, team_band').eq('id', businessId).single()
  const [{ data: band }, { count }] = await Promise.all([
    db.from('team_bands').select('max_users').eq('band', biz?.team_band || 'solo').maybeSingle(),
    db.from('staff_logins').select('staff_id', { count: 'exact', head: true }).eq('business_id', businessId).neq('staff_id', staff.id),
  ])
  if (band?.max_users != null && 2 + (count || 0) > band.max_users) {
    return json({ error: 'seats', message: band.max_users === 1 ? 'Your plan is for one person. Change your team size on the Plans page to invite staff.' : `Your plan covers ${band.max_users} people and they are all taken. Change your team size on the Plans page.` }, 403)
  }

  const token = randomBytes(32).toString('base64url')
  const { error } = await db.from('staff_logins').upsert({ staff_id: staff.id, business_id: businessId, email, invite_hash: createHash('sha256').update(token).digest('hex'), invite_expires: new Date(Date.now() + 7 * 86400000).toISOString() })
  if (error) return json({ error: 'failed', message: 'The invite could not be saved. Please try again.' }, 500)

  const name = String(biz?.name || '').trim() || 'Your employer'
  const c: EmailContent = {
    kind: 'custom',
    subject: `${name} added you to Jobuls`,
    preheader: 'Choose a password to see your jobs.',
    label: 'Team invite',
    headline: 'See your jobs in Jobuls',
    greeting: `Hi ${String(staff.name).trim().split(/\s+/)[0]},`,
    paragraphs: [`${name} has given you a Jobuls login. Use the button below to choose a password, then you can see your scheduled jobs, add photos and leave notes. The link works for 7 days.`],
    closing: ['If you were not expecting this, you can ignore this email.'],
    button: { text: 'Set up my login', href: `${SITE_URL}/join?token=${token}` },
    signoff: 'Jobuls',
    footer: `You are getting this because ${name} invited you.`,
  }
  const sender = { name: 'Jobuls' }
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `Jobuls <accounts@${SEND_DOMAIN}>`, to: [email], subject: c.subject, html: renderEmail('letter', c, sender), text: renderText(c, sender) }),
  }).catch(() => null)
  if (!sent?.ok) return json({ error: 'send_failed', message: 'The invite email could not be sent. Please try again.' }, 502)
  return json({ ok: true, email })
}

export async function DELETE(request: Request) {
  const o = await owner(request)
  if (o.error) return o.error
  const { db, staff, login } = o
  if (login?.user_id) {
    // Never delete an account that owns a business
    const { data: ownsOne } = await db.from('users').select('id').eq('id', login.user_id).maybeSingle()
    if (!ownsOne) {
      const { error } = await db.auth.admin.deleteUser(login.user_id)
      if (error) return json({ error: 'failed', message: 'Their access could not be removed. Please try again.' }, 500)
    }
  }
  const { error } = await db.from('staff_logins').delete().eq('staff_id', staff.id)
  if (error) return json({ error: 'failed', message: 'Their access could not be removed. Please try again.' }, 500)
  return json({ ok: true })
}
