CREATE OR REPLACE FUNCTION public.leave_book_read(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_conv uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  perform public.book_chat_lock(p_post);
  delete from public.feed_book_joins where post_id = p_post and account_id = v_uid;
  select g.conversation_id into v_conv from public.chat_groups g
   where g.source_post_id = p_post
     and exists (select 1 from public.chat_group_members m
                  where m.conversation_id = g.conversation_id and m.member_id = v_uid and m.left_at is null);
  if v_conv is not null then
    perform public.leave_group(v_conv);
  end if;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    return null;
  end if;
  return public.feed_book(p_post);
end;
$function$
;
