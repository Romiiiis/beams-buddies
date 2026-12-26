'use client'

import React, { useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { BTN, FIELD_LINE, LABEL, LINE, Modal, RED, TEAL_DARK, TEXT, TEXT2, TEXT3 } from '@/components/forms'
import { Select } from '@/components/Select'
import { IMPORT_FIELDS, MAX_ROWS, type ImportField, type Mapping, guessMapping, newOnly, parseCsv, readXlsx, toCustomers } from '@/lib/customer-import'

type Sheet = { headers: string[]; rows: string[][]; existing: Record<string, string | null>[] }

const TEMPLATE = 'First name,Last name,Email,Phone,Street address,Suburb,State,Postcode,Notes\r\n'

/** Everyone already on file, a page at a time, so the duplicate check sees the whole list. */
async function everyone(businessId: string) {
  const all: Record<string, string | null>[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('customers').select('first_name, last_name, email, phone, address').eq('business_id', businessId).order('id').range(from, from + 999)
    if (error) throw error
    all.push(...((data as Record<string, string | null>[]) || []))
    if (!data || data.length < 1000) return all
  }
}

export function ImportCustomers({ businessId, onClose, onImported }: { businessId: string; onClose: () => void; onImported: () => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [mapping, setMapping] = useState<Mapping | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [added, setAdded] = useState<number | null>(null)

  async function open(file: File | undefined) {
    if (!file) return
    setError('')
    if (file.size > 10 * 1024 * 1024) return setError('That file is over 10 MB. Split it into smaller files and import them one at a time.')
    if (/\.(xls|numbers)$/i.test(file.name)) return setError('That is an older or Apple format. Open it and save it as Excel (.xlsx) or CSV, then choose it again.')
    setBusy('Reading the file...')
    try {
      const rows = /\.xlsx$/i.test(file.name) ? await readXlsx(await file.arrayBuffer()) : parseCsv(await file.text())
      if (rows.length < 2) setError('No customers found. The first row should be the column names, with one customer on each row below.')
      else if (rows.length - 1 > MAX_ROWS) setError(`That is more than ${MAX_ROWS.toLocaleString('en-AU')} rows. Split it into smaller files and import them one at a time.`)
      else {
        const headers = rows[0].map((h, i) => h.trim() || `Column ${i + 1}`)
        setSheet({ headers, rows: rows.slice(1), existing: await everyone(businessId) })
        setMapping(guessMapping(headers))
      }
    } catch {
      setError('That file could not be read. Save it as CSV and try again.')
    }
    setBusy('')
  }

  const plan = useMemo(() => {
    if (!sheet || !mapping) return null
    const { customers, unnamed } = toCustomers(sheet.rows, mapping)
    return { ...newOnly(customers, sheet.existing), unnamed }
  }, [sheet, mapping])

  async function run() {
    if (!plan?.fresh.length) return
    setError('')
    let done = 0
    for (let i = 0; i < plan.fresh.length; i += 500) {
      setBusy(`Adding ${done} of ${plan.fresh.length}...`)
      const batch = plan.fresh.slice(i, i + 500).map(c => ({ ...c, business_id: businessId }))
      // Rows without a state take the database's usual one rather than being saved empty
      const { error: err } = await supabase.from('customers').insert(batch, { defaultToNull: false })
      if (err) {
        setError(done ? `Only the first ${done} were added. Choose the file again to add the rest; the ones already in will be skipped.` : 'The customers could not be saved. Please try again.')
        setBusy('')
        if (done) onImported()
        return
      }
      done += batch.length
    }
    setBusy('')
    setAdded(done)
    onImported()
  }

  function template() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }))
    link.download = 'jobuls-customers.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const example = (field: ImportField) => {
    const col = mapping?.[field] ?? -1
    return col < 0 ? '' : sheet?.rows.find(r => (r[col] || '').trim())?.[col] || ''
  }
  const many = (n: number) => `${n.toLocaleString('en-AU')} customer${n === 1 ? '' : 's'}`

  return (
    <Modal
      title="Import customers"
      size="lg"
      busy={!!busy}
      onClose={onClose}
      footer={
        added !== null ? <button type="button" onClick={onClose} style={BTN.primary}>Done</button> : (
          <>
            <button type="button" onClick={onClose} disabled={!!busy} style={BTN.secondary}>Cancel</button>
            {plan && (
              <button type="button" onClick={run} disabled={!!busy || !plan.fresh.length} style={{ ...BTN.primary, ...(busy || !plan.fresh.length ? BTN.disabled : {}) }}>
                {busy || `Import ${many(plan.fresh.length)}`}
              </button>
            )}
          </>
        )
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {added !== null ? (
          <div role="status" style={{ fontSize: 15, fontWeight: 800, color: TEXT }}>{many(added)} added.</div>
        ) : !sheet ? (
          <>
            <div style={{ fontSize: 14, color: TEXT2, lineHeight: 1.6 }}>
              Bring your customers across from a spreadsheet: Excel (.xlsx) or CSV, which other job software can export. The first row should be the column names.
            </div>
            <label style={{ ...BTN.primary, display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', alignSelf: 'flex-start' }}>
              {busy || 'Choose a file'}
              <input type="file" accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={!!busy} onChange={e => { open(e.target.files?.[0]); e.target.value = '' }} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} />
            </label>
            <button type="button" onClick={template} style={{ background: 'none', border: 'none', padding: 0, color: TEAL_DARK, fontWeight: 700, fontSize: 13, cursor: 'pointer', alignSelf: 'flex-start', fontFamily: 'inherit' }}>
              Download a blank spreadsheet to fill in
            </button>
          </>
        ) : mapping && plan && (
          <>
            <div style={{ fontSize: 13, color: TEXT3, lineHeight: 1.6 }}>Check that each detail comes from the right column of your spreadsheet.</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 148px), 1fr))', gap: 12 }}>
              {IMPORT_FIELDS.map(f => (
                <div key={f.key} style={{ minWidth: 0 }}>
                  <label style={LABEL}>{f.label}</label>
                  <Select aria-label={f.label} style={{ width: '100%' }} value={String(mapping[f.key])} onChange={e => setMapping({ ...mapping, [f.key]: Number(e.target.value) })}>
                    <option value="-1">Not in my file</option>
                    {sheet.headers.map((h, i) => <option key={i} value={String(i)}>{h}</option>)}
                  </Select>
                  {example(f.key) && <div style={{ fontSize: 12, color: TEXT3, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>e.g. {example(f.key)}</div>}
                </div>
              ))}
            </div>

            <div style={{ border: `1px solid ${FIELD_LINE}`, borderRadius: 12, padding: 14, fontSize: 13.5, color: TEXT2, lineHeight: 1.7 }}>
              <div style={{ fontWeight: 800, color: TEXT }}>{many(plan.fresh.length)} to add</div>
              {plan.duplicates > 0 && <div>{plan.duplicates} skipped: already in your customers or listed twice (same name and same email, phone or address)</div>}
              {plan.unnamed > 0 && <div>{plan.unnamed} skipped: no name</div>}
              {plan.fresh.slice(0, 3).map((c, i) => (
                <div key={i} style={{ borderTop: `1px solid ${LINE}`, marginTop: 8, paddingTop: 8, overflowWrap: 'anywhere' }}>
                  <strong style={{ color: TEXT }}>{`${c.first_name} ${c.last_name}`.trim()}</strong>
                  <div>{[c.phone, c.email, c.address, c.suburb, c.state, c.postcode].filter(Boolean).join(' · ') || 'No contact details'}</div>
                </div>
              ))}
            </div>
          </>
        )}
        {error && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: RED, lineHeight: 1.5 }}>{error}</div>}
      </div>
    </Modal>
  )
}
