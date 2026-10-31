CREATE OR REPLACE FUNCTION public.join_book_read(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_author uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;
  if v_author = v_uid then
    raise exception 'feed_book_own' using errcode = 'check_violation';
  end if;
  perform public.book_chat_lock(p_post);
  insert into public.feed_book_joins (post_id, account_id) values (p_post, v_uid) on conflict do nothing;
  -- A join after the group exists is an invitation for her (her other devices; the first device reads feed_book itself).
  perform public.group_invitation_changed(p_post, null, array[v_uid]);
  return public.feed_book(p_post);
end;
$function$
;
