// The email addresses at one business that have used an unsubscribe link. Matched by address, so someone saved
// twice stays unsubscribed. Returns null when it cannot be checked, and then nothing optional should be sent.
export async function unsubscribedEmails(db: any, businessId: string): Promise<Set<string> | null> {
  const found = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('customers').select('email').eq('business_id', businessId).not('marketing_unsubscribed_at', 'is', null).order('id').range(from, from + 999)
    if (error) return null
    for (const c of data || []) {
      const email = String(c.email || '').trim().toLowerCase()
      if (email) found.add(email)
    }
    if (!data || data.length < 1000) return found
  }
}
