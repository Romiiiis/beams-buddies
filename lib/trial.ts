// Free trial: 14 days with every feature on (the database decides; see supabase/migrations/20261219_trial.sql).
export type TrialState = { onTrial: boolean; ended: boolean; daysLeft: number }

export function trialState(trialEndsAt: string | null | undefined, now = Date.now()): TrialState {
  if (!trialEndsAt) return { onTrial: false, ended: false, daysLeft: 0 }
  const ms = new Date(trialEndsAt).getTime() - now
  if (!Number.isFinite(ms)) return { onTrial: false, ended: false, daysLeft: 0 }
  if (ms <= 0) return { onTrial: false, ended: true, daysLeft: 0 }
  return { onTrial: true, ended: false, daysLeft: Math.ceil(ms / 86400000) }
}

export function daysLeftLabel(daysLeft: number): string {
  return daysLeft <= 1 ? 'Last day of your trial' : `${daysLeft} days left in your trial`
}
