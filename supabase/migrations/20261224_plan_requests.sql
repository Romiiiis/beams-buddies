-- A business picks a plan inside the CRM. There is no card billing for plans yet, so the choice is recorded here and
-- Jobyra switches the plan on. Members can add and read their own business's requests; nobody can change them.
create table if not exists public.plan_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  requested_by uuid,
  plan text not null check (plan in ('starter', 'pro', 'business')),
  team_size text not null check (char_length(team_size) <= 40),
  billing text not null check (billing in ('monthly', 'annual')),
  created_at timestamptz not null default now()
);
create index if not exists plan_requests_business_idx on public.plan_requests (business_id, created_at desc);
alter table public.plan_requests enable row level security;

drop policy if exists plan_requests_select on public.plan_requests;
create policy plan_requests_select on public.plan_requests for select to authenticated
  using (business_id in (select business_id from public.users where id = auth.uid()));
drop policy if exists plan_requests_insert on public.plan_requests;
create policy plan_requests_insert on public.plan_requests for insert to authenticated
  with check (business_id in (select business_id from public.users where id = auth.uid()) and requested_by = auth.uid());
