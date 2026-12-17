-- Plans, add-ons and feature locking - 2026-12-18 (stage 1)
--
-- What a business can use is stored here, not in code:
--   features            every lockable feature (a flag, or a limit such as SMS per month)
--   plan_features       what each plan includes. Edit a row to change a plan for everyone, no redeploy.
--   addon_features      what each add-on switches on
--   team_bands          how many users each team size allows
--   business_addons     the add-ons a business has
--   business_overrides  per-business exceptions (a special deal, or keeping an old customer's feature)
--   sms_usage           texts sent each month, to count against the allowance
-- and a function, business_entitlements(), which merges all of it into one answer.
--
-- Security: a business must never change its own plan. Every table below is read-only from the app
-- (row-level security with select policies only) and the plan columns on businesses are protected by a
-- trigger, the same way email_domain is. Changes are made by the Jobyra owner (SQL editor / service role).
--
-- Existing accounts are moved to Business so nobody loses anything. New accounts start on Starter.

-- ─── 1. Plan columns on businesses ────────────────────────────────────────────

alter table public.businesses add column if not exists plan text not null default 'starter'
  check (plan in ('starter', 'pro', 'business'));
alter table public.businesses add column if not exists team_band text not null default 'solo'
  check (team_band in ('solo', 'team_2_5', 'team_6_10', 'team_11_15', 'team_16_plus'));
alter table public.businesses add column if not exists billing_interval text not null default 'monthly'
  check (billing_interval in ('monthly', 'annual'));
alter table public.businesses add column if not exists plan_status text not null default 'active'
  check (plan_status in ('active', 'past_due', 'cancelled'));

-- Grandfather every business that exists right now (this runs once, before new sign-ups use the default).
update public.businesses set plan = 'business', team_band = 'team_16_plus' where plan = 'starter';

-- ─── 2. Catalogue tables ──────────────────────────────────────────────────────

create table if not exists public.features (
  key   text primary key,
  label text not null,
  kind  text not null default 'flag' check (kind in ('flag', 'limit'))
);

create table if not exists public.plan_features (
  plan        text not null check (plan in ('starter', 'pro', 'business')),
  feature_key text not null references public.features(key) on delete cascade,
  enabled     boolean not null default true,
  limit_value integer,            -- for kind = 'limit'; null means no limit
  primary key (plan, feature_key)
);

create table if not exists public.addon_features (
  addon       text not null check (addon in ('ai_receptionist', 'marketing_emails', 'sms_credits')),
  feature_key text not null references public.features(key) on delete cascade,
  enabled     boolean not null default true,
  limit_value integer,
  primary key (addon, feature_key)
);

create table if not exists public.team_bands (
  band      text primary key,
  label     text not null,
  max_users integer           -- null = quoted, no fixed limit
);

-- ─── 3. Per-business tables ───────────────────────────────────────────────────

create table if not exists public.business_addons (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  addon       text not null check (addon in ('ai_receptionist', 'marketing_emails', 'sms_credits')),
  status      text not null default 'active' check (status in ('active', 'cancelled')),
  started_at  timestamptz not null default now(),
  ends_at     timestamptz,
  source      text not null default 'manual',     -- manual now, 'stripe' later
  note        text
);
create index if not exists business_addons_business on public.business_addons (business_id);

create table if not exists public.business_overrides (
  business_id uuid not null references public.businesses(id) on delete cascade,
  feature_key text not null references public.features(key) on delete cascade,
  enabled     boolean not null,
  limit_value integer,
  note        text,
  primary key (business_id, feature_key)
);

create table if not exists public.sms_usage (
  business_id uuid not null references public.businesses(id) on delete cascade,
  month       date not null,                       -- first day of the month
  used        integer not null default 0,
  extra_bought integer not null default 0,         -- extra SMS credits purchased
  primary key (business_id, month)
);

-- ─── 4. Row-level security: read only from the app ───────────────────────────

alter table public.features           enable row level security;
alter table public.plan_features      enable row level security;
alter table public.addon_features     enable row level security;
alter table public.team_bands         enable row level security;
alter table public.business_addons    enable row level security;
alter table public.business_overrides enable row level security;
alter table public.sms_usage          enable row level security;

drop policy if exists "read features"       on public.features;
drop policy if exists "read plan_features"  on public.plan_features;
drop policy if exists "read addon_features" on public.addon_features;
drop policy if exists "read team_bands"     on public.team_bands;
create policy "read features"       on public.features       for select to authenticated using (true);
create policy "read plan_features"  on public.plan_features  for select to authenticated using (true);
create policy "read addon_features" on public.addon_features for select to authenticated using (true);
create policy "read team_bands"     on public.team_bands     for select to authenticated using (true);

drop policy if exists "read own addons"    on public.business_addons;
drop policy if exists "read own overrides" on public.business_overrides;
drop policy if exists "read own sms usage" on public.sms_usage;
create policy "read own addons" on public.business_addons for select to authenticated
  using (business_id = (select business_id from public.users where id = auth.uid()));
create policy "read own overrides" on public.business_overrides for select to authenticated
  using (business_id = (select business_id from public.users where id = auth.uid()));
create policy "read own sms usage" on public.sms_usage for select to authenticated
  using (business_id = (select business_id from public.users where id = auth.uid()));

-- ─── 5. A business cannot change its own plan ────────────────────────────────

create or replace function public.protect_business_plan()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.plan is distinct from old.plan
          or new.team_band is distinct from old.team_band
          or new.billing_interval is distinct from old.billing_interval
          or new.plan_status is distinct from old.plan_status) then
    raise exception 'The plan can only be changed by Jobyra support';
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_business_plan() from public, anon, authenticated;

drop trigger if exists businesses_protect_plan on public.businesses;
create trigger businesses_protect_plan
  before update on public.businesses
  for each row execute function public.protect_business_plan();

-- ─── 6. Seed: the lists from the pricing page ────────────────────────────────

insert into public.features (key, label, kind) values
  ('customer_records',     'Customer and site records',               'flag'),
  ('jobs_equipment',       'Jobs and equipment records',              'flag'),
  ('leads',                'Leads and enquiry list',                  'flag'),
  ('quotes',               'Quotes, approvals and e-signatures',      'flag'),
  ('scheduling',           'Calendar and team scheduling',            'flag'),
  ('field_app',            'Field app with checklists and photos',    'flag'),
  ('service_schedule',     'Service schedule and due-soon list',      'flag'),
  ('invoices',             'Invoices and payment links',              'flag'),
  ('card_payments',        'Online card payments',                    'flag'),
  ('document_emails',      'Quote, invoice and booking emails',       'flag'),
  ('reporting_basic',      'Revenue, jobs and quotes reports',        'flag'),
  ('email_support',        'Email support',                           'flag'),
  ('qr_assets',            'QR asset records',                        'flag'),
  ('service_reminders',    'Automated service reminders',             'flag'),
  ('visit_messages',       'On-my-way and visit-moved messages',      'flag'),
  ('overdue_reminders',    'Overdue invoice reminders',               'flag'),
  ('review_requests',      'Review request after a job',              'flag'),
  ('accounting_sync',      'Xero and MYOB sync',                      'flag'),
  ('job_templates',        'Custom job templates',                    'flag'),
  ('custom_email_wording', 'Your own wording on every email',         'flag'),
  ('reporting_crew',       'Reporting by crew and job type',          'flag'),
  ('priority_support',     'Priority support',                        'flag'),
  ('ai_receptionist',      'AI receptionist',                         'flag'),
  ('marketing_emails',     'Marketing and promotional emails',        'flag'),
  ('sms_monthly',          'SMS credits included each month',         'limit')
on conflict (key) do nothing;

-- Which plan a feature starts on: 1 = Starter and up, 2 = Pro and up, 3 = Business only.
insert into public.plan_features (plan, feature_key, enabled)
select p.plan, f.key, p.rank >= f.min_rank
from (values ('starter', 1), ('pro', 2), ('business', 3)) as p(plan, rank)
cross join (values
  ('customer_records', 1), ('jobs_equipment', 1), ('leads', 1), ('quotes', 1), ('scheduling', 1),
  ('field_app', 1), ('service_schedule', 1), ('invoices', 1), ('card_payments', 1),
  ('document_emails', 1), ('reporting_basic', 1), ('email_support', 1),
  ('qr_assets', 2), ('service_reminders', 2), ('visit_messages', 2), ('overdue_reminders', 2),
  ('review_requests', 2), ('accounting_sync', 2),
  ('job_templates', 3), ('custom_email_wording', 3), ('reporting_crew', 3), ('priority_support', 3)
) as f(key, min_rank)
on conflict (plan, feature_key) do nothing;

-- The add-on features are off on every plan; the add-on itself switches them on.
insert into public.plan_features (plan, feature_key, enabled)
select p.plan, f.key, false
from (values ('starter'), ('pro'), ('business')) as p(plan)
cross join (values ('ai_receptionist'), ('marketing_emails')) as f(key)
on conflict (plan, feature_key) do nothing;

insert into public.plan_features (plan, feature_key, enabled, limit_value) values
  ('starter',  'sms_monthly', true, 0),
  ('pro',      'sms_monthly', true, 100),
  ('business', 'sms_monthly', true, 300)
on conflict (plan, feature_key) do nothing;

insert into public.addon_features (addon, feature_key, enabled) values
  ('ai_receptionist',  'ai_receptionist',  true),
  ('marketing_emails', 'marketing_emails', true)
on conflict (addon, feature_key) do nothing;

insert into public.team_bands (band, label, max_users) values
  ('solo',         'Just me',      1),
  ('team_2_5',     '2-5 people',   5),
  ('team_6_10',    '6-10 people',  10),
  ('team_11_15',   '11-15 people', 15),
  ('team_16_plus', '16+ people',   null)
on conflict (band) do nothing;

-- ─── 7. The one answer the app asks for ──────────────────────────────────────
--
-- Returns one row per feature: enabled, and limit_value where there is a limit.
-- Order of precedence: a per-business override wins; otherwise a feature is on if the plan OR an active
-- add-on includes it. A cancelled plan turns everything off. past_due keeps everything on (grace period).
-- Callable by a signed-in user for their own business only; the server (service role) can ask for any.

create or replace function public.business_entitlements(p_business uuid)
returns table (feature_key text, enabled boolean, limit_value integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_plan text;
  v_status text;
begin
  if current_user in ('authenticated', 'anon') and
     p_business is distinct from (select business_id from users where id = auth.uid()) then
    raise exception 'Not allowed';
  end if;

  select plan, plan_status into v_plan, v_status from businesses where id = p_business;
  if v_plan is null then
    return;
  end if;

  return query
  select
    f.key,
    case
      when o.feature_key is not null then o.enabled
      when v_status = 'cancelled' then false
      else coalesce(pf.enabled, false) or coalesce(af.any_enabled, false)
    end,
    case
      when o.feature_key is not null then o.limit_value
      when v_status = 'cancelled' then 0
      else pf.limit_value
    end
  from features f
  left join plan_features pf on pf.feature_key = f.key and pf.plan = v_plan
  left join business_overrides o on o.feature_key = f.key and o.business_id = p_business
  left join lateral (
    select bool_or(ad.enabled) as any_enabled
    from business_addons ba
    join addon_features ad on ad.addon = ba.addon and ad.feature_key = f.key
    where ba.business_id = p_business
      and ba.status = 'active'
      and (ba.ends_at is null or ba.ends_at > now())
  ) af on true;
end;
$$;

revoke execute on function public.business_entitlements(uuid) from public, anon;
grant execute on function public.business_entitlements(uuid) to authenticated, service_role;
