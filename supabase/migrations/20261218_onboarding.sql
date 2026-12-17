-- Website sign-up: the answers a new owner gives are saved in one call, so Settings is already filled in.
alter table public.businesses add column if not exists website text;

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
  -- Only a brand new, unnamed business can be set up this way. Later changes go through Settings.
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
    team_band = coalesce(p_team_band, team_band)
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
