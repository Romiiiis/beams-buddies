-- Emails removed from Jobyra. The copy in Gmail/Outlook is untouched, so this remembers what was removed
-- to stop the next sync from bringing it back. Written only by the server.
create table if not exists public.email_deleted (
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  provider_message_id text not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  deleted_at timestamptz not null default now(),
  primary key (account_id, provider_message_id)
);
alter table public.email_deleted enable row level security;
-- No policies on purpose: no browser access at all.
