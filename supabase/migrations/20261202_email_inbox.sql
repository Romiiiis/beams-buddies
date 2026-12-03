-- Email inbox: connect a business's Gmail or Outlook mailbox - 2026-12-02
--
-- email_accounts: which mailbox a business connected (no secrets, readable by the business's team).
-- email_account_secrets: the encrypted sign-in tokens. Row security is on with NO policies, so only the server
--   (service role) can read or write it. The browser can never see a token.
-- email_messages: only messages to or from a saved customer are kept (never the whole mailbox), as plain text.

create table if not exists public.email_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  email text not null check (char_length(email) <= 320),
  status text not null default 'active' check (status in ('active', 'needs_reconnect')),
  connected_by uuid,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, provider, email)
);

create table if not exists public.email_account_secrets (
  account_id uuid primary key references public.email_accounts(id) on delete cascade,
  access_token text,
  refresh_token text,
  expires_at timestamptz
);

create table if not exists public.email_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  account_id uuid not null references public.email_accounts(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  provider_message_id text not null,
  thread_id text,
  direction text not null check (direction in ('in', 'out')),
  from_email text not null default '' check (char_length(from_email) <= 320),
  from_name text not null default '' check (char_length(from_name) <= 200),
  to_emails text not null default '' check (char_length(to_emails) <= 2000),
  subject text not null default '' check (char_length(subject) <= 998),
  snippet text not null default '' check (char_length(snippet) <= 400),
  body_text text not null default '' check (char_length(body_text) <= 60000),
  sent_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (account_id, provider_message_id)
);

create index if not exists email_messages_customer_idx on public.email_messages (business_id, customer_id, sent_at desc);
create index if not exists email_accounts_business_idx on public.email_accounts (business_id);

alter table public.email_accounts enable row level security;
alter table public.email_account_secrets enable row level security;
alter table public.email_messages enable row level security;

drop policy if exists "business members read email accounts" on public.email_accounts;
create policy "business members read email accounts" on public.email_accounts for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));

drop policy if exists "business members read email messages" on public.email_messages;
create policy "business members read email messages" on public.email_messages for select to authenticated
  using (business_id = (select u.business_id from public.users u where u.id = (select auth.uid())));

-- No insert, update or delete policies on purpose: accounts and messages are written only by the server.
