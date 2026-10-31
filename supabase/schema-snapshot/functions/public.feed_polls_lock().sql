CREATE OR REPLACE FUNCTION public.feed_polls_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if public.feed_poll_has_votes(old.post_id)
     and (new.question is distinct from old.question
          or new.multi is distinct from old.multi
          or (new.ends_at is distinct from old.ends_at
              and (new.ends_at is null or (old.ends_at is not null and new.ends_at > old.ends_at)))) then
    raise exception 'feed_poll_locked' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$
;
