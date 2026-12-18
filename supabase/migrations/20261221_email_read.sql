-- Read / unread for emails. read_at is null while an email from a customer has not been opened.
alter table public.email_messages add column if not exists read_at timestamptz;

-- Everything already here counts as read, so nobody opens the inbox to a wall of unread mail
update public.email_messages set read_at = coalesce(read_at, now()) where read_at is null;

-- New mail: emails you sent, and old mail pulled in the first time, start as read. Only fresh mail from a customer is unread.
create or replace function public.email_message_read_default() returns trigger language plpgsql as $$
begin
  if new.read_at is null and (new.direction = 'out' or new.sent_at < now() - interval '2 days') then
    new.read_at := now();
  end if;
  return new;
end $$;
drop trigger if exists email_message_read_default on public.email_messages;
create trigger email_message_read_default before insert on public.email_messages for each row execute function public.email_message_read_default();
