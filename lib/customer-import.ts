// Reading a customer list out of a spreadsheet (CSV or Excel). No imports, so it also runs in Node tests.

export const IMPORT_FIELDS = [
  { key: 'first_name', label: 'First name', match: /^(first ?name|given ?name|first|fname)$/ },
  { key: 'last_name', label: 'Last name', match: /^(last ?name|surname|family ?name|last|lname)$/ },
  { key: 'full_name', label: 'Full name (one column)', match: /^(name|full ?name|customer|customer ?name|client|client ?name|contact|contact ?name|display ?name)$/ },
  { key: 'company', label: 'Business name', match: /^(company|company ?name|business|business ?name|organisation|organization)$/ },
  { key: 'email', label: 'Email', match: /e-?mail/ },
  { key: 'phone', label: 'Phone', match: /^(mobile|mobile ?(phone|number)|cell|phone|phone ?number|telephone|contact ?number|ph)$/ },
  { key: 'phone2', label: 'Second phone', match: /^(phone ?2|home ?phone|work ?phone|other ?phone|landline)$/ },
  { key: 'address', label: 'Street address', match: /^(address|street|street ?address|address ?(line)? ?1|billing ?address|site ?address|property ?address)$/ },
  { key: 'address2', label: 'Address line 2', match: /^(address ?(line)? ?2|unit)$/ },
  { key: 'suburb', label: 'Suburb', match: /^(suburb|city|town|locality|suburb\/city|billing ?(city|suburb))$/ },
  { key: 'state', label: 'State', match: /^(state|region|province|billing ?state)$/ },
  { key: 'postcode', label: 'Postcode', match: /^(post ?code|postal ?code|zip|zip ?code|billing ?(postcode|postal ?code))$/ },
  { key: 'notes', label: 'Notes', match: /^(notes?|comments?|description)$/ },
] as const

export type ImportField = (typeof IMPORT_FIELDS)[number]['key']
/** Which column each field comes from; -1 means none. */
export type Mapping = Record<ImportField, number>

export type ImportedCustomer = {
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  address: string | null
  suburb: string | null
  state?: string
  postcode: string | null
  notes: string | null
}

export const MAX_ROWS = 5000

// ── CSV ──────────────────────────────────────────────────────────────────────

/** Comma, semicolon or tab, whichever the first line uses most. */
function delimiterOf(text: string): string {
  const first = text.slice(0, text.search(/\r|\n/) >>> 0).replace(/"[^"]*"/g, '')
  return [',', ';', '\t'].map(d => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0]
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const sep = delimiterOf(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    } else if (c === '"' && cell === '') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''
      rows.push(row); row = []
    } else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(v => v.trim() !== ''))
}

// ── Excel (.xlsx is a zip of XML files) ──────────────────────────────────────

async function unzip(buffer: ArrayBuffer, wanted: (name: string) => boolean): Promise<Record<string, string>> {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const text = new TextDecoder()
  let end = -1
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break }
  }
  if (end < 0) throw new Error('not_a_spreadsheet')
  const out: Record<string, string> = {}
  let at = view.getUint32(end + 16, true)
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('not_a_spreadsheet')
    const method = view.getUint16(at + 10, true)
    const size = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    const local = view.getUint32(at + 42, true)
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    if (!wanted(name)) continue
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
    const data = bytes.slice(start, start + size)
    out[name] = method === 0
      ? text.decode(data)
      : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
  }
  return out
}

const xmlText = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()])

/** The text inside every <t> of a shared string or inline string, leaving out phonetic guides. */
const stringOf = (xml: string) => xmlText([...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(''))

const columnOf = (ref: string) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

export async function readXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buffer, name => name === 'xl/workbook.xml' || name === 'xl/_rels/workbook.xml.rels' || name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/[^/]+\.xml$/.test(name))
  const shared = [...(files['xl/sharedStrings.xml'] || '').matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m => stringOf(m[1]))

  // The first tab in the workbook, which is not always sheet1.xml
  const firstId = files['xl/workbook.xml']?.match(/<sheet\s[^>]*r:id="([^"]+)"/)?.[1]
  const rel = [...(files['xl/_rels/workbook.xml.rels'] || '').matchAll(/<Relationship\s[^>]*>/g)].map(m => m[0]).find(r => r.includes(`Id="${firstId}"`))
  const target = rel?.match(/Target="\/?(?:xl\/)?([^"]+)"/)?.[1]
  const sheet = (target && files[`xl/${target}`]) || files[Object.keys(files).filter(n => n.startsWith('xl/worksheets/')).sort()[0]]
  if (!sheet) throw new Error('not_a_spreadsheet')

  const rows: string[][] = []
  for (const row of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = []
    for (const cell of row[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, attrs, body = ''] = cell
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1]
      const type = attrs.match(/t="(\w+)"/)?.[1]
      const raw = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] ?? ''
      let value = type === 's' ? shared[Number(raw)] || '' : type === 'inlineStr' ? stringOf(body) : xmlText(raw)
      // Long numbers such as phone numbers can be stored as 4.12345678E8
      if (!type && /^\d(\.\d+)?E\+?\d+$/i.test(value)) value = String(Number(value))
      const col = ref ? columnOf(ref) : cells.length
      if (col < 200) cells[col] = value
    }
    const filled = Array.from(cells, v => v || '')
    if (filled.some(v => v.trim() !== '')) rows.push(filled)
    if (rows.length > MAX_ROWS + 1) break
  }
  return rows
}

// ── Turning rows into customers ──────────────────────────────────────────────

const tidyHeader = (h: string) => h.toLowerCase().replace(/[_\-*:]+/g, ' ').replace(/\s+/g, ' ').trim()

export function guessMapping(headers: string[]): Mapping {
  const clean = headers.map(tidyHeader)
  const used = new Set<number>()
  const mapping = {} as Mapping
  for (const field of IMPORT_FIELDS) {
    // A mobile number is more use than a landline, so it wins when a sheet has both
    let at = field.key === 'phone' ? clean.findIndex((h, i) => !used.has(i) && /mobile|cell/.test(h)) : -1
    if (at < 0) at = clean.findIndex((h, i) => !used.has(i) && field.match.test(h))
    mapping[field.key] = at
    if (at >= 0) used.add(at)
  }
  // "Name" beside separate first and last names is nearly always the business
  if (mapping.first_name >= 0 && mapping.last_name >= 0) mapping.full_name = -1
  return mapping
}

const BUSINESS_NAME = /\b(pty|ltd|limited|inc|llc|group|services|strata|company|co)\b|&| and /i

export function splitName(full: string): [string, string] {
  const name = full.replace(/\s+/g, ' ').trim()
  const comma = name.match(/^([^,]+),\s*([^,]+)$/)
  if (comma && !BUSINESS_NAME.test(name)) return [comma[2], comma[1]]
  if (BUSINESS_NAME.test(name)) return [name, '']
  const space = name.indexOf(' ')
  return space < 0 ? [name, ''] : [name.slice(0, space), name.slice(space + 1)]
}

/** Spreadsheets drop the leading zero from Australian numbers; this puts it back. */
export function tidyPhone(value: string): string {
  const v = value.trim().replace(/\.0$/, '')
  return /^[23478]\d{8}$/.test(v) ? `0${v}` : v
}

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/
const cut = (v: string, max: number) => v.slice(0, max)

export function toCustomers(rows: string[][], mapping: Mapping): { customers: ImportedCustomer[]; unnamed: number } {
  const customers: ImportedCustomer[] = []
  let unnamed = 0
  for (const row of rows) {
    const get = (f: ImportField) => (mapping[f] >= 0 ? String(row[mapping[f]] ?? '').trim() : '')
    let first = get('first_name')
    let last = get('last_name')
    const company = get('company')
    const notes = [get('notes')]
    if (!first && !last && get('full_name')) [first, last] = splitName(get('full_name'))
    if (!first && last) { first = last; last = '' }
    if (!first && company) first = company
    else if (company && company !== `${first} ${last}`.trim()) notes.push(`Business: ${company}`)
    if (!first) { unnamed += 1; continue }

    const emails = get('email').split(/[;,\s]+/).filter(Boolean)
    const email = emails.find(e => EMAIL.test(e)) || ''
    if (emails.length && !email) notes.push(`Email in spreadsheet: ${get('email')}`)
    else if (emails.length > 1) notes.push(`Other email: ${emails.filter(e => e !== email).join(', ')}`)

    const phone = tidyPhone(get('phone') || get('phone2'))
    if (get('phone') && get('phone2') && tidyPhone(get('phone2')) !== phone) notes.push(`Other phone: ${tidyPhone(get('phone2'))}`)

    const state = get('state')
    let postcode = get('postcode').replace(/\.0$/, '')
    if (/^\d{3}$/.test(postcode)) postcode = `0${postcode}`
    const address = [get('address2'), get('address')].filter(Boolean).join(', ')

    customers.push({
      first_name: cut(first, 120),
      last_name: cut(last, 120),
      email: email ? cut(email.toLowerCase(), 200) : null,
      phone: phone ? cut(phone, 40) : null,
      address: address ? cut(address, 300) : null,
      suburb: get('suburb') ? cut(get('suburb'), 120) : null,
      ...(state ? { state: cut(state.length <= 3 ? state.toUpperCase() : state, 40) } : {}),
      postcode: postcode ? cut(postcode, 12) : null,
      notes: cut(notes.filter(Boolean).join('\n'), 2000) || null,
    })
  }
  return { customers, unnamed }
}

type Known = { first_name?: string | null; last_name?: string | null; email?: string | null; phone?: string | null; address?: string | null }

const word = (v: string | null | undefined) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim()
const digits = (v: string | null | undefined) => String(v || '').replace(/\D/g, '').slice(-9)

/**
 * Leaves out anyone already on file (or listed twice): the same name with the same email, phone or address. A row with
 * no contact details at all counts as the same person on the name alone.
 */
export function newOnly(incoming: ImportedCustomer[], existing: Known[]): { fresh: ImportedCustomer[]; duplicates: number } {
  const byName = new Map<string, Known[]>()
  const nameOf = (c: Known) => word(`${c.first_name || ''} ${c.last_name || ''}`)
  const remember = (c: Known) => {
    const list = byName.get(nameOf(c))
    if (list) list.push(c)
    else byName.set(nameOf(c), [c])
  }
  existing.forEach(remember)
  const fresh: ImportedCustomer[] = []
  let duplicates = 0
  for (const c of incoming) {
    const bare = !c.email && !c.phone && !c.address
    const match = (byName.get(nameOf(c)) || []).some(k =>
      bare ||
      (!!c.email && word(k.email) === word(c.email)) ||
      (!!c.phone && digits(k.phone) === digits(c.phone)) ||
      (!!c.address && word(k.address) === word(c.address)))
    if (match) duplicates += 1
    else { fresh.push(c); remember(c) }
  }
  return { fresh, duplicates }
}
