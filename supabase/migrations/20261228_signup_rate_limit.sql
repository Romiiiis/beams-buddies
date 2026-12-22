-- Sign-up limits for the website's instant-signup function.
-- One row per sign-up try that was allowed through. Only keyed hashes are stored (never the IP address
-- or email itself), and rows older than two days are removed as new ones arrive.

create table if not exists public.signup_attempts (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  ip_hash text,
  email_hash text not null
);

create index if not exists signup_attempts_ip_idx on public.signup_attempts (ip_hash, created_at);
create index if not exists signup_attempts_email_idx on public.signup_attempts (email_hash, created_at);
create index if not exists signup_attempts_created_idx on public.signup_attempts (created_at);

-- Server only: the browser keys can neither read nor write it.
alter table public.signup_attempts enable row level security;
revoke all on table public.signup_attempts from public, anon, authenticated;
grant select, insert, delete on table public.signup_attempts to service_role;

-- Checks and records a sign-up try in one step. Returns 0 when it may go ahead, otherwise the number of
-- seconds to wait. Limits: per connection 5 an hour and 20 a day; per email 3 an hour and 10 a day.
create or replace function public.claim_signup_attempt(p_ip_hash text, p_email_hash text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_wait integer;
begin
  -- Queue tries from the same connection or email, so a burst cannot all pass the count at once
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(7401, hashtext(p_ip_hash));
  end if;
  perform pg_advisory_xact_lock(7402, hashtext(p_email_hash));
  v_now := clock_timestamp();

  delete from public.signup_attempts where created_at < v_now - interval '2 days';

  -- For each limit, find the try that used up the last place; the wait lasts until it ages out
  select coalesce(ceil(max(extract(epoch from (hit.created_at + lim.span - v_now)))), 0)::integer
    into v_wait
    from (values
      ('ip', interval '1 hour', 5),
      ('ip', interval '1 day', 20),
      ('email', interval '1 hour', 3),
      ('email', interval '1 day', 10)
    ) as lim(kind, span, max_tries)
    cross join lateral (
      select a.created_at, row_number() over (order by a.created_at desc) as nth
        from public.signup_attempts a
       where a.created_at > v_now - lim.span
         and case when lim.kind = 'ip' then a.ip_hash = p_ip_hash else a.email_hash = p_email_hash end
    ) as hit
   where hit.nth = lim.max_tries;

  if v_wait > 0 then
    return v_wait;
  end if;

  insert into public.signup_attempts (created_at, ip_hash, email_hash) values (v_now, p_ip_hash, p_email_hash);
  return 0;
end;
$$;

revoke all on function public.claim_signup_attempt(text, text) from public, anon, authenticated;
grant execute on function public.claim_signup_attempt(text, text) to service_role;
