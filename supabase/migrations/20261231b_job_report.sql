-- The job report: what the person on site records, seen by the business on the visit.

alter table public.job_visits
  add column work_done text check (char_length(work_done) <= 4000),
  add column parts_used text check (char_length(parts_used) <= 2000),
  add column collected_amount numeric(10,2) check (collected_amount >= 0 and collected_amount <= 1000000),
  add column paid_by text check (paid_by in ('cash', 'card', 'bank', 'not_paid'));

create function public.staff_report(p_visit uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('work_done', v.work_done, 'parts_used', v.parts_used, 'collected', v.collected_amount, 'paid_by', v.paid_by)
  from job_visits v where v.id = p_visit and staff_on_visit(v.id)
$$;

create function public.staff_save_report(p_visit uuid, p_work text, p_parts text, p_collected numeric, p_paid_by text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not staff_on_visit(p_visit) then raise exception 'not_allowed'; end if;
  update job_visits set
    work_done = nullif(btrim(p_work), ''), parts_used = nullif(btrim(p_parts), ''),
    collected_amount = p_collected, paid_by = nullif(p_paid_by, ''), updated_at = now()
  where id = p_visit;
end $$;

revoke execute on function public.staff_report(uuid), public.staff_save_report(uuid, text, text, numeric, text) from public, anon;
grant execute on function public.staff_report(uuid), public.staff_save_report(uuid, text, text, numeric, text) to authenticated;
