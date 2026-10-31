CREATE OR REPLACE FUNCTION public.push_events_dispatch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  begin
    perform public.push_post_events((select array_agg(e.id) from new_events e));
  exception when others then
    raise warning 'push: events not handed over: %', sqlerrm;
  end;
  return null;
end;
$function$
;
