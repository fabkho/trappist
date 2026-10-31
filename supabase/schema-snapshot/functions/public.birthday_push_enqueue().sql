CREATE OR REPLACE FUNCTION public.birthday_push_enqueue()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  v_n integer;
begin
  if not exists (select 1 from public.birthday_members(v_today)) then
    return 0;
  end if;
  insert into public.push_events (recipient, kind)
  select a.id, 'birthday'
    from public.accounts a
   where a.role = 'admin' and a.banned_at is null
     and public.push_wanted(a.id, null, 'birthday')
     and exists (select 1 from public.birthday_members(v_today, a.id))
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
exception when others then
  raise warning 'push: birthdays not queued: %', sqlerrm;
  return 0;
end;
$function$
;
