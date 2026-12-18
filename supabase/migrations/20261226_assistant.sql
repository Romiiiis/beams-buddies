-- The voice assistant: speak or type to Jobyra and it adds and changes records for you.
-- Included in the Business plan; Starter and Pro can add it as an add-on.

insert into public.features (key, label, kind) values
  ('ai_assistant', 'Voice assistant', 'flag')
on conflict (key) do nothing;

insert into public.plan_features (plan, feature_key, enabled) values
  ('starter',  'ai_assistant', false),
  ('pro',      'ai_assistant', false),
  ('business', 'ai_assistant', true)
on conflict (plan, feature_key) do nothing;

-- The add-on name is allowed in both places that list add-ons
alter table public.addon_features drop constraint if exists addon_features_addon_check;
alter table public.addon_features add constraint addon_features_addon_check
  check (addon in ('ai_receptionist', 'marketing_emails', 'sms_credits', 'ai_assistant'));
alter table public.business_addons drop constraint if exists business_addons_addon_check;
alter table public.business_addons add constraint business_addons_addon_check
  check (addon in ('ai_receptionist', 'marketing_emails', 'sms_credits', 'ai_assistant'));

insert into public.addon_features (addon, feature_key, enabled) values
  ('ai_assistant', 'ai_assistant', true)
on conflict (addon, feature_key) do nothing;

-- One row per thing said to the assistant: what was asked, what it answered, and what it changed. Each change keeps
-- what is needed to undo it (a created row is removed again, an edited row gets its old values back). The rows also
-- count how much each business uses the assistant, which is how the daily limit is applied.
create table if not exists public.assistant_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null,
  request text not null check (char_length(request) <= 2000),
  reply text not null default '',
  actions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists assistant_runs_business_idx on public.assistant_runs (business_id, created_at desc);
alter table public.assistant_runs enable row level security;

drop policy if exists assistant_runs_select on public.assistant_runs;
create policy assistant_runs_select on public.assistant_runs for select to authenticated
  using (business_id in (select business_id from public.users where id = auth.uid()));
drop policy if exists assistant_runs_insert on public.assistant_runs;
create policy assistant_runs_insert on public.assistant_runs for insert to authenticated
  with check (business_id in (select business_id from public.users where id = auth.uid()) and user_id = auth.uid());
-- Marking a change as undone
drop policy if exists assistant_runs_update on public.assistant_runs;
create policy assistant_runs_update on public.assistant_runs for update to authenticated
  using (business_id in (select business_id from public.users where id = auth.uid()))
  with check (business_id in (select business_id from public.users where id = auth.uid()));
