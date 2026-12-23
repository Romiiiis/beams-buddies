-- A QR sticker can be scanned by anyone, so registering only fills gaps and never replaces saved details.

create or replace function public.register_job_by_qr_token(
  p_token text, p_first_name text, p_last_name text, p_email text, p_phone text, p_device_type text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_job jobs%rowtype;
begin
  select * into v_job from jobs where p_token is not null and length(p_token) >= 32 and qr_code_token = p_token;
  if not found then
    return false;
  end if;

  update customers
  set first_name = coalesce(nullif(trim(first_name), ''), nullif(trim(left(p_first_name, 100)), ''), first_name),
      last_name  = coalesce(nullif(trim(last_name), ''), nullif(trim(left(p_last_name, 100)), ''), last_name),
      email      = coalesce(nullif(trim(email), ''), nullif(trim(left(p_email, 200)), ''), email),
      phone      = coalesce(nullif(trim(phone), ''), nullif(trim(left(p_phone, 50)), ''), phone)
  where id = v_job.customer_id;

  insert into app_registrations (job_id, customer_id, device_type)
  values (v_job.id, v_job.customer_id,
          case when p_device_type in ('ios', 'android', 'web') then p_device_type else 'web' end);

  return true;
end;
$$;

-- Customer tapped a review link on the QR page.
create or replace function public.mark_review_clicked_by_qr_token(p_token text, p_platform text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_job jobs%rowtype;
begin
  select * into v_job from jobs where p_token is not null and length(p_token) >= 32 and qr_code_token = p_token;
  if not found then
    return;
  end if;

  update jobs set review_link_clicked = true where id = v_job.id;

  if p_platform is not null and length(trim(p_platform)) > 0 then
    insert into review_clicks (job_id, customer_id, business_id, platform)
    values (v_job.id, v_job.customer_id, v_job.business_id, left(trim(p_platform), 50));
  end if;
end;
$$;

-- Review link opened from a reminder (/track-review). Business and customer are taken
-- from the job itself, never from the link, so a link can't write into another business.
create or replace function public.record_review_click(p_job_id uuid, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_job jobs%rowtype;
begin
  select * into v_job from jobs where id = p_job_id;
  if not found or p_platform is null or length(trim(p_platform)) = 0 then
    return;
  end if;

  update jobs set review_link_clicked = true where id = v_job.id;
  insert into review_clicks (job_id, customer_id, business_id, platform)
  values (v_job.id, v_job.customer_id, v_job.business_id, left(trim(p_platform), 50));
end;
$$;

revoke execute on function public.get_job_by_qr_token(text) from public;
