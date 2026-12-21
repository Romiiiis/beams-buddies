-- Subscriptions are followed after payment, an ended trial locks the account until it is paid,
-- and password reset emails are sent by Jobyra. Both new tables are for the server only.

create table if not exists public.business_billing (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  pending_session_id text,        -- a checkout that was started and not yet confirmed
  pending_at timestamptz,
  past_due_since timestamptz,
  checked_at timestamptz
);

create table if not exists public.password_reset_requests (
  email_hash text primary key,
  sent_at timestamptz not null default now()
);

alter table public.business_billing enable row level security;
alter table public.password_reset_requests enable row level security;
revoke all on public.business_billing, public.password_reset_requests from anon, authenticated;

create or replace function public.business_entitlements(p_business uuid)
returns table (feature_key text, enabled boolean, limit_value integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_plan text;
  v_status text;
  v_trial boolean;
  v_ended boolean;
begin
  if current_user in ('authenticated', 'anon') and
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

-- Setting someone's plan by hand on the Admin page also ends their trial, so it unlocks them
create or replace function public.admin_set_plan(p_business uuid, p_plan text, p_band text, p_interval text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Not allowed'; end if;
  update businesses
     set plan = p_plan, team_band = p_band, billing_interval = p_interval, plan_status = p_status,
         trial_ends_at = case when trial_ends_at <= now() and p_status = 'active' then null else trial_ends_at end
   where id = p_business;
  if not found then raise exception 'Business not found'; end if;
end;
$$;
