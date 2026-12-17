-- Platform admin tools and the team size limit - 2026-12-18 (stages 2 and 4)
--
-- platform_admins: the Jobyra owner's login. No policies, so nobody can read or change the list from the app.
-- The admin_* functions check is_platform_admin() themselves, then change plans and add-ons. They are the
-- only way the app can change a plan; the trigger from the first migration still blocks everything else.
-- Team limit: a database trigger stops a business adding more active team members than its team size allows,
-- so the limit cannot be bypassed from the app.

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.platform_admins enable row level security;

insert into public.platform_admins (user_id) values ('f9390c29-9f3b-46eb-a13e-f52d699bd291')
on conflict do nothing;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;

create or replace function public.admin_list_businesses()
returns table (id uuid, name text, owner_email text, plan text, team_band text, billing_interval text,
               plan_status text, addons text[], created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  return query
  select b.id, b.name, (select u.email from users u where u.business_id = b.id order by u.created_at nulls last limit 1),
         b.plan, b.team_band, b.billing_interval, b.plan_status,
         coalesce((select array_agg(distinct ba.addon order by ba.addon) from business_addons ba
                   where ba.business_id = b.id and ba.status = 'active' and (ba.ends_at is null or ba.ends_at > now())), '{}'),
         b.created_at
  from businesses b
  order by b.created_at;
end;
$$;

create or replace function public.admin_set_plan(p_business uuid, p_plan text, p_band text, p_interval text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  update businesses
     set plan = p_plan, team_band = p_band, billing_interval = p_interval, plan_status = p_status
   where id = p_business;
  if not found then raise exception 'Business not found'; end if;
end;
$$;

create or replace function public.admin_set_addon(p_business uuid, p_addon text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  if p_on then
    if not exists (select 1 from business_addons where business_id = p_business and addon = p_addon and status = 'active'
                   and (ends_at is null or ends_at > now())) then
      insert into business_addons (business_id, addon, status, source, note) values (p_business, p_addon, 'active', 'manual', 'Switched on by Jobyra admin');
    end if;
  else
    update business_addons set status = 'cancelled', ends_at = now()
     where business_id = p_business and addon = p_addon and status = 'active';
  end if;
end;
$$;

revoke execute on function public.is_platform_admin() from public, anon;
revoke execute on function public.admin_list_businesses() from public, anon;
revoke execute on function public.admin_set_plan(uuid, text, text, text, text) from public, anon;
revoke execute on function public.admin_set_addon(uuid, text, boolean) from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.admin_list_businesses() to authenticated;
grant execute on function public.admin_set_plan(uuid, text, text, text, text) to authenticated;
grant execute on function public.admin_set_addon(uuid, text, boolean) to authenticated;

-- Team size limit on active team members
create or replace function public.enforce_team_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_max integer;
  v_count integer;
begin
  if new.active is not true then return new; end if;
  select tb.max_users into v_max
    from businesses b join team_bands tb on tb.band = b.team_band
   where b.id = new.business_id;
  if v_max is null then return new; end if;
  select count(*) into v_count from staff_members where business_id = new.business_id and active = true
     and (tg_op = 'INSERT' or id <> new.id);
  if v_count >= v_max then
    raise exception 'Your plan allows up to % team members. Contact Jobyra to upgrade.', v_max;
  end if;
  return new;
end;
$$;

revoke execute on function public.enforce_team_limit() from public, anon, authenticated;

drop trigger if exists staff_members_team_limit on public.staff_members;
create trigger staff_members_team_limit
  before insert or update of active on public.staff_members
  for each row execute function public.enforce_team_limit();
