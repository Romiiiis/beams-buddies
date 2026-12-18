-- Jobyra admin sees plan requests sent from the CRM Plans page, and closes them once dealt with.
alter table public.plan_requests add column if not exists handled_at timestamptz;

create or replace function public.admin_list_plan_requests()
returns table (id uuid, business_id uuid, business_name text, requester_email text, plan text, team_size text, billing text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  return query
  select r.id, r.business_id, b.name, (select u.email from users u where u.id = r.requested_by), r.plan, r.team_size, r.billing, r.created_at
  from plan_requests r join businesses b on b.id = r.business_id
  where r.handled_at is null
  order by r.created_at;
end;
$$;

create or replace function public.admin_close_plan_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  update plan_requests set handled_at = now() where id = p_request and handled_at is null;
end;
$$;

revoke execute on function public.admin_list_plan_requests() from public, anon;
revoke execute on function public.admin_close_plan_request(uuid) from public, anon;
grant execute on function public.admin_list_plan_requests() to authenticated;
grant execute on function public.admin_close_plan_request(uuid) to authenticated;
