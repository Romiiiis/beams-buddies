// A business registered for GST must head its invoice "Tax invoice". Jobyra goes by what it knows: GST is charged on
// the invoice and the business has an ABN saved. Anything else stays a plain "Invoice".
export function isTaxInvoice(invoice: { tax_amount?: unknown } | null | undefined, abn: unknown): boolean {
  return Number(invoice?.tax_amount) > 0 && String(abn ?? '').trim() !== ''
}
