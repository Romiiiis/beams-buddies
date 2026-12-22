-- Point stored links and the placeholder address at jobuls.app.
update public.businesses
   set logo_url = replace(logo_url, 'https://jobyra.app/', 'https://jobuls.app/')
 where logo_url like 'https://jobyra.app/%';

do $$
declare
  f record;
begin
  for f in
    select pg_get_functiondef(p.oid) as def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'bootstrap_my_business'
  loop
    execute replace(f.def, '@pending.jobyra.app', '@pending.jobuls.app');
  end loop;
end $$;
