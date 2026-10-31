CREATE OR REPLACE FUNCTION public.push_delivered(p_event uuid, p_error text DEFAULT NULL::text, p_gone uuid[] DEFAULT '{}'::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  update public.push_events
     set sent_at = case when p_error is null then now() end,
         error = left(p_error, 500)
   where id = p_event;
  delete from public.push_subscriptions where id = any(coalesce(p_gone, '{}'));
end;
$function$
;
