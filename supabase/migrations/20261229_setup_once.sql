-- Team size sets the price and the staff limit, and the trial is once only. Blanking the business name and
-- running the set-up pages again used to reset both.

alter table public.businesses add column if not exists onboarded_at timestamptz;

update public.businesses set onboarded_at = now()
where onboarded_at is null
  and (coalesce(name, '') <> '' or trial_ends_at is not null
       or id in (select business_id from public.business_billing));

create or replace function public.protect_business_plan()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.plan is distinct from old.plan
          or new.team_band is distinct from old.team_band
          or new.billing_interval is distinct from old.billing_interval
          or new.plan_status is distinct from old.plan_status
          or new.trial_ends_at is distinct from old.trial_ends_at
          or new.onboarded_at is distinct from old.onboarded_at) then
    raise exception 'The plan can only be changed by Jobuls support';
  end if;
  return new;
end;
$$;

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
    -- Team size and the free trial are given once. Running setup again cannot change either.
    team_band = case when onboarded_at is null then coalesce(p_team_band, team_band) else team_band end,
    trial_ends_at = case when onboarded_at is null then coalesce(trial_ends_at, now() + interval '14 days') else trial_ends_at end,
    onboarded_at = coalesce(onboarded_at, now())
  where id = v_business_id;
  update users set
    full_name = left(trim(coalesce(p_full_name, '')), 120),
    role_title = nullif(left(trim(coalesce(p_role_title, '')), 80), '')
  where id = v_uid;
  return v_business_id;
end;
$$;

