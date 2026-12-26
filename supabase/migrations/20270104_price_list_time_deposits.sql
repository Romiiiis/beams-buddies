-- Price list for the team, clocking on and off jobs, and deposits on accepted quotes - 2026-12-26

-- 1. Price list: people who write quotes or invoices can pick from it. Only the owner changes it. -----------

create policy "team: read price list" on public.products for select to authenticated
  using (business_id = (select public.team_business(array['quotes','invoices'])));

-- 2. Time tracking ----------------------------------------------------------------------------------------

create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  visit_id uuid references public.job_visits(id) on delete set null,
  staff_id uuid references public.staff_members(id) on delete cascade, -- null = the owner
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  constraint time_entries_order check (ended_at is null or ended_at >= started_at)
);

create index if not exists time_entries_business_idx on public.time_entries(business_id, started_at);
create index if not exists time_entries_visit_idx on public.time_entries(visit_id);
-- One running clock per person
create unique index if not exists time_entries_open_staff on public.time_entries(staff_id) where ended_at is null and staff_id is not null;
create unique index if not exists time_entries_open_owner on public.time_entries(business_id) where ended_at is null and staff_id is null;

alter table public.time_entries enable row level security;

create policy "owner manages time" on public.time_entries for all to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())))
  with check (
    business_id = (select u.business_id from public.users u where u.id = (select auth.uid()))
    and (visit_id is null or exists (select 1 from public.job_visits v where v.id = time_entries.visit_id and v.business_id = time_entries.business_id))
    and (staff_id is null or exists (select 1 from public.staff_members s where s.id = time_entries.staff_id and s.business_id = time_entries.business_id))
  );
create policy "team: read time" on public.time_entries for select to authenticated
  using (business_id = (select public.team_business(array['reports','schedule'])));

-- Staff logins cannot read any table, so they clock on and off through these
create or replace function public.staff_clock(p_visit uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me record;
begin
  select * into me from public.current_staff() limit 1;
  if me.staff_id is null or not public.staff_on_visit(p_visit) then raise exception 'not_allowed'; end if;
  if p_on then
    if exists (select 1 from public.job_visits where id = p_visit and status = 'cancelled') then raise exception 'cancelled'; end if;
    -- Starting on this job stops the clock on any other
    update public.time_entries set ended_at = now() where staff_id = me.staff_id and ended_at is null and visit_id is distinct from p_visit;
    insert into public.time_entries (business_id, visit_id, staff_id) values (me.business_id, p_visit, me.staff_id) on conflict do nothing;
  else
    update public.time_entries set ended_at = now() where staff_id = me.staff_id and ended_at is null and visit_id = p_visit;
  end if;
end $$;

create or replace function public.staff_time(p_visit uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'since', (select t.started_at from public.time_entries t where t.staff_id = me.staff_id and t.ended_at is null and t.visit_id = p_visit limit 1),
    'minutes', (select coalesce(round(sum(extract(epoch from (t.ended_at - t.started_at))) / 60), 0) from public.time_entries t where t.staff_id = me.staff_id and t.visit_id = p_visit and t.ended_at is not null),
    'elsewhere', (select coalesce(v.title, 'another job') from public.time_entries t left join public.job_visits v on v.id = t.visit_id where t.staff_id = me.staff_id and t.ended_at is null and t.visit_id is distinct from p_visit limit 1)
  )
  from public.current_staff() me
  where public.staff_on_visit(p_visit)
$$;

-- The clock this person has running, for the top of their job list
create or replace function public.staff_clocked()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('visit_id', t.visit_id, 'since', t.started_at, 'title', coalesce(v.title, 'a job'))
  from public.current_staff() me
  join public.time_entries t on t.staff_id = me.staff_id and t.ended_at is null
  left join public.job_visits v on v.id = t.visit_id
  limit 1
$$;

revoke all on function public.staff_clock(uuid, boolean) from public, anon;
revoke all on function public.staff_time(uuid) from public, anon;
revoke all on function public.staff_clocked() from public, anon;
grant execute on function public.staff_clock(uuid, boolean) to authenticated;
grant execute on function public.staff_time(uuid) to authenticated;
grant execute on function public.staff_clocked() to authenticated;

-- A finished, cancelled or deleted job stops every clock still running on it
create or replace function public.stop_visit_clocks()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.time_entries set ended_at = now() where visit_id = old.id and ended_at is null;
    return old;
  end if;
  if new.status in ('completed', 'cancelled') and old.status is distinct from new.status then
    update public.time_entries set ended_at = now() where visit_id = new.id and ended_at is null;
  end if;
  return new;
end $$;
revoke all on function public.stop_visit_clocks() from public, anon, authenticated;
create trigger job_visits_stop_clocks before update or delete on public.job_visits
  for each row execute function public.stop_visit_clocks();

-- 3. Deposits -----------------------------------------------------------------------------------------------
-- quotes.deposit_percent already exists. An accepted quote with one gets its own deposit invoice, so paying it,
-- card payments and reports work the same as for any other invoice.

alter table public.invoices add column if not exists is_deposit boolean not null default false;
create unique index if not exists invoices_one_deposit on public.invoices(quote_id) where is_deposit and status <> 'cancelled';

create or replace function public.make_deposit_invoice(p_quote uuid, p_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  q record;
  v_id uuid;
  v_total numeric(12,2);
  v_sub numeric(12,2);
  v_rate numeric;
  v_next bigint;
  v_day date;
begin
  select * into q from public.quotes where id = p_quote for update;
  if not found or q.status <> 'accepted' or q.deposit_percent is null then return null; end if;
  select id into v_id from public.invoices where quote_id = q.id and is_deposit and status <> 'cancelled';
  if v_id is not null then return v_id; end if;
  -- Already invoiced: asking for a deposit now would charge twice
  if exists (select 1 from public.invoices where quote_id = q.id and status <> 'cancelled') then return null; end if;
  v_total := round(q.total * q.deposit_percent / 100, 2);
  if v_total <= 0 then return null; end if;
  v_rate := coalesce(q.tax_rate, 10);
  v_sub := round(v_total * 100 / (100 + v_rate), 2);
  select (now() at time zone coalesce(nullif(timezone, ''), 'Australia/Sydney'))::date into v_day from public.businesses where id = q.business_id;
  -- One at a time for each business, so two acceptances cannot take the same number
  perform pg_advisory_xact_lock(hashtextextended(q.business_id::text, 0));
  select coalesce(max((substring(invoice_number from '(\d{1,9})$'))::bigint), 0) + 1 into v_next from public.invoices where business_id = q.business_id;
  insert into public.invoices (business_id, customer_id, job_id, quote_id, invoice_number, status, line_items, subtotal, tax_rate, tax_amount, total, amount_paid, due_date, is_deposit, sent_at)
  values (
    q.business_id, q.customer_id, q.job_id, q.id,
    'INV-' || lpad(v_next::text, greatest(4, length(v_next::text)), '0'), p_status,
    jsonb_build_array(jsonb_build_object('description', 'Deposit (' || trim_scale(q.deposit_percent) || '%) for quote ' || q.quote_number, 'qty', 1, 'unit_price', v_sub)),
    v_sub, v_rate, v_total - v_sub, v_total, 0, v_day + 7, true, case when p_status = 'sent' then now() end
  )
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.make_deposit_invoice(uuid, text) from public, anon, authenticated;

-- When the business marks a quote accepted itself, the deposit invoice starts as a draft to check and send
create or replace function public.create_deposit_invoice(p_quote uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.quotes q where q.id = p_quote and q.business_id = coalesce(
    (select u.business_id from public.users u where u.id = auth.uid()),
    public.team_business(array['quotes','invoices']))) then
    raise exception 'not_allowed';
  end if;
  v_id := public.make_deposit_invoice(p_quote, 'draft');
  return (select jsonb_build_object('id', i.id, 'invoice_number', i.invoice_number) from public.invoices i where i.id = v_id);
end $$;
revoke all on function public.create_deposit_invoice(uuid) from public, anon;
grant execute on function public.create_deposit_invoice(uuid) to authenticated;

create or replace function public.get_public_quote(p_token uuid)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  q record;
  b record;
  s record;
  c record;
begin
  select * into q from public.quotes where public_token = p_token;
  if not found or q.status = 'draft' then
    return null;
  end if;

  select name, phone, email, logo_url, abn, address into b from public.businesses where id = q.business_id;
  select bank_name, account_name, bsb, account_number, payment_terms into s from public.business_settings where business_id = q.business_id;
  select first_name, last_name into c from public.customers where id = q.customer_id;

  if q.viewed_at is null then
    update public.quotes set viewed_at = now() where id = q.id;
  end if;

  return jsonb_build_object(
    'business', jsonb_build_object('name', b.name, 'phone', b.phone, 'email', b.email, 'logo_url', b.logo_url, 'abn', b.abn, 'address', b.address),
    'payment', jsonb_build_object('bank_name', s.bank_name, 'account_name', s.account_name, 'bsb', s.bsb, 'account_number', s.account_number),
    'customer', jsonb_build_object('first_name', c.first_name, 'last_name', c.last_name),
    'deposit', (select jsonb_build_object('token', d.public_token, 'total', d.total, 'amount_paid', d.amount_paid, 'status', d.status)
                  from public.invoices d where d.quote_id = q.id and d.is_deposit and d.status not in ('cancelled', 'draft') limit 1),
    'quote', jsonb_build_object(
      'quote_number', q.quote_number,
      'status', q.status,
      'line_items', q.line_items,
      'subtotal', q.subtotal,
      'tax_rate', q.tax_rate,
      'tax_amount', q.tax_amount,
      'total', q.total,
      'notes', q.notes,
      'valid_until', q.valid_until,
      'created_at', q.created_at,
      'deposit_percent', q.deposit_percent,
      'responded_at', q.responded_at,
      'responded_name', q.responded_name,
      'response_message', q.response_message,
      'accepted_optional', q.accepted_optional
    )
  );
end;
$function$;

create or replace function public.respond_public_quote(p_token uuid, p_action text, p_name text, p_message text default null, p_optional integer[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  q record;
  v_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 120);
  v_msg text := left(nullif(btrim(coalesce(p_message, '')), ''), 1000);
  v_sub numeric(12,2) := 0;
  v_tax numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_sel integer[] := '{}';
  v_status text;
  v_biz record;
  v_cust record;
  v_dep uuid;
begin
  if p_action is null or p_action not in ('accept', 'decline', 'question') then
    return jsonb_build_object('ok', false, 'error', 'bad_action');
  end if;

  select * into q from public.quotes where public_token = p_token for update;
  if not found or q.status = 'draft' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_name is null or char_length(v_name) < 2 then
    return jsonb_build_object('ok', false, 'error', 'name_required');
  end if;
  if p_action = 'question' and v_msg is null then
    return jsonb_build_object('ok', false, 'error', 'message_required');
  end if;

  if p_action in ('accept', 'decline') and q.status <> 'sent' then
    return jsonb_build_object('ok', false, 'error', 'already_answered', 'status', q.status);
  end if;
  if p_action = 'accept' and q.valid_until is not null and q.valid_until < current_date then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;
  if p_action = 'question' and q.responded_at is not null and q.responded_at > now() - interval '2 minutes' then
    return jsonb_build_object('ok', false, 'error', 'slow_down');
  end if;

  v_status := q.status;

  if p_action = 'accept' then
    -- The total is worked out here from the saved line items, never taken from the browser.
    select coalesce(sum(coalesce((e.item ->> 'qty')::numeric, 0) * coalesce((e.item ->> 'unit_price')::numeric, 0)), 0)
      into v_sub
      from jsonb_array_elements(q.line_items) with ordinality as e(item, ord)
     where not coalesce((e.item ->> 'optional')::boolean, false)
        or (e.ord - 1)::int = any (coalesce(p_optional, '{}'));

    select coalesce(array_agg((e.ord - 1)::int order by e.ord), '{}')
      into v_sel
      from jsonb_array_elements(q.line_items) with ordinality as e(item, ord)
     where coalesce((e.item ->> 'optional')::boolean, false)
       and (e.ord - 1)::int = any (coalesce(p_optional, '{}'));

    v_tax := round(v_sub * coalesce(q.tax_rate, 10) / 100, 2);
    v_total := v_sub + v_tax;
    v_status := 'accepted';

    update public.quotes
       set status = 'accepted', responded_at = now(), responded_name = v_name, response_message = v_msg,
           subtotal = v_sub, tax_amount = v_tax, total = v_total, accepted_optional = to_jsonb(v_sel)
     where id = q.id;

    -- An acceptance must be recorded even if the deposit invoice cannot be made
    begin
      v_dep := public.make_deposit_invoice(q.id, 'sent');
    exception when others then
      v_dep := null;
    end;
  elsif p_action = 'decline' then
    v_status := 'declined';
    v_total := q.total;
    update public.quotes
       set status = 'declined', responded_at = now(), responded_name = v_name, response_message = v_msg
     where id = q.id;
  else
    v_total := q.total;
    update public.quotes
       set responded_at = now(), responded_name = v_name, response_message = v_msg
     where id = q.id;
  end if;

  select name, email into v_biz from public.businesses where id = q.business_id;
  select first_name, last_name into v_cust from public.customers where id = q.customer_id;

  return jsonb_build_object(
    'ok', true,
    'action', p_action,
    'status', v_status,
    'total', v_total,
    'deposit', (select jsonb_build_object('token', d.public_token, 'total', d.total) from public.invoices d where d.id = v_dep),
    'notify', jsonb_build_object(
      'business_name', v_biz.name,
      'business_email', v_biz.email,
      'quote_number', q.quote_number,
      'customer_name', btrim(coalesce(v_cust.first_name, '') || ' ' || coalesce(v_cust.last_name, '')),
      'signed_name', v_name,
      'message', v_msg
    )
  );
end;
$function$;
