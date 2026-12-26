'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { useBusinessData } from '@/lib/business-context'
import { money } from '@/lib/format'
import { BTN, FIELD, FONT, LINE, Modal, RED, TEAL, TEAL_DARK, TEXT, TEXT3, WHITE } from '@/components/forms'

type Item = { id: string; name: string; description: string | null; unit_price: number }
export type PickedLine = { description: string; qty: number; unit_price: number }

/** Adds a picked item to the lines, taking the place of an untouched first line. */
export function withPicked<T extends PickedLine>(lines: T[], picked: PickedLine): (T | PickedLine)[] {
  const empty = lines.length === 1 && !lines[0].description && !lines[0].unit_price
  return empty ? [picked] : [...lines, picked]
}

/** "+ From price list" beside "+ Add line" in the quote and invoice forms. */
export function PriceListPicker({ onPick }: { onPick: (line: PickedLine) => void }) {
  const router = useRouter()
  const { access } = useBusinessData()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Item[] | null>(null)
  const [search, setSearch] = useState('')
  const [added, setAdded] = useState<Record<string, number>>({})
  const [error, setError] = useState('')

  async function show() {
    setOpen(true)
    setSearch('')
    setAdded({})
    setError('')
    const { data, error: err } = await supabase.from('products').select('id, name, description, unit_price').eq('active', true).order('name')
    if (err) setError('Your price list could not be loaded.')
    setItems((data as Item[]) || [])
  }

  function pick(i: Item) {
    onPick({ description: i.description ? `${i.name} - ${i.description}` : i.name, qty: 1, unit_price: Number(i.unit_price) })
    setAdded(a => ({ ...a, [i.id]: (a[i.id] || 0) + 1 }))
  }

  const needle = search.trim().toLowerCase()
  const rows = (items || []).filter(i => !needle || `${i.name} ${i.description || ''}`.toLowerCase().includes(needle))

  return (
    <>
      <button type="button" onClick={show} style={{ marginLeft: 22, background: 'none', border: 'none', cursor: 'pointer', color: TEAL, fontSize: 13, fontFamily: FONT, fontWeight: 700 }}>
        + From price list
      </button>
      {open && (
        <Modal title="Price list" size="md" layer={460} fixed onClose={() => setOpen(false)} footer={<button type="button" onClick={() => setOpen(false)} style={BTN.primary}>Done</button>}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {!!items?.length && <input aria-label="Search the price list" style={FIELD} value={search} placeholder="Search" onChange={e => setSearch(e.target.value)} />}
            {items === null && <div style={{ fontSize: 13, color: TEXT3 }}>Loading...</div>}
            {items?.length === 0 && !error && (
              <div style={{ fontSize: 14, color: TEXT3, lineHeight: 1.6 }}>
                Nothing saved yet. {access ? 'The account owner can add items on the Price list page.' : (
                  <button type="button" onClick={() => router.push('/dashboard/price-list')} style={{ background: 'none', border: 'none', padding: 0, color: TEAL_DARK, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Set up your price list</button>
                )}
              </div>
            )}
            {rows.map(i => (
              <button key={i.id} type="button" onClick={() => pick(i)} style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', width: '100%', background: WHITE, border: `1px solid ${added[i.id] ? TEAL : LINE}`, borderRadius: 12, padding: '10px 14px', cursor: 'pointer', fontFamily: FONT }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: TEXT, overflowWrap: 'anywhere' }}>{i.name}</span>
                  {i.description && <span style={{ display: 'block', fontSize: 12, color: TEXT3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.description}</span>}
                </span>
                <span style={{ fontSize: 13, fontWeight: 800, color: TEXT, flexShrink: 0 }}>{money(i.unit_price)}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: TEAL_DARK, flexShrink: 0, minWidth: 58, textAlign: 'right' }}>{added[i.id] ? `Added${added[i.id] > 1 ? ` x${added[i.id]}` : ''}` : 'Add'}</span>
              </button>
            ))}
            {error && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: RED }}>{error}</div>}
          </div>
        </Modal>
      )}
    </>
  )
}
