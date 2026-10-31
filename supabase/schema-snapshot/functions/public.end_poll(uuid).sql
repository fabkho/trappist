CREATE OR REPLACE FUNCTION public.end_poll(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_poll public.feed_polls;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_posts p where p.id = p_post and p.author_id = v_uid and p.kind = 'poll') then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select * into v_poll from public.feed_polls f where f.post_id = p_post for update;
  if public.feed_poll_closed(v_poll) then
    raise exception 'feed_poll_closed' using errcode = 'check_violation';
  end if;
  update public.feed_polls set closed_at = now() where post_id = p_post;
  perform public.feed_poll_announce(p_post, false);
  return public.feed_poll(p_post);
end;
$function$
;
