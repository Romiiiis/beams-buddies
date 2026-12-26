'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { money } from '@/lib/format'
import { BTN, BTN_SM, LINE, RED, TEXT, TEXT3 } from '@/components/forms'

type Invoice = { id: string; invoice_number: string; status: string; total: number; amount_paid: number }

/** How the deposit on an accepted quote stands. A note to the business, so it is not part of the printed quote. */
export function QuoteDeposit({ quote, canInvoice, margin }: { quote: { id: string; status: string; deposit_percent?: number | null; total: number }; canInvoice: boolean; margin: string }) {
  const router = useRouter()
  const [invoice, setInvoice] = useState<Invoice | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const wanted = quote.status === 'accepted' && !!quote.deposit_percent && canInvoice

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('invoices').select('id, invoice_number, status, total, amount_paid').eq('quote_id', quote.id).eq('is_deposit', true).neq('status', 'cancelled').maybeSingle()
    if (!error) setInvoice((data as Invoice) || null)
  }, [quote.id])
  useEffect(() => { if (wanted) load() }, [wanted, load])

  if (!wanted || invoice === undefined) return null

  async function create() {
    setBusy(true)
    setMessage('')
    const { data, error } = await supabase.rpc('create_deposit_invoice', { p_quote: quote.id })
    if (error) setMessage('The deposit invoice could not be made. Please try again.')
    else if (!data) setMessage('This quote has already been invoiced, so a deposit was not added.')
    await load()
    setBusy(false)
  }

  const state = !invoice ? '' : invoice.status === 'paid' ? 'Paid' : invoice.status === 'draft' ? 'Draft, not sent yet' : Number(invoice.amount_paid) > 0 ? `${money(invoice.amount_paid)} paid so far` : 'Waiting for payment'

  return (
    <div style={{ margin, border: `1px solid ${LINE}`, borderRadius: 12, padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: TEXT }}>{invoice ? `Deposit ${money(invoice.total)} · ${invoice.invoice_number}` : `Deposit of ${quote.deposit_percent}% not invoiced yet`}</div>
        {(state || message) && <div style={{ fontSize: 12.5, color: message ? RED : TEXT3, marginTop: 2 }}>{message || state}</div>}
      </div>
      {invoice
        ? <button type="button" onClick={() => router.push(`/dashboard/invoices?open=${invoice.id}`)} style={{ ...BTN.secondary, ...BTN_SM }}>Open invoice</button>
        : <button type="button" onClick={create} disabled={busy} style={{ ...BTN.primary, ...BTN_SM }}>{busy ? 'Creating...' : 'Create deposit invoice'}</button>}
    </div>
  )
}
