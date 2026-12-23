import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { MAX_PHOTOS_PER_VISIT, PHOTO_BUCKET, photoPaths } from '@/lib/photos'
import { serviceClient } from '@/lib/push-server'

// Photos for a staff member. They have no direct access to storage: every request first asks the database, as
// that person, whether they are on the visit.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BYTES = 3_500_000
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function allowed(request: Request, visitId: string) {
  const db = serviceClient()
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!db || !token || !UUID.test(visitId)) return null
  const me = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: job } = await me.rpc('staff_job', { p_visit: visitId })
  if (!job) return null
  const { data: visit } = await db.from('job_visits').select('business_id').eq('id', visitId).single()
  return visit ? { db, businessId: visit.business_id as string } : null
}

const no = () => json({ error: 'not_allowed', message: 'You do not have access to this job.' }, 403)

export async function GET(request: Request) {
  const visitId = new URL(request.url).searchParams.get('visit') || ''
  const a = await allowed(request, visitId)
  if (!a) return no()
  const { data: rows } = await a.db.from('visit_photos').select('id, path, thumb_path').eq('visit_id', visitId).order('created_at')
  if (!rows?.length) return json({ photos: [] })
  const { data: urls } = await a.db.storage.from(PHOTO_BUCKET).createSignedUrls(rows.flatMap(r => [r.path, r.thumb_path]), 3600)
  const url = new Map((urls || []).map(u => [u.path, u.signedUrl]))
  return json({ photos: rows.map(r => ({ id: r.id, url: url.get(r.path), thumb: url.get(r.thumb_path) })) })
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null)
  const visitId = String(form?.get('visit') || '')
  const full = form?.get('full')
  const thumb = form?.get('thumb')
  if (!(full instanceof Blob) || !(thumb instanceof Blob)) return json({ error: 'bad_request', message: 'No photo received.' }, 400)
  const a = await allowed(request, visitId)
  if (!a) return no()
  for (const file of [full, thumb]) {
    const head = new Uint8Array(await file.slice(0, 3).arrayBuffer())
    if (file.size > MAX_BYTES || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return json({ error: 'bad_photo', message: 'That photo could not be used.' }, 400)
  }
  const { count } = await a.db.from('visit_photos').select('id', { count: 'exact', head: true }).eq('visit_id', visitId)
  if ((count || 0) >= MAX_PHOTOS_PER_VISIT) return json({ error: 'full', message: `A visit can hold up to ${MAX_PHOTOS_PER_VISIT} photos.` }, 400)

  const id = crypto.randomUUID()
  const names = photoPaths(a.businessId, visitId, id)
  const bucket = a.db.storage.from(PHOTO_BUCKET)
  const failed = () => json({ error: 'failed', message: 'The photo could not be saved.' }, 500)
  if ((await bucket.upload(names.path, full, { contentType: 'image/jpeg' })).error) return failed()
  if ((await bucket.upload(names.thumb, thumb, { contentType: 'image/jpeg' })).error) { await bucket.remove([names.path]); return failed() }
  const size = (v: FormDataEntryValue | null | undefined) => Math.min(10000, Math.max(0, Math.round(Number(v)) || 0)) || null
  const { error } = await a.db.from('visit_photos').insert({ id, business_id: a.businessId, visit_id: visitId, path: names.path, thumb_path: names.thumb, width: size(form?.get('width')), height: size(form?.get('height')) })
  if (error) { await bucket.remove([names.path, names.thumb]); return failed() }
  return json({ ok: true })
}
