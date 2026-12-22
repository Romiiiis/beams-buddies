-- Jobyra is now Jobuls. Renames the wording people can see that lives in the database.
-- Case matters: lowercase "jobyra" is web addresses, which stay until the new domain is working.

do $$
declare r record;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.prosrc like '%Jobyra%'
  loop
    -- create or replace keeps each function's existing permissions
    execute replace(pg_get_functiondef(r.oid), 'Jobyra', 'Jobuls');
  end loop;
end $$;

update public.business_addons set note = replace(note, 'Jobyra', 'Jobuls') where note like '%Jobyra%';
update public.businesses set name = 'Jobuls Demo' where name = 'Jobyra Demo';
