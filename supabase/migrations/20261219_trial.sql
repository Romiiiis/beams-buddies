-- Free trial: businesses created through the website sign-up get 14 days with every feature on.
-- After the 14 days they fall back to their plan (Starter). trial_ends_at can only be set by the server.

alter table public.businesses add column if not exists trial_ends_at timestamptz;

create or replace function public.protect_business_plan()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.plan is distinct from old.plan
          or new.team_band is distinct from old.team_band
          or new.billing_interval is distinct from old.billing_interval
          or new.plan_status is distinct from old.plan_status
          or new.trial_ends_at is distinct from old.trial_ends_at) then
    raise exception 'The plan can only be changed by Jobyra support';
  end if;
  return new;
end;
$$;

create or replace function public.business_entitlements(p_business uuid)
returns table (feature_key text, enabled boolean, limit_value integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_plan text;
  v_status text;
  v_trial boolean;
begin
  if current_user in ('authenticated', 'anon') and
     p_business is distinct from (select business_id from users where id = auth.uid()) then
    raise exception 'Not allowed';
  end if;

  select plan, plan_status, (trial_ends_at is not null and trial_ends_at > now())
    into v_plan, v_status, v_trial from businesses where id = p_business;
  if v_plan is null then
    return;
  end if;

  return query
  select
    f.key,
    case
      when o.feature_key is not null then o.enabled
      when v_status = 'cancelled' then false
      when v_trial then true
      else coalesce(pf.enabled, false) or coalesce(af.any_enabled, false)
    end,
    case
      when o.feature_key is not null then o.limit_value
      when v_status = 'cancelled' then 0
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

-- The website and welcome pages start the trial when a new business is first named.
create or replace function public.complete_onboarding(
  p_full_name text, p_role_title text, p_phone text,
  p_business_name text, p_industry text, p_abn text, p_address text,
  p_website text, p_team_band text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_business_id uuid;
  v_name text;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  v_business_id := public.bootstrap_my_business();
  select name into v_name from businesses where id = v_business_id;
  if coalesce(v_name, '') <> '' then return v_business_id; end if;
  if p_team_band is not null and p_team_band not in ('solo','team_2_5','team_6_10','team_11_15','team_16_plus') then
    raise exception 'Unknown team size';
  end if;
  update businesses set
    name = left(trim(coalesce(p_business_name, '')), 120),
    phone = nullif(left(trim(coalesce(p_phone, '')), 40), ''),
    industry = coalesce(nullif(left(trim(coalesce(p_industry, '')), 60), ''), industry),
    abn = nullif(left(trim(coalesce(p_abn, '')), 20), ''),
    address = nullif(left(trim(coalesce(p_address, '')), 200), ''),
    website = nullif(left(trim(coalesce(p_website, '')), 200), ''),
    team_band = coalesce(p_team_band, team_band),
    trial_ends_at = coalesce(trial_ends_at, now() + interval '14 days')
  where id = v_business_id;
  update users set
    full_name = left(trim(coalesce(p_full_name, '')), 120),
    role_title = nullif(left(trim(coalesce(p_role_title, '')), 80), '')
  where id = v_uid;
  return v_business_id;
end;
$$;

revoke execute on function public.complete_onboarding(text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.complete_onboarding(text,text,text,text,text,text,text,text,text) to authenticated;
