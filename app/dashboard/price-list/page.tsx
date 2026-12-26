'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getUserRow } from '@/lib/session'
import { useIsMobile } from '@/lib/use-is-mobile'
import { money, typedNumber } from '@/lib/format'
import { AppIcon } from '@/components/AppIcon'
import { HeaderToolbar } from '@/components/HeaderToolbar'
import { DataList, TextCell, TitleCell } from '@/components/DataList'
import { BTN, FIELD, FIELD_TEXTAREA, LABEL, LINE, Modal, RED, TEXT, TEXT3 } from '@/components/forms'
import { Select } from '@/components/Select'

// The things this business sells again and again, so quotes and invoices can be built by picking instead of typing.

type Item = { id: string; name: string; description: string | null; kind: 'service' | 'product'; unit_price: number }

const COLUMNS = 'id, name, description, kind, unit_price'
const blank = { id: '', name: '', description: '', kind: 'service' as Item['kind'], price: '' }

export default function PriceListPage() {
  const router = useRouter()
  const isMobile = useIsMobile()
  const [businessId, setBusinessId] = useState('')
  const [items, setItems] = useState<Item[] | null>(null)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('all')
  const [form, setForm] = useState<typeof blank | null>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async (id: string) => {
    const { data, error: err } = await supabase.from('products').select(COLUMNS).eq('business_id', id).eq('active', true).order('name')
    if (err) setError('Your price list could not be loaded. Check your connection and try again.')
    setItems((data as Item[]) || [])
  }, [])

  useEffect(() => {
    ;(async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return router.replace('/login')
      const { data: u } = await getUserRow(session.user.id)
      if (!u) return
      setBusinessId(u.business_id)
      load(u.business_id)
    })()
  }, [router, load])

  const price = form ? typedNumber(form.price, -1) : -1
  const ready = !!form?.name.trim() && price >= 0

  function close() {
    setForm(null)
    setAsking(false)
    setError('')
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!form || !ready || busy) return
    setBusy(true)
    setError('')
    const row = { name: form.name.trim(), description: form.description.trim() || null, kind: form.kind, unit_price: price }
    const { error: err } = form.id
      ? await supabase.from('products').update(row).eq('id', form.id)
      : await supabase.from('products').insert({ ...row, business_id: businessId })
    setBusy(false)
    if (err) return setError('That did not save. Please try again.')
    close()
    load(businessId)
  }

  async function remove() {
    if (!form?.id) return
    setBusy(true)
    const { error: err } = await supabase.from('products').delete().eq('id', form.id)
    setBusy(false)
    if (err) return setError('That could not be deleted. Please try again.')
    close()
    load(businessId)
  }

  const edit = (i: Item) => setForm({ id: i.id, name: i.name, description: i.description || '', kind: i.kind, price: String(i.unit_price) })
  const all = items || []
  const needle = search.trim().toLowerCase()
  const rows = all.filter(i => (tab === 'all' || i.kind === tab) && (!needle || `${i.name} ${i.description || ''}`.toLowerCase().includes(needle)))

  return (
    <div style={{ padding: isMobile ? '14px 14px calc(96px + env(safe-area-inset-bottom))' : '16px 24px 48px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h1 style={{ fontSize: isMobile ? 20 : 22, fontWeight: 900, color: TEXT, letterSpacing: '-0.04em', margin: 0 }}>Price list</h1>
        <HeaderToolbar
          isMobile={isMobile}
          search={{ value: search, onChange: setSearch, placeholder: 'Search...' }}
          items={[{ label: 'New item', icon: <AppIcon name="add" size={15} />, tone: 'primary', onClick: () => setForm(blank), disabled: !businessId }]}
        />
      </div>

      {error && !form && <div role="alert" style={{ color: RED, fontWeight: 700, fontSize: 13 }}>{error}</div>}

      <DataList<Item>
        title="Saved items"
        isMobile={isMobile}
        rows={rows}
        rowKey={i => i.id}
        loading={items === null}
        loadingText="Loading your price list..."
        emptyText={all.length ? 'Nothing matches.' : 'Nothing saved yet. Add the jobs and parts you quote most, then pick them when you write a quote or invoice.'}
        onRowClick={edit}
        rowActions={() => [{ label: 'Edit', onClick: edit }]}
        tabs={[
          { value: 'all', label: 'All', count: all.length },
          { value: 'service', label: 'Services', count: all.filter(i => i.kind === 'service').length },
          { value: 'product', label: 'Parts and products', count: all.filter(i => i.kind === 'product').length },
        ]}
        activeTab={tab}
        onTabChange={setTab}
        columns={[
          { key: 'name', label: 'Item', width: 'minmax(0,2fr)', render: i => <TitleCell title={i.name} sub={i.description} /> },
          { key: 'kind', label: 'Type', width: '120px', hideOnMobile: true, render: i => <TextCell>{i.kind === 'product' ? 'Product' : 'Service'}</TextCell> },
          { key: 'price', label: 'Price before GST', width: '140px', mobileHeader: true, align: 'right', render: i => <TextCell strong>{money(i.unit_price)}</TextCell> },
        ]}
      />

      {form && !asking && (
        <Modal
          title={form.id ? 'Edit item' : 'New item'}
          size="sm"
          busy={busy}
          onClose={close}
          onSubmit={save}
          footer={
            <>
              {form.id && <button type="button" onClick={() => setAsking(true)} style={{ ...BTN.danger, marginRight: 'auto' }}>Delete</button>}
              <button type="button" onClick={close} style={BTN.secondary}>Cancel</button>
              <button type="submit" disabled={!ready || busy} style={{ ...BTN.primary, ...(!ready || busy ? BTN.disabled : {}) }}>{busy ? 'Saving...' : 'Save'}</button>
            </>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={LABEL}>Name *</label>
              <input style={FIELD} value={form.name} maxLength={120} autoFocus placeholder="e.g. Call-out fee" onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={LABEL}>Price before GST *</label>
                <input style={FIELD} value={form.price} inputMode="decimal" placeholder="0.00" onChange={e => setForm({ ...form, price: e.target.value })} />
              </div>
              <div>
                <label style={LABEL}>Type</label>
                <Select aria-label="Type" style={{ width: '100%' }} value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as Item['kind'] })}>
                  <option value="service">Service</option>
                  <option value="product">Part or product</option>
                </Select>
              </div>
            </div>
            <div>
              <label style={LABEL}>What is included (shown on the quote)</label>
              <textarea style={FIELD_TEXTAREA} value={form.description} maxLength={500} onChange={e => setForm({ ...form, description: e.target.value })} />
            </div>
            {error && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: RED }}>{error}</div>}
          </div>
        </Modal>
      )}

      {form && asking && (
        <Modal
          title="Delete this item?"
          size="sm"
          compact
          busy={busy}
          onClose={() => setAsking(false)}
          footer={
            <>
              <button type="button" onClick={() => setAsking(false)} style={BTN.secondary}>Cancel</button>
              <button type="button" onClick={remove} disabled={busy} style={BTN.dangerSolid}>{busy ? 'Deleting...' : 'Delete'}</button>
            </>
          }
        >
          <div style={{ fontSize: 14, color: TEXT3, lineHeight: 1.6 }}>
            <strong style={{ color: TEXT }}>{form.name}</strong> comes off your price list. Quotes and invoices that already use it stay as they are.
          </div>
          {error && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: RED, borderTop: `1px solid ${LINE}`, marginTop: 10, paddingTop: 10 }}>{error}</div>}
        </Modal>
      )}
    </div>
  )
}
