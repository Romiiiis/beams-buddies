-- The app moved to jobuls.app: point the push notification hook at the new address.
update public.push_config set hook_url = 'https://jobuls.app/api/push/event' where id = 1;
