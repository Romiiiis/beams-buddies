-- Keep pages in step with each other - 2026-12-11
--
-- 1. Finishing a service visit now records the service, so the unit's next service date moves forward
--    (before this, a finished unit stayed "Overdue" on every page).
-- 2. Changing a job's install date or interval now moves its next service date too.
-- 3. Pages can listen for changes and refresh themselves.

-- 1. Service history comes from finished service visits ----------------------------------------------

alter table public.service_records add column if not exists visit_id uuid references public.job_visits(id) on delete cascade;
create unique index if not exists service_records_visit_key on public.service_records (visit_id);

alter table public.service_records drop constraint if exists service_records_service_type_check;
alter table public.service_records add constraint service_records_service_type_check
  check (service_type = any (array['service', 'annual_clean', 'filter_check', 'repair', 'warranty_claim', 'other']));

-- The next service is one interval after the latest recorded service, or after installation if there is none.
create or replace function public.next_service_for(p_job uuid, p_install date, p_months integer)
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select (coalesce((select max(s.service_date) from public.service_records s where s.job_id = p_job), p_install)
          + make_interval(months => p_months))::date
$$;
revoke all on function public.next_service_for(uuid, date, integer) from public, anon;
grant execute on function public.next_service_for(uuid, date, integer) to authenticated, service_role;

create or replace function public.update_next_service_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.jobs j set next_service_date = public.next_service_for(j.id, j.install_date, j.service_interval_months)
      where j.id = old.job_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.jobs j set next_service_date = public.next_service_for(j.id, j.install_date, j.service_interval_months)
      where j.id = new.job_id;
  end if;
  return null;
end;
$$;

drop trigger if exists after_service_logged on public.service_records;
create trigger after_service_logged
  after insert or update or delete on public.service_records
  for each row execute function public.update_next_service_date();

create or replace function public.visit_records_service()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'completed' and new.kind = 'service' and new.job_id is not null
     and exists (select 1 from public.jobs j where j.id = new.job_id and j.business_id = new.business_id) then
    insert into public.service_records (job_id, service_date, service_type, visit_id)
    values (
      new.job_id,
      (new.start_at at time zone coalesce((select b.timezone from public.businesses b where b.id = new.business_id), 'Australia/Sydney'))::date,
      'service',
      new.id
    )
    on conflict (visit_id) do update set job_id = excluded.job_id, service_date = excluded.service_date;
  else
    -- Reopened, cancelled or moved to other work: take back the record this visit made
    delete from public.service_records where visit_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function public.visit_records_service() from public, anon, authenticated;

drop trigger if exists job_visits_service_record on public.job_visits;
create trigger job_visits_service_record
  after insert or update of status, kind, job_id, start_at on public.job_visits
  for each row execute function public.visit_records_service();

-- 2. Editing the install date or interval moves the next service date --------------------------------

create or replace function public.reschedule_next_service_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.install_date is distinct from old.install_date or new.service_interval_months is distinct from old.service_interval_months then
    new.next_service_date := public.next_service_for(new.id, new.install_date, new.service_interval_months);
  end if;
  return new;
end;
$$;

drop trigger if exists on_job_schedule_change on public.jobs;
create trigger on_job_schedule_change
  before update of install_date, service_interval_months on public.jobs
  for each row execute function public.reschedule_next_service_date();

-- 3. Live updates (row-level security still decides who hears about what) ----------------------------

do $$
declare t text;
begin
  foreach t in array array['customers', 'jobs', 'invoices', 'quotes', 'leads', 'job_visits', 'to_book', 'review_clicks']
  loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
