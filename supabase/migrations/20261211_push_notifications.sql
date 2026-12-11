-- Phone notifications - 2026-12-11
--
-- Each phone or computer that turns notifications on is saved in push_subscriptions. When something worth hearing about
-- happens (card payment, "I've paid", online booking, new enquiry, quote reply) the database tells the app, which sends
-- it to that business's devices. Neither table can be read from the browser: only the server's service key reaches them.

create extension if not exists pg_net with schema extensions;

create table if not exists public.push_config (
  id integer primary key default 1 check (id = 1),
  -- The pair that signs notifications; the server makes it the first time it is needed
  public_key text,
  private_key text,
  -- Proves a call to the app really came from this database
  hook_secret text not null,
  hook_url text not null
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_business_idx on public.push_subscriptions (business_id);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_config enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.push_config, public.push_subscriptions from anon, authenticated;

insert into public.push_config (id, hook_secret, hook_url)
values (1, encode(extensions.gen_random_bytes(32), 'hex'), 'https://jobyra.app/api/push/event')
on conflict (id) do nothing;

create or replace function public.notify_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg record;
begin
  -- An enquiry typed in by someone signed in is not news to them
  if tg_argv[0] = 'lead' and auth.uid() is not null then
    return null;
  end if;
  if not exists (select 1 from public.push_subscriptions s where s.business_id = new.business_id) then
    return null;
  end if;
  select hook_url, hook_secret into cfg from public.push_config where id = 1;
  if cfg.hook_url is null then
    return null;
  end if;
  perform net.http_post(
    url := cfg.hook_url,
    body := jsonb_build_object('type', tg_argv[0], 'id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.hook_secret),
    timeout_milliseconds := 8000
  );
  return null;
exception when others then
  -- A notification must never stop the payment or booking itself from saving
  return null;
end;
$$;
revoke all on function public.notify_push() from public, anon, authenticated;

drop trigger if exists push_card_payment on public.invoice_payments;
create trigger push_card_payment after insert on public.invoice_payments
  for each row when (new.method = 'card') execute function public.notify_push('card');

drop trigger if exists push_payment_reported on public.invoices;
create trigger push_payment_reported after update of payment_reported_at on public.invoices
  for each row when (new.payment_reported_at is not null and old.payment_reported_at is null and new.status <> 'paid')
  execute function public.notify_push('paid');

drop trigger if exists push_quote_reply on public.quotes;
create trigger push_quote_reply after update of responded_at on public.quotes
  for each row when (new.responded_at is not null and new.responded_at is distinct from old.responded_at)
  execute function public.notify_push('quote');

drop trigger if exists push_online_booking on public.job_visits;
create trigger push_online_booking after insert on public.job_visits
  for each row when (new.notes = 'Booked online by the customer') execute function public.notify_push('booking');

drop trigger if exists push_new_enquiry on public.leads;
create trigger push_new_enquiry after insert on public.leads
  for each row when (new.status = 'pending') execute function public.notify_push('lead');
