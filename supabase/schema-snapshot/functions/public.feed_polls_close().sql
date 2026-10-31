CREATE OR REPLACE FUNCTION public.feed_polls_close()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row record;
  v_n integer := 0;
begin
  for v_row in
    select f.post_id, f.closed_at is null as by_time
      from public.feed_polls f
     where f.ended_pushed_at is null
       and (f.closed_at is not null or f.ends_at <= now())
     order by f.ends_at nulls last
       for update of f skip locked
  loop
    update public.feed_polls set closed_at = coalesce(closed_at, ends_at) where post_id = v_row.post_id;
    perform public.feed_poll_announce(v_row.post_id, v_row.by_time);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$function$
;
