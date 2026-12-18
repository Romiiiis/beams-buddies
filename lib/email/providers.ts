// Server-side only. The two mailbox providers (Google Gmail and Microsoft Outlook) behind one small interface:
// build the sign-in link, trade the code for tokens, refresh, read the messages that involve one customer, and send.
// Plain fetch calls, no SDKs. Only the messages for one customer address are ever read, never the whole mailbox.
import { SITE_URL } from '@/lib/booking-token'

export type Provider = 'google' | 'microsoft'
export type Tokens = { access_token: string; refresh_token?: string; expires_in: number }
export type InMessage = {
  id: string
  threadId: string
  direction: 'in' | 'out'
  fromEmail: string
  fromName: string
  to: string
  subject: string
  snippet: string
  text: string
  sentAt: Date
  spam: boolean
  rfcId: string
}

const GOOGLE_SCOPES = 'openid email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send'
const MS_SCOPES = 'offline_access User.Read Mail.Read Mail.Send'

export const redirectUri = (p: Provider) => `${SITE_URL}/api/email/callback/${p}`

export function providerConfigured(p: Provider) {
  return p === 'google'
    ? !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
    : !!(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET)
}

export function authUrl(p: Provider, state: string) {
  if (p === 'google') {
    const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID || '', redirect_uri: redirectUri(p), response_type: 'code', scope: GOOGLE_SCOPES, access_type: 'offline', prompt: 'consent', state })
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
  }
  const q = new URLSearchParams({ client_id: process.env.MICROSOFT_CLIENT_ID || '', redirect_uri: redirectUri(p), response_type: 'code', response_mode: 'query', scope: MS_SCOPES, prompt: 'select_account', state })
  return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${q}`
}

async function tokenCall(p: Provider, params: Record<string, string>): Promise<Tokens> {
  const url = p === 'google' ? 'https://oauth2.googleapis.com/token' : 'https://login.microsoftonline.com/common/oauth2/v2.0/token'
  const id = p === 'google' ? process.env.GOOGLE_CLIENT_ID : process.env.MICROSOFT_CLIENT_ID
  const secret = p === 'google' ? process.env.GOOGLE_CLIENT_SECRET : process.env.MICROSOFT_CLIENT_SECRET
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id || '', client_secret: secret || '', ...params }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) throw new Error(data.error || `token_${res.status}`)
  return { access_token: data.access_token, refresh_token: data.refresh_token, expires_in: Number(data.expires_in) || 3600 }
}

export const exchangeCode = (p: Provider, code: string) => tokenCall(p, { grant_type: 'authorization_code', code, redirect_uri: redirectUri(p) })
export const refreshTokens = (p: Provider, refresh: string) => tokenCall(p, { grant_type: 'refresh_token', refresh_token: refresh })

/** The mailbox address that just signed in. */
export async function profileEmail(p: Provider, access: string): Promise<string> {
  const res = p === 'google'
    ? await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers: { Authorization: `Bearer ${access}` } })
    : await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', { headers: { Authorization: `Bearer ${access}` } })
  const d = await res.json().catch(() => ({}))
  const email = String(p === 'google' ? d.emailAddress : d.mail || d.userPrincipalName || '').trim().toLowerCase()
  if (!res.ok || !email.includes('@')) throw new Error('profile_failed')
  return email
}

// ---------- reading ----------

const clean = (s: string, max: number) => s.replace(/\u0000/g, '').slice(0, max)

export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** "Jane Smith <jane@x.com>" -> { name, email } */
export function parseAddress(raw: string): { name: string; email: string } {
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  return m ? { name: m[1].trim(), email: m[2].trim().toLowerCase() } : { name: '', email: raw.trim().toLowerCase() }
}

type GPart = { mimeType?: string; body?: { data?: string }; parts?: GPart[] }
function gmailBody(part: GPart | undefined): { text: string; html: string } {
  const out = { text: '', html: '' }
  const walk = (p?: GPart) => {
    if (!p) return
    const data = p.body?.data ? Buffer.from(p.body.data, 'base64url').toString('utf8') : ''
    if (p.mimeType === 'text/plain' && data && !out.text) out.text = data
    if (p.mimeType === 'text/html' && data && !out.html) out.html = data
    p.parts?.forEach(walk)
  }
  walk(part)
  return out
}

export function parseGmailMessage(m: any, myEmail: string): InMessage | null {
  const headers: Record<string, string> = {}
  for (const h of m?.payload?.headers || []) headers[String(h.name).toLowerCase()] = String(h.value)
  if (!m?.id || !headers.from) return null
  if ((m.labelIds || []).includes('TRASH')) return null
  const from = parseAddress(headers.from)
  const body = gmailBody(m.payload)
  const text = clean(body.text || htmlToText(body.html), 60000)
  return {
    id: String(m.id),
    threadId: String(m.threadId || m.id),
    direction: from.email === myEmail.toLowerCase() ? 'out' : 'in',
    fromEmail: from.email,
    fromName: clean(from.name, 200),
    to: clean(headers.to || '', 2000),
    subject: clean(headers.subject || '', 998),
    snippet: clean(String(m.snippet || text).replace(/\s+/g, ' ').trim(), 400),
    text,
    sentAt: new Date(Number(m.internalDate) || Date.parse(headers.date || '') || Date.now()),
    spam: (m.labelIds || []).includes('SPAM'),
    rfcId: clean(headers['message-id'] || '', 998),
  }
}

export function parseGraphMessage(m: any, myEmail: string, junkFolderId = ''): InMessage | null {
  if (!m?.id || m.isDraft) return null
  const from = String(m.from?.emailAddress?.address || '').toLowerCase()
  const bodyIsHtml = String(m.body?.contentType || '').toLowerCase() === 'html'
  const text = clean(bodyIsHtml ? htmlToText(String(m.body?.content || '')) : String(m.body?.content || ''), 60000)
  return {
    id: String(m.id),
    threadId: String(m.conversationId || m.id),
    direction: from === myEmail.toLowerCase() ? 'out' : 'in',
    fromEmail: from,
    fromName: clean(String(m.from?.emailAddress?.name || ''), 200),
    to: clean((m.toRecipients || []).map((r: any) => r?.emailAddress?.address).filter(Boolean).join(', '), 2000),
    subject: clean(String(m.subject || ''), 998),
    snippet: clean(String(m.bodyPreview || text).replace(/\s+/g, ' ').trim(), 400),
    text,
    sentAt: new Date(m.sentDateTime || m.receivedDateTime || Date.now()),
    spam: !!junkFolderId && m.parentFolderId === junkFolderId,
    rfcId: clean(String(m.internetMessageId || ''), 998),
  }
}

/** Messages to or from one customer address in the last 120 days (newest 25). */
export async function fetchCustomerMessages(p: Provider, access: string, myEmail: string, customerEmail: string): Promise<InMessage[]> {
  const addr = customerEmail.trim().toLowerCase()
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(addr)) return []
  const auth = { Authorization: `Bearer ${access}` }

  if (p === 'google') {
    // includeSpamTrash: replies that Gmail files under Spam still show up here (deleted mail is skipped below)
    const q = new URLSearchParams({ q: `(from:${addr} OR to:${addr}) newer_than:120d`, maxResults: '25', includeSpamTrash: 'true' })
    const list = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?${q}`, { headers: auth })
    if (!list.ok) throw new Error(`gmail_list_${list.status}`)
    const ids: string[] = ((await list.json()).messages || []).map((m: any) => m.id)
    const msgs = await Promise.all(ids.map(async id => {
      const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, { headers: auth })
      return r.ok ? parseGmailMessage(await r.json(), myEmail) : null
    }))
    return msgs.filter((m): m is InMessage => !!m)
  }

  const q = new URLSearchParams({
    $search: `"participants:${addr}"`,
    $top: '25',
    $select: 'id,conversationId,subject,bodyPreview,body,from,toRecipients,sentDateTime,receivedDateTime,isDraft,parentFolderId,internetMessageId',
  })
  const junk = await fetch('https://graph.microsoft.com/v1.0/me/mailFolders/junkemail?$select=id', { headers: auth }).then(r => (r.ok ? r.json() : null)).catch(() => null)
  const junkId = String(junk?.id || '')
  const res = await fetch(`https://graph.microsoft.com/v1.0/me/messages?${q}`, { headers: { ...auth, Prefer: 'outlook.body-content-type="text"' } })
  if (!res.ok) throw new Error(`graph_list_${res.status}`)
  const cutoff = Date.now() - 120 * 86400000
  return ((await res.json()).value || [])
    .map((m: any) => parseGraphMessage(m, myEmail, junkId))
    .filter((m: InMessage | null): m is InMessage => !!m && m.sentAt.getTime() >= cutoff)
}

// ---------- sending ----------

const mimeHeader = (s: string) => (/^[\x20-\x7E]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`)
const noBreaks = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

/** The raw message Gmail's send call wants, base64url encoded. */
export function buildRawMime(o: { from: string; to: string; subject: string; text: string; inReplyTo?: string }): string {
  const lines = [
    `From: ${noBreaks(o.from)}`,
    `To: ${noBreaks(o.to)}`,
    `Subject: ${mimeHeader(noBreaks(o.subject))}`,
    ...(o.inReplyTo ? [`In-Reply-To: ${noBreaks(o.inReplyTo)}`, `References: ${noBreaks(o.inReplyTo)}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    o.text.replace(/\r?\n/g, '\r\n').replace(/^(.{900})/gm, '$1\r\n'),
  ]
  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url')
}

export type SendArgs = { access: string; from: string; to: string; subject: string; text: string; replyToMessageId?: string; replyToRfcId?: string; threadId?: string }

export async function sendMail(p: Provider, a: SendArgs): Promise<{ id: string; threadId: string | null } | null> {
  const auth = { Authorization: `Bearer ${a.access}`, 'Content-Type': 'application/json' }
  if (p === 'google') {
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', headers: auth,
      body: JSON.stringify({ raw: buildRawMime({ from: a.from, to: a.to, subject: a.subject, text: a.text, inReplyTo: a.replyToRfcId }), ...(a.threadId ? { threadId: a.threadId } : {}) }),
    })
    if (!res.ok) throw new Error(`gmail_send_${res.status}`)
    // Gmail answers with the new message's id, so it can be shown straight away
    const sent = (await res.json().catch(() => null)) as { id?: string; threadId?: string } | null
    return sent?.id ? { id: sent.id, threadId: sent.threadId || null } : null
  }
  // Outlook: answer inside the conversation when replying, otherwise send a fresh message
  const res = a.replyToMessageId
    ? await fetch(`https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(a.replyToMessageId)}/reply`, { method: 'POST', headers: auth, body: JSON.stringify({ comment: a.text }) })
    : await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
        method: 'POST', headers: auth,
        body: JSON.stringify({ message: { subject: noBreaks(a.subject), body: { contentType: 'Text', content: a.text }, toRecipients: [{ emailAddress: { address: a.to } }] }, saveToSentItems: true }),
      })
  if (!res.ok) throw new Error(`graph_send_${res.status}`)
  return null
}
