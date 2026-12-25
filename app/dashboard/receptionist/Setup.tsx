'use client'

// How the receptionist answers and what it is allowed to do.
import React from 'react'
import { Select } from '@/components/Select'
import { FIELD, FIELD_TEXTAREA, TEXT3 } from '@/components/forms'
import { greetingFor, type PromptBusiness } from '@/lib/receptionist/prompt'
import { LIMITS } from '@/lib/receptionist/settings'
import { fromDraft, type Draft } from './draft'
import { Card, Field, Toggle } from './parts'

const MINUTES = [[30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [90, '1 and a half hours'], [120, '2 hours'], [180, '3 hours'], [240, '4 hours']] as const
const NOTICE = [[2, '2 hours'], [4, '4 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days']] as const

// Keeps a saved value that is not one of the usual choices visible, so saving does not change it
const choices = (list: readonly (readonly [number, string])[], value: number, unit: string) =>
  list.some(([v]) => v === value) ? list : [...list, [value, `${value} ${unit}`] as const]

export function Setup({ draft, change, business }: { draft: Draft; change: (patch: Partial<Draft>) => void; business: PromptBusiness }) {
  const usual = greetingFor(business, { ...fromDraft(draft), greeting: '' })
  const needsMobile = !draft.owner_mobile.trim() && (draft.sms_owner || draft.transfer_urgent)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))', gap: 16, alignItems: 'start' }}>
      <Card title="How it answers">
        <Field label="Its name" htmlFor="rc-name">
          <input id="rc-name" value={draft.assistant_name} maxLength={LIMITS.assistant_name} onChange={e => change({ assistant_name: e.target.value })} style={FIELD} />
        </Field>
        <Field label="Greeting" htmlFor="rc-greeting" hint="Leave empty to use the one shown. Callers are always told the call is recorded.">
          <textarea id="rc-greeting" value={draft.greeting} maxLength={LIMITS.greeting} placeholder={usual} onChange={e => change({ greeting: e.target.value })} rows={5} style={{ ...FIELD_TEXTAREA, minHeight: 140 }} />
        </Field>
        <Field label="Opening hours" htmlFor="rc-hours">
          <textarea id="rc-hours" value={draft.hours} maxLength={LIMITS.hours} placeholder={'Monday to Friday, 7am to 5pm\nSaturday, 8am to 12pm'} onChange={e => change({ hours: e.target.value })} style={{ ...FIELD_TEXTAREA, minHeight: 72 }} />
        </Field>
        <Field label="Areas you cover" htmlFor="rc-area">
          <textarea id="rc-area" value={draft.service_area} maxLength={LIMITS.service_area} placeholder="Western Sydney, from Penrith to Parramatta" onChange={e => change({ service_area: e.target.value })} style={{ ...FIELD_TEXTAREA, minHeight: 64 }} />
        </Field>
        <Field label="Anything else it should know" htmlFor="rc-notes" hint="Licences, warranties, payment options, work you do not do.">
          <textarea id="rc-notes" value={draft.notes} maxLength={LIMITS.notes} onChange={e => change({ notes: e.target.value })} style={{ ...FIELD_TEXTAREA, minHeight: 110 }} />
        </Field>
        <Field label="What else is urgent for you" htmlFor="rc-urgent" hint="The usual emergencies for your trade are already covered.">
          <textarea id="rc-urgent" value={draft.urgent_notes} maxLength={LIMITS.urgent_notes} placeholder="Anything from our maintenance plan customers" onChange={e => change({ urgent_notes: e.target.value })} style={{ ...FIELD_TEXTAREA, minHeight: 64 }} />
        </Field>
      </Card>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <Card title="What it can do">
          <Toggle label="Tell people your prices" hint="Only the ones on the Services tab. It never guesses." on={draft.quote_prices} onChange={() => change({ quote_prices: !draft.quote_prices })} />
          <Toggle label="Take quote requests" on={draft.take_quotes} onChange={() => change({ take_quotes: !draft.take_quotes })} />
          <Toggle label="Take booking requests" hint={draft.auto_book ? 'It books straight into your calendar instead.' : 'Notes the day and time they want. You confirm it.'} on={draft.auto_book || draft.take_bookings} disabled={draft.auto_book} onChange={() => change({ take_bookings: !draft.take_bookings })} />
          <Toggle label="Book into your calendar" hint="It books a free time itself. Keep your calendar up to date." on={draft.auto_book} onChange={() => change({ auto_book: !draft.auto_book })} />
          {draft.auto_book && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
              <Field label="Appointment length">
                <Select aria-label="Appointment length" value={draft.booking_minutes} onChange={e => change({ booking_minutes: Number(e.target.value) })} style={{ width: '100%', height: 42 }}>
                  {choices(MINUTES, draft.booking_minutes, 'minutes').map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              </Field>
              <Field label="Earliest booking">
                <Select aria-label="Shortest notice" value={draft.notice_hours} onChange={e => change({ notice_hours: Number(e.target.value) })} style={{ width: '100%', height: 42 }}>
                  {choices(NOTICE, draft.notice_hours, 'hours').map(([v, l]) => <option key={v} value={v}>{l} from now</option>)}
                </Select>
              </Field>
            </div>
          )}
          <Toggle label="Put urgent calls through to you" hint="Takes their details, then rings your mobile (not one that forwards all its calls here). You get a text too, in case you miss it." on={draft.transfer_urgent} onChange={() => change({ transfer_urgent: !draft.transfer_urgent })} />
        </Card>

        <Card title="Text messages" hint="Sent from your receptionist number.">
          <Field label="Your mobile" htmlFor="rc-mobile" hint={needsMobile ? <span style={{ color: '#B45309' }}>Add your mobile so it can reach you.</span> : 'Where alerts and urgent calls go.'}>
            <input id="rc-mobile" type="tel" inputMode="tel" autoComplete="tel" value={draft.owner_mobile} placeholder="0412 345 678" onChange={e => change({ owner_mobile: e.target.value })} style={FIELD} />
          </Field>
          <Toggle label="Text me new enquiries" hint="Bookings, quotes wanted, call backs, urgent jobs and messages to pass on." on={draft.sms_owner} onChange={() => change({ sms_owner: !draft.sms_owner })} />
          <Toggle label="Text callers a confirmation" hint="Sent to their mobile after the call." on={draft.sms_customer} onChange={() => change({ sms_customer: !draft.sms_customer })} />
          <div style={{ fontSize: 12, lineHeight: 1.5, color: TEXT3 }}>Every enquiry also appears in Leads, with a notification on your phone if you have them on.</div>
        </Card>
      </div>
    </div>
  )
}
