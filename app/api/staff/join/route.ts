import { createHash } from 'crypto'
import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/push-server'

// The page behind a team invite link. GET says who the invite is for; POST creates their login with the
// password they chose. A link works once.

const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const gone = () => json({ error: 'gone', message: 'This invite has expired or was already used. Ask for a new one.' }, 410)

async function invite(token: string) {
  const db = serviceClient()
  if (!db || !token) return { db, row: null }
  const { data } = await db.from('staff_logins').select('staff_id, email, user_id, invite_expires, staff_members(name, active), businesses(name)').eq('invite_hash', createHash('sha256').update(token).digest('hex')).maybeSingle()
  const row = data as any
  const ok = row && !row.user_id && row.staff_members?.active && new Date(row.invite_expires).getTime() > Date.now()
  return { db, row: ok ? row : null }
}

export async function GET(request: Request) {
  const { row } = await invite(new URL(request.url).searchParams.get('token') || '')
  if (!row) return gone()
  return json({ email: row.email, name: row.staff_members.name, business: row.businesses?.name || '' })
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const password = String(body?.password || '')
  if (password.length < 8 || password.length > 72) return json({ error: 'password', message: 'Use at least 8 characters.' }, 400)
  const { db, row } = await invite(String(body?.token || ''))
  if (!db || !row) return gone()

  const { data, error } = await db.auth.admin.createUser({ email: row.email, password, email_confirm: true })
  if (error || !data.user) {
    const taken = /already|registered|exists/i.test(error?.message || '')
    return json({ error: taken ? 'taken' : 'failed', message: taken ? 'That email already has a Jobuls account. Ask to be invited on a different email address.' : error?.message || 'Your login could not be created. Please try again.' }, 400)
  }
  const { data: linked, error: linkError } = await db.from('staff_logins').update({ user_id: data.user.id, invite_hash: null, invite_expires: null }).eq('staff_id', row.staff_id).is('user_id', null).select('staff_id')
  if (linkError || !linked?.length) {
    await db.auth.admin.deleteUser(data.user.id)
    return json({ error: 'failed', message: 'Your login could not be created. Please try again.' }, 500)
  }
  return json({ ok: true, email: row.email })
}
