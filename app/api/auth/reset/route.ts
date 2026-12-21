import { createHash } from 'crypto'
import { NextResponse } from 'next/server'
import { EMAIL_STYLE } from '@/lib/automation-email'
import { SITE_URL } from '@/lib/booking-token'
import { renderEmail, renderText, type EmailContent } from '@/lib/email-theme'
import { serviceClient } from '@/lib/push-server'

// "Forgot password?": Jobyra sends the email itself (not Supabase). The answer is the same whether or not
// the address has an account, and one address can only ask once a minute.

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  const db = serviceClient()
  const apiKey = process.env.RESEND_API_KEY
  if (!db || !apiKey) return json({ error: 'not_configured', message: 'Password reset is not switched on yet.' }, 503)
  const email = String((await request.json().catch(() => null))?.email || '').trim().toLowerCase()
  if (!EMAIL.test(email) || email.length > 200) return json({ error: 'bad_request', message: 'Enter your email address.' }, 400)

  const hash = createHash('sha256').update(email).digest('hex')
  const { data: last } = await db.from('password_reset_requests').select('sent_at').eq('email_hash', hash).maybeSingle()
  if (last && Date.now() - new Date(last.sent_at).getTime() < 60000) return json({ ok: true })
  await db.from('password_reset_requests').upsert({ email_hash: hash, sent_at: new Date().toISOString() })

  const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email })
  const token = data?.properties?.hashed_token
  if (error || !token) return json({ ok: true })

  const c: EmailContent = {
    kind: 'custom',
    subject: 'Reset your Jobyra password',
    preheader: 'Choose a new password for your Jobyra account.',
    label: 'Password reset',
    headline: 'Choose a new password',
    greeting: 'Hi,',
    paragraphs: ['Someone asked to reset the password for your Jobyra account. Use the button below to choose a new one. The link works once and expires after an hour.'],
    closing: ['If this was not you, ignore this email. Your password stays the same.'],
    button: { text: 'Choose a new password', href: `${SITE_URL}/reset-password?token_hash=${encodeURIComponent(token)}` },
    signoff: 'Jobyra',
    footer: 'You are getting this because a password reset was requested for this address.',
  }
  const sender = { name: 'Jobyra', logoUrl: `${SITE_URL}/jobyra-logo.png` }
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Jobyra <accounts@mail.jobyra.app>', to: [email], subject: c.subject, html: renderEmail(EMAIL_STYLE, c, sender), text: renderText(c, sender) }),
  }).catch(() => null)
  if (!sent?.ok) {
    await db.from('password_reset_requests').delete().eq('email_hash', hash)
    return json({ error: 'send_failed', message: 'The email could not be sent. Please try again.' }, 502)
  }
  return json({ ok: true })
}
