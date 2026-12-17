-- Numbers for the admin page (Plans and add-ons) - 2026-12-19
-- One row per business: active team members against the team size limit, customers, texts used this month,
-- extra SMS credits bought, and how many per-business overrides it has. Platform admin only: for anyone
-- else the function returns no rows.

create or replace function public.admin_business_stats()
returns table (business_id uuid, team_members integer, team_limit integer, customers integer,
               sms_used integer, sms_extra integer, overrides integer)
language sql stable security definer set search_path = public as $$
  select b.id,
         (select count(*)::int from staff_members s where s.business_id = b.id and s.active = true),
         tb.max_users,
         (select count(*)::int from customers c where c.business_id = b.id),
         coalesce((select u.used from sms_usage u where u.business_id = b.id and u.month = date_trunc('month', now())::date), 0),
         coalesce((select sum(u.extra_bought)::int from sms_usage u where u.business_id = b.id), 0),
         (select count(*)::int from business_overrides o where o.business_id = b.id)
  from businesses b
  left join team_bands tb on tb.band = b.team_band
  where is_platform_admin();
$$;

revoke execute on function public.admin_business_stats() from public, anon;
grant execute on function public.admin_business_stats() to authenticated;
