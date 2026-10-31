CREATE OR REPLACE FUNCTION public.join_buddy_group(p_post uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_group public.chat_groups;
  v_author uuid;
  v_row public.chat_group_members;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  perform public.book_chat_lock(p_post);

  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  if v_group.conversation_id is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;

  perform public.group_lock(v_group.conversation_id);
  -- In already (another device, a second tap): the same answer.
  if public.group_member_active(v_group.conversation_id, v_uid) then
    return v_group.conversation_id;
  end if;
  if v_uid <> v_author
     and not exists (select 1 from public.feed_book_joins j where j.post_id = p_post and j.account_id = v_uid) then
    raise exception 'book_join_first' using errcode = 'check_violation';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;
  select m.* into v_row from public.chat_group_members m
   where m.conversation_id = v_group.conversation_id and m.member_id = v_uid;
  if v_row.member_id is not null and v_row.left_reason = 'removed' then
    raise exception 'book_chat_removed' using errcode = 'check_violation';
  end if;
  if v_uid <> v_author and v_group.entry_closed then
    raise exception 'book_chat_closed' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.chat_group_members m
       where m.conversation_id = v_group.conversation_id and m.left_at is null) >= 30 then
    raise exception 'group_full' using errcode = 'check_violation';
  end if;

  -- Coming back is an update with a new joined_at; added_by stays null (she came in herself: no „hinzugefügt“ push).
  if v_row.member_id is null then
    insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
    values (v_group.conversation_id, v_uid, 'member', null, clock_timestamp(), clock_timestamp());
  else
    update public.chat_group_members m
       set left_at = null, left_reason = null, added_by = null, role = 'member', joined_at = clock_timestamp(),
           last_read_at = clock_timestamp()
     where m.conversation_id = v_group.conversation_id and m.member_id = v_uid;
  end if;
  update public.feed_book_joins set chat_dismissed_at = now() where post_id = p_post and account_id = v_uid;
  perform public.group_system_line(v_group.conversation_id, 'group_joined', null, v_uid);
  perform public.group_changed(v_group.conversation_id);
  return v_group.conversation_id;
end;
$function$
;
