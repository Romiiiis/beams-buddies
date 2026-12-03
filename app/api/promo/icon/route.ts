import sharp from 'sharp'
import { PROMO_ICON_NAMES, promoIconSvg, type PromoIconName } from '@/lib/promo-icons'

// Public. Draws one promotional-email icon as a PNG in the requested colour (?name=snowflake&color=0085C4).
// Only the fixed icon names and a six-digit colour are accepted, and the result is cached for a year.

export async function GET(request: Request) {
  const url = new URL(request.url)
  const name = url.searchParams.get('name') || ''
  const color = (url.searchParams.get('color') || '0085C4').replace('#', '')
  if (!(PROMO_ICON_NAMES as readonly string[]).includes(name) || !/^[0-9a-f]{6}$/i.test(color)) return new Response('Not found', { status: 404 })
  const png = await sharp(Buffer.from(promoIconSvg(name as PromoIconName, '#' + color)), { density: 300 }).resize(96, 96).png().toBuffer()
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' } })
}
