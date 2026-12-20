CREATE OR REPLACE FUNCTION public.group_info(p_conversation uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_me public.chat_group_members;
  v_group public.chat_groups;
  v_members jsonb;
  v_former jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  select * into v_me from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid;
  select * into v_group from public.chat_groups g where g.conversation_id = p_conversation;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
           'role', m.role, 'joined_at', m.joined_at)
         order by m.joined_at, p.name, p.id), '[]'::jsonb)
    into v_members
    from public.chat_group_members m
    join public.profiles p on p.id = m.member_id
   where m.conversation_id = p_conversation
     and m.left_at is null
     and public.visible_between(v_uid, m.member_id)
     and (m.member_id = v_uid or not public.profile_hidden(m.member_id));

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
           'left_reason', m.left_reason)
         order by m.left_at, p.name, p.id), '[]'::jsonb)
    into v_former
    from public.chat_group_members m
    join public.profiles p on p.id = m.member_id
   where m.conversation_id = p_conversation
     and m.left_at is not null
     and m.member_id in (select public.group_visible_members(p_conversation))
     and exists (select 1 from public.messages x
                  where x.conversation_id = p_conversation
                    and (v_group.history = 'all' or x.created_at >= v_me.joined_at)
                    and m.member_id in (x.sender_id, x.actor_id, x.subject_id));

  return jsonb_build_object(
    'conversation_id', v_group.conversation_id,
    'title', v_group.title,
    'photo_path', v_group.photo_path,
    'book', v_group.book,
    -- The call it came from, only to a member who may read the post (it may be hidden by the Orga, or gone).
    'source_post_id', case when v_group.source_post_id is not null and public.feed_post_visible(v_group.source_post_id)
                           then v_group.source_post_id end,
    'history', v_group.history,
    'entry_closed', v_group.entry_closed,
    'created_at', v_group.created_at,
    'role', v_me.role,
    'muted_until', v_me.muted_until,
    'can_manage', v_me.role = 'admin',
    'member_count', jsonb_array_length(v_members),
    'members', v_members,
    'former_members', v_former,
    'visibility', v_group.visibility,
    'description', v_group.description,
    'notify', v_me.notify);
end;
$function$
;
