CREATE OR REPLACE FUNCTION public.push_events_resend()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.push_post_events(array(
    select e.id from public.push_events e
     where e.sent_at is null and e.error is null
       and e.created_at < now() - interval '90 seconds'
       and e.created_at > now() - interval '1 hour'
     order by e.created_at
     limit 200));
end;
$function$
;
