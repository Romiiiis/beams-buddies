// What a business can use. The rules live in the database (see
// supabase/migrations/20261218_plans_and_entitlements.sql), so a plan can change without a redeploy.
// This file only reads the answer. It is for showing or hiding things; anything that costs money
// (SMS, email, AI calls) must ALSO be checked on the server with checkFeature().

export type FeatureKey =
  | 'customer_records' | 'jobs_equipment' | 'leads' | 'quotes' | 'scheduling' | 'field_app'
  | 'service_schedule' | 'invoices' | 'card_payments' | 'document_emails' | 'reporting_basic'
  | 'email_support' | 'qr_assets' | 'service_reminders' | 'visit_messages' | 'overdue_reminders'
  | 'review_requests' | 'accounting_sync' | 'job_templates' | 'custom_email_wording'
  | 'reporting_crew' | 'priority_support' | 'ai_receptionist' | 'ai_assistant' | 'marketing_emails' | 'sms_monthly'

export type Entitlement = { feature_key: string; enabled: boolean; limit_value: number | null }

export type Entitlements = {
  has: (key: FeatureKey) => boolean
  limit: (key: FeatureKey) => number | null
}

// With no rows (not loaded yet, or the database function is not installed) everything shows as on, so the
// screen never flashes locked. This is display only; server checks use checkFeature(), which fails closed.
export function buildEntitlements(rows: Entitlement[] | null | undefined): Entitlements {
  if (!rows) return { has: () => true, limit: () => null }
  const map = new Map((rows ?? []).map(r => [r.feature_key, r]))
  return {
    has: key => map.get(key)?.enabled === true,
    limit: key => map.get(key)?.limit_value ?? null,
  }
}

// Which plan a feature starts on, for the "Pro feature" card. Display only; the database decides access.
export const FEATURE_PLAN_HINT: Partial<Record<FeatureKey, string>> = {
  qr_assets: 'Pro', service_reminders: 'Pro', visit_messages: 'Pro', overdue_reminders: 'Pro',
  review_requests: 'Pro', accounting_sync: 'Pro',
  job_templates: 'Business', custom_email_wording: 'Business', reporting_crew: 'Business',
  priority_support: 'Business', ai_receptionist: 'an add-on', ai_assistant: 'Business', marketing_emails: 'an add-on',
}

export const FEATURE_LABEL: Partial<Record<FeatureKey, string>> = {
  qr_assets: 'QR asset records', service_reminders: 'Service reminders', visit_messages: 'On-my-way and visit-moved messages',
  overdue_reminders: 'Overdue invoice reminders', review_requests: 'Review requests', accounting_sync: 'Xero and MYOB sync',
  job_templates: 'Custom job templates', custom_email_wording: 'Your own email wording', reporting_crew: 'Reporting by crew and job type',
  priority_support: 'Priority support', ai_receptionist: 'The AI receptionist', ai_assistant: 'The voice assistant', marketing_emails: 'Marketing',
  document_emails: 'Quote, invoice and booking emails',
}

// The message shown (and returned by server routes) when a feature is not on this business's plan
export function lockedMessage(key: FeatureKey): string {
  const label = FEATURE_LABEL[key] ?? 'This feature'
  const hint = FEATURE_PLAN_HINT[key]
  if (!hint) return `${label} is not available on your current plan.`
  return hint === 'an add-on'
    ? `${label} is an add-on. Contact Jobuls to switch it on.`
    : `${label} is part of the ${hint} plan. Contact Jobuls to upgrade.`
}

// Server side: ask the database whether a business has a feature. Pass a Supabase client that uses the
// service role key (server only). Returns false if the business or feature is not found.
export async function checkFeature(
  admin: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
  businessId: string,
  key: FeatureKey,
): Promise<boolean> {
  const { data, error } = await admin.rpc('business_entitlements', { p_business: businessId })
  if (error || !Array.isArray(data)) return false
  return buildEntitlements(data as Entitlement[]).has(key)
}
