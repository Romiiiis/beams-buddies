'use client'

// What the receptionist may tell people: the services and their prices, and answers to common questions.
import React from 'react'
import { AppIcon } from '@/components/AppIcon'
import { Select } from '@/components/Select'
import { BTN, BTN_SM, FIELD, FIELD_TEXTAREA, LINE, RED, TEXT3 } from '@/components/forms'
import { LIMITS, priceText, type PriceType } from '@/lib/receptionist/settings'
import { emptyService, fromDraft, type Draft, type DraftService } from './draft'
import { Card } from './parts'

const small: React.CSSProperties = { ...BTN.secondary, ...BTN_SM, gap: 6 }
const remove: React.CSSProperties = { border: 'none', background: 'transparent', padding: '6px 0', color: RED, fontSize: 13, fontWeight: 700, cursor: 'pointer' }
const rowBox: React.CSSProperties = { border: `1px solid ${LINE}`, borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }

function Price({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <span style={{ position: 'relative', display: 'block', flex: '1 1 92px', minWidth: 0 }}>
      <span aria-hidden="true" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: TEXT3, fontSize: 14 }}>$</span>
      <input aria-label={label} placeholder={label} inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} style={{ ...FIELD, paddingLeft: 24 }} />
    </span>
  )
}

export function Services({ draft, change, suggestions, trade }: { draft: Draft; change: (patch: Partial<Draft>) => void; suggestions: string[]; trade: string }) {
  const { services, faqs } = draft
  const setService = (i: number, patch: Partial<DraftService>) => change({ services: services.map((s, n) => (n === i ? { ...s, ...patch } : s)) })
  const setFaq = (i: number, patch: Partial<{ q: string; a: string }>) => change({ faqs: faqs.map((f, n) => (n === i ? { ...f, ...patch } : f)) })

  const have = new Set(services.map(s => s.name.trim().toLowerCase()))
  const missing = suggestions.filter(name => !have.has(name.toLowerCase())).slice(0, Math.max(0, LIMITS.services - services.length))

  // The words the receptionist would use, worked out the same way the server does it
  const spoken = (s: DraftService) => {
    const clean = fromDraft({ ...draft, services: [{ ...s, name: s.name.trim() || 'x' }] }).services[0]
    const price = clean ? priceText(clean) : ''
    if (!price) return 'It will offer a quote.'
    return draft.quote_prices ? `It will say: ${price}.` : 'Prices are switched off in Setup, so it will offer a quote.'
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))', gap: 16, alignItems: 'start' }}>
      <Card
        title="Services and prices"
        hint="It only says prices you type here. Anything without a price, it offers to quote."
        action={missing.length > 0 && (
          <button type="button" style={small} onClick={() => change({ services: [...services, ...missing.map(name => emptyService(name))] })}>
            Add common {trade} services
          </button>
        )}
      >
        {services.length === 0 && <div style={{ fontSize: 13, lineHeight: 1.6, color: TEXT3 }}>Nothing added yet. Add the jobs people ring about most.</div>}
        {services.map((s, i) => (
          <div key={i} style={rowBox}>
            <input aria-label="Service name" placeholder="Service, e.g. blocked drain" maxLength={LIMITS.serviceName} value={s.name} onChange={e => setService(i, { name: e.target.value })} style={{ ...FIELD, fontWeight: 700 }} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Select aria-label="Kind of price" value={s.priceType} onChange={e => setService(i, { priceType: e.target.value as PriceType })} style={{ flex: '1 1 140px', minWidth: 0, height: 42 }}>
                <option value="quote">Quote only</option>
                <option value="fixed">Fixed price</option>
                <option value="from">Starting from</option>
                <option value="range">Price range</option>
              </Select>
              {s.priceType !== 'quote' && <Price label={s.priceType === 'range' ? 'Lowest' : 'Price'} value={s.min} onChange={min => setService(i, { min })} />}
              {s.priceType === 'range' && <Price label="Highest" value={s.max} onChange={max => setService(i, { max })} />}
              {s.priceType !== 'quote' && <input aria-label="Price is per" placeholder="per unit" maxLength={LIMITS.unit} value={s.unit} onChange={e => setService(i, { unit: e.target.value })} style={{ ...FIELD, flex: '1 1 92px', width: 'auto' }} />}
            </div>
            <input aria-label="What is included" placeholder="What is included (optional)" maxLength={LIMITS.serviceNote} value={s.note} onChange={e => setService(i, { note: e.target.value })} style={FIELD} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 12, color: TEXT3, lineHeight: 1.4 }}>{spoken(s)}</span>
              <button type="button" style={remove} onClick={() => change({ services: services.filter((_, n) => n !== i) })}>Remove</button>
            </div>
          </div>
        ))}
        <button type="button" disabled={services.length >= LIMITS.services} style={{ ...small, alignSelf: 'flex-start' }} onClick={() => change({ services: [...services, emptyService()] })}>
          <AppIcon name="add" size={14} /> Add a service
        </button>
      </Card>

      <Card title="Common questions" hint="Things people often ask, answered your way. For example warranty, payment or call-out fees.">
        {faqs.map((f, i) => (
          <div key={i} style={rowBox}>
            <input aria-label="Question" placeholder="Do you charge a call-out fee?" maxLength={LIMITS.question} value={f.q} onChange={e => setFaq(i, { q: e.target.value })} style={{ ...FIELD, fontWeight: 700 }} />
            <textarea aria-label="Answer" placeholder="Your answer" maxLength={LIMITS.answer} value={f.a} onChange={e => setFaq(i, { a: e.target.value })} style={{ ...FIELD_TEXTAREA, minHeight: 64 }} />
            <button type="button" style={{ ...remove, alignSelf: 'flex-end' }} onClick={() => change({ faqs: faqs.filter((_, n) => n !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" disabled={faqs.length >= LIMITS.faqs} style={{ ...small, alignSelf: 'flex-start' }} onClick={() => change({ faqs: [...faqs, { q: '', a: '' }] })}>
          <AppIcon name="add" size={14} /> Add a question
        </button>
      </Card>
    </div>
  )
}
