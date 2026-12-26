-- What each team member may use besides their own jobs, ticked by the owner on the Team page.
--
-- Owners are untouched: a staff account still has no row in public.users, so it can read nothing by default,
-- and every rule below is an extra one that only matches a team member who has that area ticked.
-- Settings, billing, team logins and permissions have no rule here on purpose: they stay with the owner.

alter table public.staff_members add column access text[] not null default '{}'
  check (access <@ array['customers', 'quotes', 'schedule', 'leads', 'invoices', 'reports', 'messaging']);

-- The signed-in team member's business, when they have any of these areas. Empty once they have left the team
-- or the business can no longer use Jobuls.
create function public.team_business(p_any text[]) returns uuid
language sql stable security definer set search_path = public as $$
  select b.id
  from staff_logins l
  join staff_members s on s.id = l.staff_id and s.active and s.business_id = l.business_id
  join businesses b on b.id = s.business_id
  where l.user_id = auth.uid() and s.access && p_any
    and b.plan_status <> 'cancelled' and (b.trial_ends_at is null or b.trial_ends_at > now())
$$;

create function public.my_access()
returns table (business_id uuid, name text, access text[])
language sql stable security definer set search_path = public as $$
  select b.id, s.name, s.access
  from staff_logins l
  join staff_members s on s.id = l.staff_id and s.active and s.business_id = l.business_id
  join businesses b on b.id = s.business_id
  where l.user_id = auth.uid() and cardinality(s.access) > 0
    and b.plan_status <> 'cancelled' and (b.trial_ends_at is null or b.trial_ends_at > now())
$$;

revoke execute on function public.team_business(text[]), public.my_access() from public, anon;
grant execute on function public.team_business(text[]), public.my_access() to authenticated, service_role;

-- Wage rates move off the team list, so someone who books jobs cannot read what others are paid
create table public.staff_pay (
  staff_id uuid primary key references public.staff_members(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  hourly_cost numeric(8,2) check (hourly_cost >= 0 and hourly_cost <= 1000)
);
alter table public.staff_pay enable row level security;
revoke all on public.staff_pay from anon;
grant select, insert, update, delete on public.staff_pay to authenticated;
grant all on public.staff_pay to service_role;
create policy "business members manage pay" on public.staff_pay for all to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())))
  with check (
    business_id = (select u.business_id from public.users u where u.id = (select auth.uid()))
    and exists (select 1 from public.staff_members s where s.id = staff_id and s.business_id = staff_pay.business_id)
  );
create policy "team: read pay" on public.staff_pay for select to authenticated
  using (business_id = (select public.team_business(array['reports'])));
insert into public.staff_pay (staff_id, business_id, hourly_cost)
  select id, business_id, hourly_cost from public.staff_members where hourly_cost is not null;

-- Read only, for anyone with something ticked
create policy "team: read business" on public.businesses for select to authenticated
  using (id = (select public.team_business(array['customers', 'quotes', 'schedule', 'leads', 'invoices', 'reports', 'messaging'])));
create policy "team: read settings" on public.business_settings for select to authenticated
  using (business_id = (select public.team_business(array['customers', 'quotes', 'schedule', 'leads', 'invoices', 'reports', 'messaging'])));

-- Customers, equipment and service reminders. Deleting a customer takes their history with it, so that stays with the owner.
create policy "team: read customers" on public.customers for select to authenticated
  using (business_id = (select public.team_business(array['customers'])));
create policy "team: add customers" on public.customers for insert to authenticated
  with check (business_id = (select public.team_business(array['customers'])));
create policy "team: change customers" on public.customers for update to authenticated
  using (business_id = (select public.team_business(array['customers'])))
  with check (business_id = (select public.team_business(array['customers'])));

create policy "team: properties" on public.customer_sites for all to authenticated
  using (business_id = (select public.team_business(array['customers'])))
  with check (
    business_id = (select public.team_business(array['customers']))
    and exists (select 1 from public.customers c where c.id = customer_id and c.business_id = customer_sites.business_id)
  );

create policy "team: read jobs" on public.jobs for select to authenticated
  using (business_id = (select public.team_business(array['customers', 'schedule', 'reports'])));
create policy "team: add jobs" on public.jobs for insert to authenticated
  with check (business_id = (select public.team_business(array['customers'])));
create policy "team: change jobs" on public.jobs for update to authenticated
  using (business_id = (select public.team_business(array['customers'])))
  with check (business_id = (select public.team_business(array['customers'])));
create policy "team: remove jobs" on public.jobs for delete to authenticated
  using (business_id = (select public.team_business(array['customers'])));

create policy "team: service records" on public.service_records for all to authenticated
  using (job_id in (select j.id from public.jobs j where j.business_id = (select public.team_business(array['customers']))))
  with check (job_id in (select j.id from public.jobs j where j.business_id = (select public.team_business(array['customers']))));
create policy "team: reminders" on public.reminders for all to authenticated
  using (job_id in (select j.id from public.jobs j where j.business_id = (select public.team_business(array['customers']))))
  with check (job_id in (select j.id from public.jobs j where j.business_id = (select public.team_business(array['customers']))));
create policy "team: registrations" on public.app_registrations for all to authenticated
  using (job_id in (select j.id from public.jobs j where j.business_id = (select public.team_business(array['customers']))))
  with check (job_id in (select j.id from public.jobs j where j.business_id = (select public.team_business(array['customers']))));
create policy "team: review clicks" on public.review_clicks for all to authenticated
  using (business_id = (select public.team_business(array['customers'])))
  with check (business_id = (select public.team_business(array['customers'])));

create policy "team: read reminder emails" on public.reminder_emails for select to authenticated
  using (business_id = (select public.team_business(array['customers', 'messaging'])));
create policy "team: log reminder emails" on public.reminder_emails for insert to authenticated
  with check (
    business_id = (select public.team_business(array['customers']))
    and exists (select 1 from public.jobs j where j.id = job_id and j.business_id = reminder_emails.business_id)
  );
create policy "team: read sent emails" on public.sent_emails for select to authenticated
  using (business_id = (select public.team_business(array['customers', 'messaging'])));
create policy "team: log sent emails" on public.sent_emails for insert to authenticated
  with check (business_id = (select public.team_business(array['customers'])));

-- Everyone's calendar
create policy "team: read visits" on public.job_visits for select to authenticated
  using (business_id = (select public.team_business(array['schedule', 'customers', 'reports', 'messaging'])));
create policy "team: book visits" on public.job_visits for insert to authenticated
  with check (
    business_id = (select public.team_business(array['schedule']))
    and (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.business_id = job_visits.business_id))
    and (customer_id is null or exists (select 1 from public.customers c where c.id = customer_id and c.business_id = job_visits.business_id))
    and (staff_id is null or exists (select 1 from public.staff_members s where s.id = staff_id and s.business_id = job_visits.business_id))
    and (series_id is null or exists (select 1 from public.visit_series v where v.id = series_id and v.business_id = job_visits.business_id))
  );
create policy "team: change visits" on public.job_visits for update to authenticated
  using (business_id = (select public.team_business(array['schedule'])))
  with check (
    business_id = (select public.team_business(array['schedule']))
    and (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.business_id = job_visits.business_id))
    and (customer_id is null or exists (select 1 from public.customers c where c.id = customer_id and c.business_id = job_visits.business_id))
    and (staff_id is null or exists (select 1 from public.staff_members s where s.id = staff_id and s.business_id = job_visits.business_id))
    and (series_id is null or exists (select 1 from public.visit_series v where v.id = series_id and v.business_id = job_visits.business_id))
  );
create policy "team: remove visits" on public.job_visits for delete to authenticated
  using (business_id = (select public.team_business(array['schedule'])));

create policy "team: repeat bookings" on public.visit_series for all to authenticated
  using (business_id = (select public.team_business(array['schedule'])))
  with check (business_id = (select public.team_business(array['schedule'])));
create policy "team: to be booked" on public.to_book for all to authenticated
  using (business_id = (select public.team_business(array['schedule'])))
  with check (
    business_id = (select public.team_business(array['schedule']))
    and (customer_id is null or exists (select 1 from public.customers c where c.id = customer_id and c.business_id = to_book.business_id))
    and (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.business_id = to_book.business_id))
    and (staff_id is null or exists (select 1 from public.staff_members s where s.id = staff_id and s.business_id = to_book.business_id))
  );
create policy "team: visit helpers" on public.visit_helpers for all to authenticated
  using (business_id = (select public.team_business(array['schedule'])))
  with check (
    business_id = (select public.team_business(array['schedule']))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_helpers.business_id)
    and exists (select 1 from public.staff_members s where s.id = staff_id and s.business_id = visit_helpers.business_id)
  );
create policy "team: checklists on visits" on public.visit_checklists for all to authenticated
  using (business_id = (select public.team_business(array['schedule'])))
  with check (
    business_id = (select public.team_business(array['schedule']))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_checklists.business_id)
    and (template_id is null or exists (select 1 from public.checklist_templates t where t.id = template_id and t.business_id = visit_checklists.business_id))
  );
create policy "team: checklist templates" on public.checklist_templates for all to authenticated
  using (business_id = (select public.team_business(array['schedule'])))
  with check (business_id = (select public.team_business(array['schedule'])));
create policy "team: visit photos" on public.visit_photos for all to authenticated
  using (business_id = (select public.team_business(array['schedule'])))
  with check (
    business_id = (select public.team_business(array['schedule']))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_photos.business_id)
    and (checklist_id is null or exists (select 1 from public.visit_checklists c where c.id = checklist_id and c.visit_id = visit_photos.visit_id and c.business_id = visit_photos.business_id))
  );
create policy "team: read visit comments" on public.visit_comments for select to authenticated
  using (business_id = (select public.team_business(array['schedule'])));
create policy "team: add visit comments" on public.visit_comments for insert to authenticated
  with check (
    author_user = (select auth.uid())
    and business_id = (select public.team_business(array['schedule']))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_comments.business_id)
  );
create policy "team: remove visit comments" on public.visit_comments for delete to authenticated
  using (business_id = (select public.team_business(array['schedule'])));
create policy "team: read visit reminders" on public.visit_reminders for select to authenticated
  using (business_id = (select public.team_business(array['schedule', 'messaging'])));
create policy "team: log visit reminders" on public.visit_reminders for insert to authenticated
  with check (
    business_id = (select public.team_business(array['schedule']))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_reminders.business_id)
  );
create policy "team: read visit messages" on public.visit_messages for select to authenticated
  using (business_id = (select public.team_business(array['schedule', 'messaging'])));
create policy "team: log visit messages" on public.visit_messages for insert to authenticated
  with check (
    business_id = (select public.team_business(array['schedule']))
    and exists (select 1 from public.job_visits v where v.id = visit_id and v.business_id = visit_messages.business_id)
  );

-- Who is on the team and when they are away (not their pay). Changing the team stays with the owner.
create policy "team: read staff" on public.staff_members for select to authenticated
  using (business_id = (select public.team_business(array['schedule', 'reports'])));
create policy "team: read time off" on public.staff_time_off for select to authenticated
  using (business_id = (select public.team_business(array['schedule'])));

create policy "team: read leads" on public.leads for select to authenticated
  using (business_id = (select public.team_business(array['leads', 'reports'])));
create policy "team: add leads" on public.leads for insert to authenticated
  with check (business_id = (select public.team_business(array['leads'])));
create policy "team: change leads" on public.leads for update to authenticated
  using (business_id = (select public.team_business(array['leads'])))
  with check (business_id = (select public.team_business(array['leads'])));
create policy "team: remove leads" on public.leads for delete to authenticated
  using (business_id = (select public.team_business(array['leads'])));

create policy "team: read quotes" on public.quotes for select to authenticated
  using (business_id = (select public.team_business(array['quotes', 'invoices', 'reports', 'messaging'])));
create policy "team: add quotes" on public.quotes for insert to authenticated
  with check (business_id = (select public.team_business(array['quotes'])));
create policy "team: change quotes" on public.quotes for update to authenticated
  using (business_id = (select public.team_business(array['quotes'])))
  with check (business_id = (select public.team_business(array['quotes'])));
create policy "team: remove quotes" on public.quotes for delete to authenticated
  using (business_id = (select public.team_business(array['quotes'])));

create policy "team: read invoices" on public.invoices for select to authenticated
  using (business_id = (select public.team_business(array['invoices', 'reports', 'messaging'])));
create policy "team: add invoices" on public.invoices for insert to authenticated
  with check (business_id = (select public.team_business(array['invoices'])));
create policy "team: change invoices" on public.invoices for update to authenticated
  using (business_id = (select public.team_business(array['invoices'])))
  with check (business_id = (select public.team_business(array['invoices'])));
create policy "team: remove invoices" on public.invoices for delete to authenticated
  using (business_id = (select public.team_business(array['invoices'])));
create policy "team: read payments" on public.invoice_payments for select to authenticated
  using (business_id = (select public.team_business(array['invoices', 'reports', 'messaging'])));
create policy "team: record payments" on public.invoice_payments for all to authenticated
  using (business_id = (select public.team_business(array['invoices'])))
  with check (
    business_id = (select public.team_business(array['invoices']))
    and exists (select 1 from public.invoices i where i.id = invoice_id and i.business_id = invoice_payments.business_id)
  );

create policy "team: expenses" on public.expenses for all to authenticated
  using (business_id = (select public.team_business(array['reports'])))
  with check (
    business_id = (select public.team_business(array['reports']))
    and (job_id is null or exists (select 1 from public.jobs j where j.id = job_id and j.business_id = expenses.business_id))
  );

-- Marketing and customer emails. Connecting or disconnecting a mailbox stays with the owner.
create policy "team: read email accounts" on public.email_accounts for select to authenticated
  using (business_id = (select public.team_business(array['messaging'])));
create policy "team: read emails" on public.email_messages for select to authenticated
  using (business_id = (select public.team_business(array['messaging'])));
create policy "team: read automation settings" on public.automation_settings for select to authenticated
  using (business_id = (select public.team_business(array['messaging'])));
create policy "team: add automation settings" on public.automation_settings for insert to authenticated
  with check (business_id = (select public.team_business(array['messaging'])));
create policy "team: change automation settings" on public.automation_settings for update to authenticated
  using (business_id = (select public.team_business(array['messaging'])))
  with check (business_id = (select public.team_business(array['messaging'])));
create policy "team: read automation log" on public.automation_log for select to authenticated
  using (business_id = (select public.team_business(array['messaging'])));
create policy "team: custom automations" on public.custom_automations for all to authenticated
  using (business_id = (select public.team_business(array['messaging'])))
  with check (business_id = (select public.team_business(array['messaging'])));
create policy "team: read promo campaigns" on public.promo_campaigns for select to authenticated
  using (business_id = (select public.team_business(array['messaging'])));

-- Job photos
create policy "team: visit photos read" on storage.objects for select to authenticated
  using (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = (select public.team_business(array['schedule']))::text);
create policy "team: visit photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = (select public.team_business(array['schedule']))::text);
create policy "team: visit photos remove" on storage.objects for delete to authenticated
  using (bucket_id = 'visit-photos' and (storage.foldername(name))[1] = (select public.team_business(array['schedule']))::text);

-- Three helpers looked the business up in public.users only
create or replace function public.next_invoice_number()
returns text language sql stable set search_path to '' as $function$
  select 'INV-' || lpad((coalesce(max((substring(i.invoice_number from '(\d{1,9})$'))::bigint), 0) + 1)::text, 4, '0')
  from public.invoices i
  where i.business_id = coalesce(
    (select u.business_id from public.users u where u.id = (select auth.uid())),
    (select public.team_business(array['invoices'])));
$function$;

create or replace function public.set_lead_business()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.business_id is null then
    select business_id into new.business_id from users where id = auth.uid();
  end if;
  if new.business_id is null then
    new.business_id := team_business(array['leads']);
  end if;
  return new;
end;
$function$;

create or replace function public.business_entitlements(p_business uuid)
returns table(feature_key text, enabled boolean, limit_value integer)
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  v_plan text;
  v_status text;
  v_trial boolean;
  v_ended boolean;
begin
  if current_setting('role', true) in ('authenticated', 'anon')
     and p_business is distinct from (select business_id from users where id = auth.uid())
     and p_business is distinct from team_business(array['customers', 'quotes', 'schedule', 'leads', 'invoices', 'reports', 'messaging']) then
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
$function$;
