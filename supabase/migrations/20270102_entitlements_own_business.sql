-- business_entitlements() really is limited to the caller's own business.
--
-- The old check asked whether current_user was 'authenticated' or 'anon'. Inside a security definer
-- function current_user is the function's owner, so the answer was always no, and a signed-in user who
-- had another business's id could read what that business has. current_setting('role') is the role
-- the API switched to for the request, and security definer does not change it:
--   authenticated, anon   a request from the app: own business only
--   service_role          our server: any business
--   none                  SQL editor and migrations: any business
--
-- Only the check changes. The rest of the function is as it was in 20261227_billing_and_lockout.sql.
--
-- protect_business_plan() and protect_business_email_domain() also test current_user, and that is
-- right: they are not security definer, so a direct update from the app is refused, while
-- admin_set_plan() and complete_onboarding() (which are) get past them as intended. Leave them.

create or replace function public.business_entitlements(p_business uuid)
returns table (feature_key text, enabled boolean, limit_value integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_plan text;
  v_status text;
  v_trial boolean;
  v_ended boolean;
begin
  if current_setting('role', true) in ('authenticated', 'anon') and
     p_business is distinct from (select business_id from users where id = auth.uid()) then
    raise exception 'Not allowed';
  end if;

  select plan, plan_status, (trial_ends_at is not null and trial_ends_at > now()), (trial_ends_at is not null and trial_ends_at <= now())
    into v_plan, v_status, v_trial, v_ended from businesses where id = p_business;
  if v_plan is null then
    return;
  end if;

  return query
  select
    f.key,
    case
      when o.feature_key is not null then o.enabled
      when v_status = 'cancelled' or v_ended then false
      when v_trial then true
      else coalesce(pf.enabled, false) or coalesce(af.any_enabled, false)
    end,
    case
      when o.feature_key is not null then o.limit_value
      when v_status = 'cancelled' or v_ended then 0
      when v_trial then (select tp.limit_value from plan_features tp where tp.feature_key = f.key and tp.plan = 'business')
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
