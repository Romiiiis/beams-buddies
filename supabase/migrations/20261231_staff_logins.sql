-- Staff logins. A staff member signs in with their own account, which is deliberately NOT a row in public.users:
-- every existing access rule goes through that table, so a staff account can read nothing by default. Everything
-- staff may see or change goes through the functions below, and only for visits they are on.

create table public.staff_logins (
  staff_id uuid primary key references public.staff_members(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null,
  user_id uuid unique references auth.users(id) on delete cascade,
  invite_hash text unique,
  invite_expires timestamptz,
  created_at timestamptz not null default now()
);
alter table public.staff_logins enable row level security;
-- The owner can see who has access; only the server creates or removes it
create policy "business members see staff logins" on public.staff_logins for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
revoke all on public.staff_logins from anon, authenticated;
grant select (staff_id, business_id, email, user_id, invite_expires, created_at) on public.staff_logins to authenticated;

alter table public.job_visits add column amount_to_collect numeric(10,2) check (amount_to_collect >= 0 and amount_to_collect <= 1000000);

-- Extra people on a visit, besides the one it is assigned to
create table public.visit_helpers (
  visit_id uuid not null references public.job_visits(id) on delete cascade,
  staff_id uuid not null references public.staff_members(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  primary key (visit_id, staff_id)
);
create index on public.visit_helpers (staff_id);
alter table public.visit_helpers enable row level security;
create policy "business members manage visit helpers" on public.visit_helpers for all to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())))
  with check (
    business_id = (select u.business_id from public.users u where u.id = (select auth.uid()))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_helpers.business_id)
    and exists (select 1 from public.staff_members s where s.id = staff_id and s.business_id = visit_helpers.business_id)
  );

create table public.visit_comments (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.job_visits(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  author_user uuid not null,
  author_name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.visit_comments (visit_id, created_at);
alter table public.visit_comments enable row level security;
create policy "business members read visit comments" on public.visit_comments for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));
create policy "business members add visit comments" on public.visit_comments for insert to authenticated
  with check (
    author_user = (select auth.uid())
    and business_id = (select u.business_id from public.users u where u.id = (select auth.uid()))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_comments.business_id)
  );
create policy "business members delete visit comments" on public.visit_comments for delete to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));

-- The signed-in staff member. Empty when they have left the team or the business can no longer use Jobuls.
create function public.current_staff()
returns table (staff_id uuid, business_id uuid, name text, business_name text, business_phone text, timezone text)
language sql stable security definer set search_path = public as $$
  select s.id, b.id, s.name, b.name, b.phone, coalesce(b.timezone, 'Australia/Sydney')
  from staff_logins l
  join staff_members s on s.id = l.staff_id and s.active
  join businesses b on b.id = s.business_id
  where l.user_id = auth.uid() and b.plan_status <> 'cancelled' and (b.trial_ends_at is null or b.trial_ends_at > now())
$$;

-- True when the signed-in staff member is on this visit
create function public.staff_on_visit(p_visit uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from job_visits v join current_staff() me on me.business_id = v.business_id
    where v.id = p_visit and (v.staff_id = me.staff_id or exists (select 1 from visit_helpers h where h.visit_id = v.id and h.staff_id = me.staff_id))
  )
$$;

create function public.visit_card(v public.job_visits) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', v.id, 'title', v.title, 'kind', v.kind, 'status', v.status, 'start_at', v.start_at, 'end_at', v.end_at,
    'amount', v.amount_to_collect,
    'customer', (select btrim(concat_ws(' ', c.first_name, c.last_name)) from customers c where c.id = v.customer_id),
    'phone', (select c.phone from customers c where c.id = v.customer_id),
    'address', coalesce(
      (select nullif(concat_ws(', ', nullif(t.address, ''), nullif(t.suburb, ''), nullif(btrim(concat_ws(' ', t.state, t.postcode)), '')), '') from customer_sites t where t.id = v.site_id),
      (select nullif(concat_ws(', ', nullif(c.address, ''), nullif(c.suburb, ''), nullif(btrim(concat_ws(' ', c.state, c.postcode)), '')), '') from customers c where c.id = v.customer_id))
  )
$$;

create function public.staff_jobs() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(visit_card(v) order by v.start_at), '[]'::jsonb)
  from job_visits v join current_staff() me on me.business_id = v.business_id
  where (v.staff_id = me.staff_id or exists (select 1 from visit_helpers h where h.visit_id = v.id and h.staff_id = me.staff_id))
    and v.start_at > now() - interval '14 days' and v.start_at < now() + interval '90 days'
$$;

create function public.staff_job(p_visit uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select visit_card(v) || jsonb_build_object(
    'notes', v.notes,
    'equipment', (select nullif(concat_ws(' ', j.brand, j.model, j.equipment_type), '') from jobs j where j.id = v.job_id),
    'team', (select coalesce(jsonb_agg(s.name order by s.name), '[]'::jsonb) from staff_members s
             where s.id = v.staff_id or s.id in (select h.staff_id from visit_helpers h where h.visit_id = v.id)),
    'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.author_name, 'body', m.body, 'at', m.created_at, 'mine', m.author_user = auth.uid()) order by m.created_at), '[]'::jsonb) from visit_comments m where m.visit_id = v.id),
    'checklists', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'title', k.title, 'items', k.items, 'signed', k.signed_at is not null) order by k.created_at), '[]'::jsonb) from visit_checklists k where k.visit_id = v.id)
  )
  from job_visits v where v.id = p_visit and staff_on_visit(v.id)
$$;

create function public.staff_set_status(p_visit uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not staff_on_visit(p_visit) then raise exception 'not_allowed'; end if;
  if p_status not in ('on_the_way', 'in_progress', 'completed') then raise exception 'bad_status'; end if;
  update job_visits set status = p_status, updated_at = now() where id = p_visit and status <> 'cancelled';
end $$;

create function public.staff_comment(p_visit uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare me record;
begin
  if not staff_on_visit(p_visit) then raise exception 'not_allowed'; end if;
  select * into me from current_staff();
  insert into visit_comments (visit_id, business_id, author_user, author_name, body) values (p_visit, me.business_id, auth.uid(), me.name, btrim(p_body));
end $$;

-- Tick one line of a checklist, or fill in its reading. A signed checklist is closed.
create function public.staff_tick(p_checklist uuid, p_item text, p_done boolean, p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not staff_on_visit((select visit_id from visit_checklists where id = p_checklist)) then raise exception 'not_allowed'; end if;
  update visit_checklists set items = (
    select coalesce(jsonb_agg(case when i->>'id' = p_item then i || jsonb_build_object('done', p_done, 'value', left(coalesce(p_value, ''), 500)) else i end order by n), '[]'::jsonb)
    from jsonb_array_elements(items) with ordinality as t(i, n)
  ) where id = p_checklist and signed_at is null;
end $$;

revoke execute on function public.current_staff(), public.staff_on_visit(uuid), public.visit_card(public.job_visits), public.staff_jobs(), public.staff_job(uuid),
  public.staff_set_status(uuid, text), public.staff_comment(uuid, text), public.staff_tick(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.current_staff(), public.staff_jobs(), public.staff_job(uuid),
  public.staff_set_status(uuid, text), public.staff_comment(uuid, text), public.staff_tick(uuid, text, boolean, text) to authenticated;
grant execute on function public.current_staff(), public.staff_on_visit(uuid) to service_role;

-- A staff account never gets a business of its own by accident
create or replace function public.bootstrap_my_business()
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_business_id uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in';
  end if;

  select business_id into v_business_id from users where id = v_uid;
  if v_business_id is not null then
    return v_business_id;
  end if;

  if exists (select 1 from staff_logins where user_id = v_uid) then
    raise exception 'staff_account';
  end if;

  select email into v_email from auth.users where id = v_uid;

  if v_email is null or exists (select 1 from businesses where email = v_email) then
    v_email := v_uid::text || '@pending.jobuls.app';
  end if;

  insert into businesses (name, email, industry)
  values ('', v_email, 'hvac')
  returning id into v_business_id;

  insert into users (id, business_id, email, full_name, role_title, role)
  values (v_uid, v_business_id, coalesce((select email from auth.users where id = v_uid), ''), '', '', 'owner');

  return v_business_id;
end;
$function$;

-- Lets the app send a staff account to its own screens, including after access has been switched off
create function public.is_staff_account() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_logins where user_id = auth.uid())
$$;
revoke execute on function public.is_staff_account() from public, anon;
grant execute on function public.is_staff_account() to authenticated;
