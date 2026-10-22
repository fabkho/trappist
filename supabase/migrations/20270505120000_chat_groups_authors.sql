-- Groups, G3 follow-up (docs/plans/groups.md, D8): (1) the names of former members, (2) the stand-in admin when several
-- members of one group are deleted together.
set lock_timeout = '3s';

-- ------------------------------------------------------------- former members' names (D8)

-- D8: a member who left (or was removed) keeps her messages, under her name. `group_info` listed the active members only,
-- so the client had no name for a left member's old lines. It now answers `former_members` too: the members who are not in
-- the group any more (left_at set: `left_reason` left or removed), whom the caller may see (group_visible_members: no block
-- either way, not banned, complete, not a hidden admin) and who wrote, or are named in, a line of the caller's own window
-- (everything for a call's group, from her joining for a group made by hand). Nobody else: a member who deleted her account
-- has no row (the client keeps „Gelöschtes Mitglied“), a blocked, banned or hidden one is left out, and the people who left
-- before a since_join member came in and said nothing she can read are not told to her either.
-- As in 20270502120000_chat_groups.sql, plus 'former_members'.
create or replace function public.group_info(p_conversation uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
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
    'former_members', v_former);
end;
$$;

comment on function public.group_info(uuid) is
  'A group for its active members: conversation_id, title, photo_path, book, source_post_id (only when she may read '
  'the call''s post), history, entry_closed, created_at, her role, muted_until, can_manage (an admin), the members she '
  'may see (herself included; no block either way, not banned; id, name, avatar_path, updated_at, role, joined_at, '
  'by joining, then name) and member_count, which is that list''s length: what she sees. former_members: those who left '
  'or were removed, whom she may see and who wrote or are named in a line of her window (id, name, avatar_path, '
  'updated_at, left_reason), so an old line keeps its author''s name (D8). Raises not_signed_in, group_unavailable.';

revoke all on function public.group_info(uuid) from public, anon;
grant execute on function public.group_info(uuid) to authenticated;

-- ------------------------------------------- the stand-in admin when several members are deleted together

-- A statement that deletes several profiles at once (the sweep of abandoned sign-ups) runs this trigger per row while the
-- others' membership rows are still there (they cascade at the end): the stand-in then picked a member whose profile that
-- same statement had already deleted, and the system line's foreign key (messages.subject_id) refused it; and the last of
-- them saw „somebody else is still a member“ and left an empty group behind. Both now count only members whose profile
-- still exists.
-- As in 20270503120000_chat_groups_around.sql, plus the profile check on the candidates.
create or replace function public.group_stand_in(p_conversation uuid, p_exclude uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_next uuid;
  v_active boolean;
begin
  if exists (select 1 from public.chat_group_members m
              where m.conversation_id = p_conversation and m.role = 'admin' and m.left_at is null
                and m.member_id is distinct from p_exclude
                and public.group_member_active(m.conversation_id, m.member_id)) then
    return null;
  end if;

  select m.member_id, public.group_member_active(m.conversation_id, m.member_id) into v_next, v_active
    from public.chat_group_members m
   where m.conversation_id = p_conversation and m.left_at is null and m.member_id is distinct from p_exclude
     and exists (select 1 from public.profiles p where p.id = m.member_id)
   order by not (public.group_member_active(m.conversation_id, m.member_id) and not public.profile_hidden(m.member_id)),
            not public.group_member_active(m.conversation_id, m.member_id),
            m.joined_at, m.member_id
   limit 1;
  if v_next is null then
    return null;
  end if;
  -- Nobody active left to take it and an admin waiting already: nothing to do.
  if not v_active and exists (select 1 from public.chat_group_members m
                                 where m.conversation_id = p_conversation and m.role = 'admin' and m.left_at is null
                                   and m.member_id is distinct from p_exclude
                                   and exists (select 1 from public.profiles p where p.id = m.member_id)) then
    return null;
  end if;

  update public.chat_group_members m set role = 'admin'
   where m.conversation_id = p_conversation and m.member_id = v_next;
  perform public.group_system_line(p_conversation, 'group_admin', null, v_next);
  return v_next;
end;
$$;

revoke all on function public.group_stand_in(uuid, uuid) from public, anon, authenticated;

-- As in 20270503120000_chat_groups_around.sql, plus: a group is empty when nobody else whose profile still exists is in it.
create or replace function public.profiles_before_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $$
declare
  v_id uuid;
  v_group record;
begin
  -- Her groups first. Her membership goes with her (cascade) and her messages stay anonymised, but a group she was
  -- the last admin of gets one (the longest member), and a group left with nobody is deleted (its messages and files
  -- through the trash and the sweep). The others' lists are told.
  for v_group in select m.conversation_id from public.chat_group_members m
                  where m.member_id = old.id and m.left_at is null loop
    perform public.group_lock(v_group.conversation_id);
    if not exists (select 1 from public.chat_group_members m
                    where m.conversation_id = v_group.conversation_id and m.left_at is null and m.member_id <> old.id
                      and exists (select 1 from public.profiles p where p.id = m.member_id)) then
      delete from public.conversations where id = v_group.conversation_id;
    else
      perform public.group_stand_in(v_group.conversation_id, old.id);
      perform public.group_changed(v_group.conversation_id, '{}', old.id);
    end if;
  end loop;

  delete from public.conversations v
   where old.id in (v.member_a, v.member_b)
     and (public.conversation_departed(v) or public.blocked_between(v.member_a, v.member_b));

  update public.messages
     set sender_id = null,
         body = case when kind = 'phone_share' then '' else body end,
         media_path = null
   where sender_id = old.id;

  for v_id in select c.id from public.feed_comments c where c.author_id = old.id and c.parent_id is not null loop
    perform public.feed_comment_remove(v_id, true);
  end loop;
  for v_id in select c.id from public.feed_comments c where c.author_id = old.id and c.parent_id is null loop
    perform public.feed_comment_remove(v_id, true);
  end loop;
  return old;
end;
$$;
