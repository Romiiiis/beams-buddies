import { timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { pushConfig, sendPush, serviceClient, type PushMessage } from '@/lib/push-server'

// The database calls this when something happens that is worth a phone notification. It sends only the kind and id of
// the row; everything in the message is read here from the database itself.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const money = (n: unknown) => `$${Number(n || 0).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const name = (c: any) => [c?.first_name, c?.last_name].filter(Boolean).join(' ') || 'A customer'

function same(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

type Db = NonNullable<ReturnType<typeof serviceClient>>

async function describe(db: Db, type: string, id: string): Promise<{ businessId: string; message: PushMessage } | null> {
  if (type === 'card') {
    const { data } = await db.from('invoice_payments').select('business_id, invoice_id, amount, invoices(invoice_number, customers(first_name, last_name))').eq('id', id).single()
    const p = data as any
    return p && { businessId: p.business_id, message: { title: `${name(p.invoices?.customers)} paid by card`, body: `${p.invoices?.invoice_number || 'Invoice'} · ${money(p.amount)}`, url: `/dashboard/invoices?open=${p.invoice_id}` } }
  }
  if (type === 'paid') {
    const { data } = await db.from('invoices').select('business_id, invoice_number, total, amount_paid, customers(first_name, last_name)').eq('id', id).single()
    const i = data as any
    return i && { businessId: i.business_id, message: { title: `${name(i.customers)} says they have paid`, body: `${i.invoice_number} · ${money(Math.max(0, Number(i.total) - Number(i.amount_paid || 0)))}`, url: `/dashboard/invoices?open=${id}` } }
  }
  if (type === 'quote') {
    const { data } = await db.from('quotes').select('business_id, quote_number, status, responded_name, customers(first_name, last_name)').eq('id', id).single()
    const q = data as any
    if (!q) return null
    const verb = q.status === 'accepted' ? 'accepted' : q.status === 'declined' ? 'declined' : 'replied to'
    return { businessId: q.business_id, message: { title: `${q.responded_name || name(q.customers)} ${verb} a quote`, body: q.quote_number, url: `/dashboard/quotes?open=${id}` } }
  }
  if (type === 'booking') {
    const { data } = await db.from('job_visits').select('business_id, start_at, customers(first_name, last_name), businesses(timezone)').eq('id', id).single()
    const v = data as any
    if (!v) return null
    const when = new Date(v.start_at)
      .toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: v.businesses?.timezone || 'Australia/Sydney' })
      .replace(',', '')
    return { businessId: v.business_id, message: { title: `${name(v.customers)} booked online`, body: when, url: `/dashboard/calendar?visit=${id}` } }
  }
  if (type === 'lead') {
    // All columns, so this keeps working whether or not the receptionist columns exist yet
    const { data } = await db.from('leads').select('*').eq('id', id).single()
    const l = data as any
    if (!l) return null
    const body = [String(l.job_type || '').replace(/_/g, ' '), l.suburb].filter(Boolean).join(' · ') || 'To call back'
    const title = l.urgent ? `Urgent: call back ${l.customer_name || 'a caller'}` : `New enquiry from ${l.customer_name || 'a caller'}`
    return { businessId: l.business_id, message: { title, body, url: `/dashboard/leads?open=${id}` } }
  }
  return null
}

export async function POST(request: Request) {
  const db = serviceClient()
  if (!db) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  const config = await pushConfig(db)
  if (!config) return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  if (!same(request.headers.get('x-push-secret') || '', config.hook_secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const payload = await request.json().catch(() => null)
  const type = String(payload?.type || '')
  const id = String(payload?.id || '')
  if (!UUID.test(id)) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

  const found = await describe(db, type, id)
  if (!found?.businessId) return NextResponse.json({ sent: 0 })
  const { data: devices } = await db.from('push_subscriptions').select('endpoint, p256dh, auth').eq('business_id', found.businessId)
  const sent = await sendPush(db, config, devices || [], { ...found.message, tag: `${type}:${id}` })
  return NextResponse.json({ sent })
}
