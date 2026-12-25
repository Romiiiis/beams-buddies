-- AI receptionist - 2026-12-25
--
-- One phone number per business. A call or text to that number is matched to its business, answered using only that
-- business's own details, and filed as an enquiry. Everything here is additive: new tables, three new columns on leads.
--
--   receptionist_settings   what each business tells its receptionist (services, prices, hours, permissions)
--   receptionist_numbers    which phone number belongs to which business. Only the Jobuls owner can change it
--   receptionist_calls      the record of each call and text conversation
--   receptionist_platform   the shared voice agent's ids (server only)
--
-- A staff login is not a row in public.users, so it can read none of this.

-- 1. Each business's own settings
create table if not exists public.receptionist_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  enabled boolean not null default false,
  assistant_name text not null default 'Chloe' check (char_length(assistant_name) between 1 and 40),
  greeting text not null default '' check (char_length(greeting) <= 300),
  hours text not null default '' check (char_length(hours) <= 600),
  service_area text not null default '' check (char_length(service_area) <= 600),
  notes text not null default '' check (char_length(notes) <= 4000),
  urgent_notes text not null default '' check (char_length(urgent_notes) <= 600),
  services jsonb not null default '[]'::jsonb check (jsonb_typeof(services) = 'array' and jsonb_array_length(services) <= 80),
  faqs jsonb not null default '[]'::jsonb check (jsonb_typeof(faqs) = 'array' and jsonb_array_length(faqs) <= 40),
  quote_prices boolean not null default true,
  take_bookings boolean not null default true,
  take_quotes boolean not null default true,
  auto_book boolean not null default false,
  booking_minutes integer not null default 60 check (booking_minutes between 15 and 480),
  notice_hours integer not null default 12 check (notice_hours between 0 and 336),
  owner_mobile text not null default '' check (owner_mobile = '' or owner_mobile ~ '^\+[1-9][0-9]{7,14}$'),
  sms_owner boolean not null default true,
  sms_customer boolean not null default true,
  transfer_urgent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.receptionist_settings enable row level security;
drop policy if exists "business members manage receptionist settings" on public.receptionist_settings;
create policy "business members manage receptionist settings" on public.receptionist_settings for all to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())))
  with check (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
revoke all on public.receptionist_settings from anon;

-- 2. Phone numbers. A business reads its own; only the platform owner's function (below) writes them, so nobody can
--    claim a number that is not theirs.
create table if not exists public.receptionist_numbers (
  phone_number text primary key check (phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  business_id uuid not null unique references public.businesses(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.receptionist_numbers enable row level security;
drop policy if exists "business members see their receptionist number" on public.receptionist_numbers;
create policy "business members see their receptionist number" on public.receptionist_numbers for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
revoke all on public.receptionist_numbers from anon, authenticated;
grant select on public.receptionist_numbers to authenticated;

-- 3. Calls and text conversations. Written by the server only; a business can read and delete its own.
create table if not exists public.receptionist_calls (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  channel text not null check (channel in ('call', 'text')),
  retell_call_id text unique,
  caller_number text not null default '',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer,
  outcome text check (outcome in ('booked', 'booking_request', 'quote_request', 'callback', 'urgent', 'enquiry', 'incomplete', 'wrong_number', 'spam')),
  summary text not null default '',
  transcript text not null default '',
  messages jsonb not null default '[]'::jsonb,
  details jsonb not null default '{}'::jsonb,
  recording_url text not null default '',
  lead_id uuid references public.leads(id) on delete set null,
  visit_id uuid references public.job_visits(id) on delete set null,
  processed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists receptionist_calls_recent on public.receptionist_calls (business_id, started_at desc);
create index if not exists receptionist_calls_thread on public.receptionist_calls (business_id, caller_number, updated_at desc) where channel = 'text';
create index if not exists receptionist_calls_lead on public.receptionist_calls (lead_id);
alter table public.receptionist_calls enable row level security;
drop policy if exists "business members read receptionist calls" on public.receptionist_calls;
create policy "business members read receptionist calls" on public.receptionist_calls for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
drop policy if exists "business members delete receptionist calls" on public.receptionist_calls;
create policy "business members delete receptionist calls" on public.receptionist_calls for delete to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
revoke all on public.receptionist_calls from anon, authenticated;
grant select, delete on public.receptionist_calls to authenticated;

-- 4. The shared voice agent, created once from the Admin page. No policies: server only.
create table if not exists public.receptionist_platform (
  id integer primary key default 1 check (id = 1),
  llm_id text,
  agent_id text,
  updated_at timestamptz not null default now()
);
alter table public.receptionist_platform enable row level security;
revoke all on public.receptionist_platform from anon, authenticated;

-- 5. Enquiries made by the receptionist say so, can be urgent, and can point at the visit it booked
alter table public.leads add column if not exists source text;
alter table public.leads add column if not exists urgent boolean not null default false;
alter table public.leads add column if not exists visit_id uuid references public.job_visits(id) on delete set null;

-- 6. The platform owner gives a business its number, or takes it away with an empty value
create or replace function public.admin_set_receptionist_number(p_business uuid, p_number text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  if not exists (select 1 from businesses where id = p_business) then raise exception 'Business not found'; end if;
  if coalesce(p_number, '') <> '' and exists (select 1 from receptionist_numbers where phone_number = p_number and business_id <> p_business) then
    raise exception 'That number already belongs to another business';
  end if;
  delete from receptionist_numbers where business_id = p_business;
  if coalesce(p_number, '') <> '' then
    insert into receptionist_numbers (phone_number, business_id) values (p_number, p_business);
  end if;
end $$;

create or replace function public.admin_receptionist_numbers()
returns table (business_id uuid, phone_number text)
language sql stable security definer set search_path = public as $$
  select n.business_id, n.phone_number from receptionist_numbers n where is_platform_admin()
$$;

-- 7. Texts the receptionist sends count towards the month's allowance (server only)
create or replace function public.receptionist_count_sms(p_business uuid, p_count integer)
returns void language sql security definer set search_path = public as $$
  insert into sms_usage (business_id, month, used)
  values (p_business, date_trunc('month', now())::date, greatest(p_count, 0))
  on conflict (business_id, month) do update set used = sms_usage.used + greatest(p_count, 0)
$$;

-- 8. Two texts arriving at once must not overwrite each other (server only)
create or replace function public.receptionist_append_message(p_id uuid, p_message jsonb)
returns jsonb language sql security definer set search_path = public as $$
  update receptionist_calls set messages = messages || jsonb_build_array(p_message), updated_at = now()
  where id = p_id returning messages
$$;

-- 9. Test chats cost money too, so they are counted per day (server only)
create table if not exists public.receptionist_tests (
  business_id uuid not null references public.businesses(id) on delete cascade,
  day date not null,
  used integer not null default 0,
  primary key (business_id, day)
);
alter table public.receptionist_tests enable row level security;
revoke all on public.receptionist_tests from anon, authenticated;

create or replace function public.receptionist_count_test(p_business uuid)
returns integer language sql security definer set search_path = public as $$
  insert into receptionist_tests (business_id, day, used) values (p_business, current_date, 1)
  on conflict (business_id, day) do update set used = receptionist_tests.used + 1
  returning used
$$;

revoke execute on function public.admin_set_receptionist_number(uuid, text), public.admin_receptionist_numbers(),
  public.receptionist_count_sms(uuid, integer), public.receptionist_append_message(uuid, jsonb),
  public.receptionist_count_test(uuid) from public, anon, authenticated;
grant execute on function public.admin_set_receptionist_number(uuid, text), public.admin_receptionist_numbers() to authenticated;
grant execute on function public.receptionist_count_sms(uuid, integer), public.receptionist_append_message(uuid, jsonb),
  public.receptionist_count_test(uuid) to service_role;
