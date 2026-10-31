CREATE OR REPLACE FUNCTION public.feed_poll_options_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_post uuid := case when tg_op = 'INSERT' then new.post_id else old.post_id end;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  if public.feed_poll_has_votes(v_post) then
    raise exception 'feed_poll_locked' using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$function$
;
