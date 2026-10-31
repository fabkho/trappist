CREATE OR REPLACE FUNCTION public.set_book_chat(p_post uuid, p_open boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_group public.chat_groups;
  v_author uuid;
  v_invited uuid[];
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_open is null then
    raise exception 'book_chat_open_required' using errcode = 'check_violation';
  end if;
  perform public.book_chat_lock(p_post);
  select p.author_id into v_author from public.feed_posts p
    join public.feed_book_posts b on b.post_id = p.id and b.status = 'buddy' where p.id = p_post;
  if v_author is null or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_author <> v_uid then
    raise exception 'book_chat_author_only' using errcode = 'check_violation';
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  if v_group.conversation_id is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  perform public.group_lock(v_group.conversation_id);
  if v_group.entry_closed = p_open then
    -- Closing: the ones invited now are told after the update that the invitation lapsed; opening: the ones it brings back.
    if not p_open then
      v_invited := public.group_invitees(p_post);
    end if;
    update public.chat_groups set entry_closed = not p_open where conversation_id = v_group.conversation_id;
    perform public.group_system_line(v_group.conversation_id,
                                     case when p_open then 'call_chat_opened' else 'call_chat_closed' end, v_uid, null);
    perform public.group_changed(v_group.conversation_id);
    perform public.group_invitation_changed(p_post, v_group.conversation_id,
                                            case when p_open then public.group_invitees(p_post) else v_invited end);
  end if;
  return p_open;
end;
$function$
;
