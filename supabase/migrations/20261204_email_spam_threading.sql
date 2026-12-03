-- Email: spam flag and message id - 2026-12-04
-- is_spam: the mailbox itself filed this message under Spam or Junk. It is still shown, with a Spam tag.
-- rfc_message_id: the message's own "Message-ID" header, so a reply can say who it answers and stay in one conversation.
alter table public.email_messages add column if not exists is_spam boolean not null default false;
alter table public.email_messages add column if not exists rfc_message_id text check (rfc_message_id is null or char_length(rfc_message_id) <= 998);
