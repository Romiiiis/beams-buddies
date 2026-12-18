-- New customer emails reach the notification bell the moment they arrive (row-level security still decides who hears).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'email_messages') then
    alter publication supabase_realtime add table public.email_messages;
  end if;
end $$;
