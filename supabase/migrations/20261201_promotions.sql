-- Promotions: opt-out and a log of campaigns sent - 2026-12-01
--
-- customers.marketing_unsubscribed_at: set when a customer uses the unsubscribe link in a promotional email.
--   Promotions are never sent to a customer while it is set. Reminders and invoices are not affected.
-- promo_campaigns: one row per promotion sent, so there is a record of what went to how many people.

alter table public.customers add column if not exists marketing_unsubscribed_at timestamptz;

create table if not exists public.promo_campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (char_length(kind) <= 40),
  subject text not null check (char_length(subject) <= 300),
  audience text not null check (audience in ('all', 'selected')),
  recipient_count integer not null check (recipient_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  sent_by uuid,
  sent_at timestamptz not null default now()
);

create index if not exists promo_campaigns_business_sent_idx on public.promo_campaigns (business_id, sent_at desc);

alter table public.promo_campaigns enable row level security;

drop policy if exists "business members read promo campaigns" on public.promo_campaigns;
create policy "business members read promo campaigns" on public.promo_campaigns for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));

drop policy if exists "business members add promo campaigns" on public.promo_campaigns;
create policy "business members add promo campaigns" on public.promo_campaigns for insert to authenticated
  with check (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
