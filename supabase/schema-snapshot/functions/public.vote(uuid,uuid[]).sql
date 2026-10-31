CREATE OR REPLACE FUNCTION public.vote(p_post uuid, p_option_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_poll public.feed_polls;
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.member_visible(v_uid) then
    raise exception 'feed_not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  -- One vote at a time per poll: a double tap finds the first and cannot be raced past.
  select * into v_poll from public.feed_polls f where f.post_id = p_post for update;
  if not found or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if public.feed_poll_closed(v_poll) then
    raise exception 'feed_poll_closed' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.feed_poll_votes v where v.post_id = p_post and v.voter_id = v_uid) then
    raise exception 'feed_poll_voted' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(coalesce(p_option_ids, '{}')) x where x is not null;
  if cardinality(v_ids) = 0
     or cardinality(v_ids) <> cardinality(array_remove(coalesce(p_option_ids, '{}'), null))
     or (select count(*) from public.feed_poll_options o where o.post_id = p_post and o.id = any (v_ids)) <> cardinality(v_ids) then
    raise exception 'feed_poll_choice' using errcode = 'check_violation';
  end if;
  if not v_poll.multi and cardinality(v_ids) <> 1 then
    raise exception 'feed_poll_single' using errcode = 'check_violation';
  end if;
  insert into public.feed_poll_votes (option_id, post_id, voter_id)
  select o, p_post, v_uid from unnest(v_ids) o;
  return public.feed_poll(p_post);
end;
$function$
;
