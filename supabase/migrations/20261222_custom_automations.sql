-- Custom automations: time-based emails a business writes itself (Marketing page). The daily sender picks them up
-- next to the four built-in automations. Each one sends at most once per customer record (job, quote or customer).
create table if not exists public.custom_automations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  trigger text not null check (trigger in ('job_done', 'quote_sent', 'last_job')),
  days integer not null check (days between 1 and 365),
  subject text not null check (char_length(subject) between 1 and 150),
  body text not null check (char_length(body) between 1 and 3000),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists custom_automations_business_idx on public.custom_automations (business_id);

alter table public.custom_automations enable row level security;
drop policy if exists "business members read custom automations" on public.custom_automations;
create policy "business members read custom automations" on public.custom_automations for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
drop policy if exists "business members add custom automations" on public.custom_automations;
create policy "business members add custom automations" on public.custom_automations for insert to authenticated
  with check (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
drop policy if exists "business members change custom automations" on public.custom_automations;
create policy "business members change custom automations" on public.custom_automations for update to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())))
  with check (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
drop policy if exists "business members delete custom automations" on public.custom_automations;
create policy "business members delete custom automations" on public.custom_automations for delete to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));

-- The send log accepts the new kind
alter table public.automation_log drop constraint if exists automation_log_kind_check;
alter table public.automation_log add constraint automation_log_kind_check
  check (kind = any (array['service', 'overdue', 'quote', 'review', 'visit', 'custom']));
