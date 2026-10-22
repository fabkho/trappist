-- Group chats, around the core (docs/plans/groups.md, package G2; the core is 20270502120000_chat_groups.sql).
--
--   inbox(), inbox_summary()    group rows beside the 1:1 rows (kind, title, picture, the book's cover, two faces, the
--                               member count, the last line she may read with its sender's first name, unread after her
--                               cursor, muted); a muted group's unread stays in its row and out of the tab dot. A seam
--                               for a call's open invitations (G6) is marked in both.
--   realtime                    message.new and message.reaction to the active members' own topics (not to a member who
--                               left or was removed, not across a block, not about a member she may not see), message.read
--                               to the reader's own topic, group.changed {conversation_id} to every active member when the
--                               group's members, name or roles change, and to the member just removed or who left, so her
--                               list drops the row. Push stays skipped until G5.
--   leave_group, ban, deletion  a group always has an admin: when the last active admin leaves, is banned or deletes her
--                               account, the longest member becomes admin. Nobody else eligible (everyone else banned or
--                               not finished): the longest member whatever her state, so the role waits for her unban or
--                               her profile; nobody left at all: the group is deleted.
--   export_my_data              her groups: her membership, her messages and her reactions there.
--
-- The Realtime burst is measured in the pull request.

-- A DDL that cannot get its lock fails fast instead of queueing every member's request behind it (repo AGENTS.md).
set lock_timeout = '3s';
set statement_timeout = '60s';

-- ------------------------------------------------------------ the one read, with filters for a count

-- As in 20270502120000_chat_groups.sql, with two more ways to narrow what she may read so that a count can stop at its
-- cap inside the one rule instead of reading the whole window: p_not_by (not the messages of this member: her own) and
-- p_no_system (no system lines), with p_limit as the cap. The inbox's unread count is this, from her cursor, capped.
drop function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean);

create or replace function public.group_messages_readable(
  p_conversation uuid, p_message uuid default null,
  p_before timestamptz default null, p_after timestamptz default null,
  p_limit integer default null, p_one boolean default false,
  p_not_by uuid default null, p_no_system boolean default false)
returns setof public.messages
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with me as materialized (
    select m.joined_at, g.history
      from public.chat_group_members m
      join public.chat_groups g on g.conversation_id = m.conversation_id
     where m.conversation_id = p_conversation
       and m.member_id = auth.uid()
       and public.group_member_active(m.conversation_id, m.member_id)
  ),
  seen as materialized (
    select v as id from public.group_visible_members(p_conversation) v
  )
  select msg.*
    from public.messages msg
    join me on true
   where msg.conversation_id = p_conversation
     and (not p_one or msg.id = p_message)
     and (p_not_by is null or msg.sender_id is distinct from p_not_by)
     and (not p_no_system or msg.kind <> 'system')
     and (p_before is null or msg.created_at < p_before)
     and (p_after is null or msg.created_at > p_after)
     and (me.history = 'all' or msg.created_at >= me.joined_at)
     and (msg.sender_id is null or msg.sender_id in (select id from seen))
     and (msg.kind <> 'system'
          or ((msg.actor_id is null or msg.actor_id in (select id from seen))
              and (msg.subject_id is null or msg.subject_id in (select id from seen))))
   order by msg.created_at desc, msg.id desc
   limit p_limit;
$$;
comment on function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean, uuid, boolean) is
  'The messages of group p_conversation the caller may read, newest first: an active member only; from her joined_at '
  'on when the group''s history is since_join; without those of a member she may not see (block either way, banned, '
  'hidden) and without system lines about one. p_message (with p_one) narrows to one message, p_before / p_after bound '
  'created_at, p_limit cuts the page (null = all), p_not_by leaves out one sender, p_no_system the system lines; p_one '
  'makes p_message wanted (a null one finds nothing, never everything). Internal: every group read goes through it.';

revoke all on function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean, uuid, boolean)
  from public, anon, authenticated;

-- ------------------------------------------------------------------- helpers

-- The members a group event reaches: active members (a row that was not left, complete, not banned), and for every person
-- the event is about (the sender, the actor and the subject of a system line, a reactor and the author she reacted to) a
-- recipient who may see her: no block either way, she is complete, not banned and not hidden (a member who hid herself
-- after she was in is read by nobody but herself, as group_visible_members has it). p_since: for an event on an older
-- message (a reaction) only members who may read that message, which in a since_join group means joined by then.
-- Internal.
create or replace function public.group_recipients(p_conversation uuid, p_people uuid[], p_since timestamptz default null)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with who as materialized (
    select p from unnest(p_people) p
     where p is not null
       and public.profile_is_complete(p) and not public.is_banned(p) and not public.profile_hidden(p)
  ),
  grp as (
    select g.history from public.chat_groups g where g.conversation_id = p_conversation
  )
  select m.member_id
    from public.chat_group_members m
    cross join grp
   where m.conversation_id = p_conversation
     and m.left_at is null
     and (p_since is null or grp.history = 'all' or m.joined_at <= p_since)
     and public.group_member_active(m.conversation_id, m.member_id)
     and not exists (select 1 from unnest(p_people) p
                      where p is not null and p <> m.member_id
                        and (p not in (select w.p from who w) or public.blocked_between(m.member_id, p)));
$$;

revoke all on function public.group_recipients(uuid, uuid[], timestamptz) from public, anon, authenticated;

-- group.changed {conversation_id} to every active member's own topic, and to p_also (a member just removed or who left:
-- her list drops the row), except p_skip (an account that is being deleted). Internal.
create or replace function public.group_changed(p_conversation uuid, p_also uuid[] default '{}', p_skip uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_member uuid;
begin
  for v_member in
    select t.id from (
      select m.member_id as id from public.chat_group_members m
       where m.conversation_id = p_conversation and m.left_at is null
         and public.group_member_active(m.conversation_id, m.member_id)
      union
      select a from unnest(p_also) a where a is not null
    ) t
     where t.id is distinct from p_skip
  loop
    perform realtime.send(jsonb_build_object('conversation_id', p_conversation),
                          'group.changed', public.member_topic(v_member), true);
  end loop;
end;
$$;

revoke all on function public.group_changed(uuid, uuid[], uuid) from public, anon, authenticated;

-- A group always has an admin who can act. If no active admin is left (not counting p_exclude, who is leaving, being
-- banned or deleted), the longest member (the earliest joined_at) becomes admin. Eligible first: an active member whom the
-- others can see (not a hidden admin: nobody else sees her, so the group would be run by somebody it cannot see). With
-- nobody eligible the longest of the rest: a hidden member who is active acts at once (hiding does not take a member out
-- of her groups, G1) and comes before one who cannot, one who is banned or unfinished holds the role until her unban or her finished profile (a dormant
-- admin counts as one already, so nothing is promoted twice). Says so with the line group_admin (no actor). Returns who
-- was made admin, or null. Internal; the caller holds the group's lock, and asks it for every group she is in: the
-- check for an active admin is made here, under the lock.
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
                                   and m.member_id is distinct from p_exclude) then
    return null;
  end if;

  update public.chat_group_members m set role = 'admin'
   where m.conversation_id = p_conversation and m.member_id = v_next;
  perform public.group_system_line(p_conversation, 'group_admin', null, v_next);
  return v_next;
end;
$$;

revoke all on function public.group_stand_in(uuid, uuid) from public, anon, authenticated;


-- ------------------------------------------------------- group.changed from the group's functions

-- As in 20270502120000_chat_groups.sql, plus group.changed to the members when something about the group changed.
create or replace function public.create_group(p_title text, p_members uuid[], p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
  v_members uuid[];
  v_member uuid;
  v_id uuid;
  v_now timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'group_client_id_required' using errcode = 'check_violation';
  end if;

  -- One creation at a time per member: two tries of the same group meet one row, not a unique violation.
  perform pg_advisory_xact_lock(hashtextextended('chat_group_rate:' || v_uid::text, 0));

  -- Made already (a retry after a lost answer): the same group, whatever has happened since. Before every other rule.
  select g.conversation_id into v_id from public.chat_groups g
   where g.created_by = v_uid and g.client_id = p_client_id;
  if found then
    return v_id;
  end if;

  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 60 then
    raise exception 'group_title_invalid' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct m), '{}') into v_members
    from unnest(p_members) m
   where m is not null and m <> v_uid;
  if cardinality(v_members) < 2 then
    raise exception 'group_members_too_few' using errcode = 'check_violation';
  end if;
  if cardinality(v_members) > 29 then
    raise exception 'group_too_many' using errcode = 'check_violation';
  end if;

  -- 10 groups and 60 added members a day (the members she makes a group with count as added), from the log, which
  -- outlives a deleted group, under her lock.
  if public.group_rate_used(v_uid, 'group') >= 10
     or public.group_rate_used(v_uid, 'add') + cardinality(v_members) > 60 then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  foreach v_member in array v_members loop
    if not public.group_may_add(v_member) then
      raise exception 'group_not_connected' using errcode = 'check_violation';
    end if;
  end loop;

  v_now := clock_timestamp();
  insert into public.conversations (kind) values ('group') returning id into v_id;
  insert into public.chat_groups (conversation_id, title, history, created_by, client_id)
  values (v_id, v_title, 'since_join', v_uid, p_client_id);
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
  values (v_id, v_uid, 'admin', null, v_now, v_now);
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
  select v_id, m, 'member', v_uid, v_now, v_now from unnest(v_members) m;
  perform public.group_system_line(v_id, 'group_created', v_uid, null);
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'group', 1), (v_uid, 'add', cardinality(v_members));
  perform public.group_changed(v_id);
  return v_id;
end;
$$;

create or replace function public.add_group_members(p_conversation uuid, p_members uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_members uuid[];
  v_member uuid;
  v_new uuid[] := '{}';
  v_now timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct m), '{}') into v_members
    from unnest(p_members) m
   where m is not null and m <> v_uid;
  if cardinality(v_members) < 1 then
    raise exception 'group_members_too_few' using errcode = 'check_violation';
  end if;

  foreach v_member in array v_members loop
    if not public.group_may_add(v_member) then
      raise exception 'group_not_connected' using errcode = 'check_violation';
    end if;
    -- One who is in already is no refusal: a second tap, a second device.
    if not exists (select 1 from public.chat_group_members m
                    where m.conversation_id = p_conversation and m.member_id = v_member and m.left_at is null) then
      v_new := v_new || v_member;
    end if;
  end loop;
  if cardinality(v_new) = 0 then
    return 0;
  end if;

  if (select count(*) from public.chat_group_members m
       where m.conversation_id = p_conversation and m.left_at is null) + cardinality(v_new) > 30 then
    raise exception 'group_full' using errcode = 'check_violation';
  end if;
  -- Under her own lock after the group's (always in that order), from the log: two groups at once cannot both pass.
  if public.group_rate_used(v_uid, 'add') + cardinality(v_new) > 60 then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  -- A member who left or was removed comes back as an update, with a new joined_at (so a since_join group does not
  -- show her what was said while she was away) and as a plain member.
  v_now := clock_timestamp();
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
  select p_conversation, m, 'member', v_uid, v_now, v_now from unnest(v_new) m
  on conflict (conversation_id, member_id) do update
     set role = 'member', added_by = excluded.added_by, joined_at = excluded.joined_at,
         left_at = null, left_reason = null, last_read_at = excluded.last_read_at;

  foreach v_member in array v_new loop
    perform public.group_system_line(p_conversation, 'group_added', v_uid, v_member);
  end loop;
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'add', cardinality(v_new));
  perform public.group_changed(p_conversation);
  return cardinality(v_new);
end;
$$;

create or replace function public.remove_group_member(p_conversation uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if p_member is not distinct from v_uid then
    raise exception 'group_remove_self' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set left_at = clock_timestamp(), left_reason = 'removed'
   where m.conversation_id = p_conversation and m.member_id = p_member and m.left_at is null;
  if not found then
    raise exception 'group_member_unavailable' using errcode = 'check_violation';
  end if;
  perform public.group_system_line(p_conversation, 'group_removed', v_uid, p_member);
  -- Her list drops the row: she is told too, though she is no member any more.
  perform public.group_changed(p_conversation, array[p_member]);
end;
$$;

create or replace function public.rename_group(p_conversation uuid, p_title text)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 60 then
    raise exception 'group_title_invalid' using errcode = 'check_violation';
  end if;

  -- The same name again says nothing.
  update public.chat_groups g set title = v_title
   where g.conversation_id = p_conversation and g.title is distinct from v_title;
  if found then
    perform public.group_system_line(p_conversation, 'group_renamed', v_uid, null);
    perform public.group_changed(p_conversation);
  end if;
  return v_title;
end;
$$;

create or replace function public.set_group_admin(p_conversation uuid, p_member uuid, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_target text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_admin is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;

  select m.role into v_target from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = p_member and m.left_at is null;
  if not found then
    raise exception 'group_member_unavailable' using errcode = 'check_violation';
  end if;

  if p_admin then
    -- Any member may be made admin; one who is admin already says nothing.
    if v_target <> 'admin' then
      update public.chat_group_members m set role = 'admin'
       where m.conversation_id = p_conversation and m.member_id = p_member;
      perform public.group_system_line(p_conversation, 'group_admin', v_uid, p_member);
      perform public.group_changed(p_conversation);
    end if;
  elsif v_target = 'admin' then
    -- Any admin may be taken back, also another admin and herself, as long as one admin stays.
    if not exists (select 1 from public.chat_group_members m
                    where m.conversation_id = p_conversation and m.role = 'admin' and m.member_id <> p_member
                      and public.group_member_active(m.conversation_id, m.member_id)) then
      raise exception 'group_last_admin' using errcode = 'check_violation';
    end if;
    update public.chat_group_members m set role = 'member'
     where m.conversation_id = p_conversation and m.member_id = p_member;
    perform public.group_system_line(p_conversation, 'group_admin_removed', v_uid, p_member);
    perform public.group_changed(p_conversation);
  end if;
end;
$$;

-- --------------------------------------------------------------------- leave_group

-- As in 20270502120000_chat_groups.sql, with the stand-in of group_stand_in: when the last active admin leaves, the
-- longest member becomes admin, also when nobody else is eligible (everyone else banned or not finished: the role waits
-- for her unban), so a group that still has members always has an admin row. Plus group.changed to the members and to her.
create or replace function public.leave_group(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  -- Her own row: she may leave also while banned or incomplete (group_member_active would refuse), but not twice.
  select m.role into v_role from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid and m.left_at is null;
  if not found then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set left_at = clock_timestamp(), left_reason = 'left'
   where m.conversation_id = p_conversation and m.member_id = v_uid;

  -- Nobody left: the group goes (its messages and files through the trash and the sweep).
  if not exists (select 1 from public.chat_group_members m
                  where m.conversation_id = p_conversation and m.left_at is null) then
    delete from public.conversations where id = p_conversation;
    return;
  end if;

  perform public.group_system_line(p_conversation, 'group_left', v_uid, null);
  if v_role = 'admin' then
    perform public.group_stand_in(p_conversation, null);
  end if;
  perform public.group_changed(p_conversation, array[v_uid]);
end;
$$;


-- ------------------------------------------------------------------- the live fan-out

-- As in 20270502120000_chat_groups.sql; a group's message goes to the active members' own topics (group_recipients: not
-- to one who left, not across a block, not about a member she may not see, a system line only to those who may see
-- who it names). The payload is the row, as for 1:1. Push stays skipped (messages_push, G5).
create or replace function public.messages_broadcast_new()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.conversations;
  v_member uuid;
begin
  select * into v from public.conversations where id = new.conversation_id;
  if v.id is null then
    return null;
  end if;
  if v.kind = 'group' then
    for v_member in
      select r from public.group_recipients(new.conversation_id, array[new.sender_id, new.actor_id, new.subject_id]) r
    loop
      perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v_member), true);
    end loop;
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  if v.member_a is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$$;

-- As in 20270502120000_chat_groups.sql; a group's reaction goes to the active members who may read the message (not
-- before their joining in a since_join group) and may see both the one who reacted and the message's author.
create or replace function public.message_reactions_broadcast()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  r public.message_reactions := coalesce(new, old);
  v public.conversations;
  v_message public.messages;
  v_payload jsonb;
  v_member uuid;
begin
  select m.* into v_message from public.messages m where m.id = r.message_id;
  select c.* into v from public.conversations c where c.id = v_message.conversation_id;
  if v.id is null then
    return null;
  end if;
  v_payload := jsonb_build_object(
    'message_id', r.message_id,
    'conversation_id', v.id,
    'account_id', r.account_id,
    'emoji', case when tg_op = 'DELETE' then null else r.emoji end,
    'created_at', case when tg_op = 'DELETE' then now() else r.created_at end);
  if v.kind = 'group' then
    for v_member in
      select t from public.group_recipients(v.id, array[r.account_id, v_message.sender_id], v_message.created_at) t
    loop
      perform realtime.send(v_payload, 'message.reaction', public.member_topic(v_member), true);
    end loop;
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  if v.member_a is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$$;


-- --------------------------------------------------------------------- message.read to herself

-- As in 20270502120000_chat_groups.sql, plus message.read to her own topic when she read something new.
create or replace function public.mark_read(p_conversation uuid, p_up_to timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_count integer;
  v_old timestamptz;
  v_to timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    select m.last_read_at into v_old from public.chat_group_members m
     where m.conversation_id = p_conversation and m.member_id = v_uid
       for update;
    v_to := least(coalesce(p_up_to, v_now), v_now);
    if v_old is not null and v_to <= v_old then
      return 0;
    end if;
    update public.chat_group_members m
       set last_read_at = greatest(m.last_read_at, v_to)
     where m.conversation_id = p_conversation and m.member_id = v_uid;
    select count(*)::integer into v_count
      from public.group_messages_readable(p_conversation, null, null, v_old) r
     where r.created_at <= v_to
       and r.kind <> 'system'
       and r.sender_id is distinct from v_uid;
    -- Her other devices clear their unread count: message.read to her own topic, nobody else's (no receipts, D9), when she
    -- read something new (a cursor that only moved forward over nothing is no news).
    if v_count > 0 then
      perform realtime.send(
        jsonb_build_object('conversation_id', p_conversation, 'reader_id', v_uid, 'up_to', v_to, 'read_at', v_now),
        'message.read', public.member_topic(v_uid), true);
    end if;
    return v_count;
  end if;

  -- Reading, not writing: also in a departed conversation.
  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The other member's messages only (anonymised ones included): never her
  -- own, never a system line.
  update public.messages
     set read_at = v_now
   where conversation_id = p_conversation
     and kind <> 'system'
     and sender_id is distinct from v_uid
     and read_at is null
     and created_at <= coalesce(p_up_to, v_now);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ------------------------------------------------------------- inbox(), inbox_summary()

-- As in 20270112120000_chat_media.sql for the 1:1 rows (now with kind 'direct'), plus a row per group she is an active
-- member of, ordered with them by the last line:
--   kind 'group', conversation_id, title, photo_path, book_cover (a call's group: the book's cover path), faces (two
--   members other than her, the longest in the group, for the pair; those she may see), member_count (the members she sees,
--   herself included), last_message_at (of the last line she may read, else when the group was made), last_kind,
--   last_media_kind, last_body (a text, or the key of a system line), last_at, last_mine, last_sender_id / _name (first
--   name), last_actor_id / _name and last_subject_id / _name (a system line's people, first names), unread (the messages
--   after her cursor that she may read, not hers, no system lines: counted up to 100, so 100 means 100 or more; the 1:1
--   rows count all, the client shows what it gets), muted (her mute has not run out).
-- unread_total counts the 1:1 rows and the groups that are not muted: a muted group shows its count in its row and lights
-- nothing. `invitations` is the seam for a call's open invitations (G6): an empty list until then.
create or replace function public.inbox()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_conversations jsonb;
  v_incoming jsonb;
  v_outgoing jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  select coalesce(jsonb_agg(x.j order by x.at desc, x.id), '[]'::jsonb)
    into v_conversations
    from (
      select to_jsonb(r) || jsonb_build_object('kind', 'direct') as j, r.last_message_at as at, r.conversation_id as id
        from (
          select v.id as conversation_id,
                 p.id as member_id, p.name, p.avatar_path, p.updated_at,
                 coalesce(a.is_host, false) as is_host,
                 public.conversation_departed(v) as departed,
                 v.last_message_at,
                 l.kind as last_kind,
                 l.media_kind as last_media_kind,
                 case when l.kind = 'text' then left(l.body, 200)
                      when l.kind = 'system' then l.body end as last_body,
                 l.created_at as last_at,
                 coalesce(l.sender_id = v_uid, false) as last_mine,
                 (select count(*)::int from public.messages u
                   where u.conversation_id = v.id and u.kind <> 'system'
                     and u.sender_id is distinct from v_uid and u.read_at is null) as unread
            from public.conversations v
            left join public.profiles p on p.id = public.conversation_partner(v.id)
            left join public.accounts a on a.id = p.id
            left join lateral (
              select m.kind, m.body, m.created_at, m.sender_id, m.media_kind from public.messages m
               where m.conversation_id = v.id
               order by m.created_at desc, m.id desc limit 1) l on true
           -- Hers to write into (connected or the host's, visible both ways), or
           -- departed and hers to read.
           where v_uid in (v.member_a, v.member_b)
             and public.conversation_party(v.id)
        ) r
      union all
      select jsonb_build_object(
               'kind', 'group',
               'conversation_id', g.conversation_id,
               'title', g.title,
               'photo_path', g.photo_path,
               'book_cover', g.book ->> 'cover',
               'faces', f.faces,
               'member_count', f.n,
               'last_message_at', coalesce(l.created_at, g.created_at),
               'last_kind', l.kind,
               'last_media_kind', l.media_kind,
               'last_body', case when l.kind = 'text' then left(l.body, 200)
                                 when l.kind = 'system' then l.body end,
               'last_at', l.created_at,
               'last_mine', coalesce(l.sender_id = v_uid, false),
               'last_sender_id', l.sender_id,
               'last_sender_name', split_part(sp.name, ' ', 1),
               'last_actor_id', l.actor_id,
               'last_actor_name', split_part(ap.name, ' ', 1),
               'last_subject_id', l.subject_id,
               'last_subject_name', split_part(bp.name, ' ', 1),
               'unread', u.n,
               'muted', coalesce(me.muted_until > now(), false)) as j,
             coalesce(l.created_at, g.created_at) as at,
             g.conversation_id as id
        from public.chat_group_members me
        join public.chat_groups g on g.conversation_id = me.conversation_id
        left join lateral (
          select r.* from public.group_messages_readable(g.conversation_id, null, null, null, 1) r) l on true
        left join public.profiles sp on sp.id = l.sender_id
        left join public.profiles ap on ap.id = l.actor_id
        left join public.profiles bp on bp.id = l.subject_id
        join public.conversations cv on cv.id = g.conversation_id
        cross join lateral (
          -- A cursor at or after the conversation's newest message (hidden ones included): nothing to count, and the
          -- read of the window is spared. Otherwise counted up to the cap, inside the one rule.
          select case when me.last_read_at >= cv.last_message_at then 0
                      else (select count(*)::int
                              from public.group_messages_readable(g.conversation_id, p_after => me.last_read_at,
                                     p_limit => 100, p_not_by => v_uid, p_no_system => true)) end as n) u
        cross join lateral (
          select count(*)::int as n,
                 coalesce(to_jsonb((array_agg(jsonb_build_object(
                          'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at)
                        order by x.joined_at, p.name, p.id) filter (where p.id <> v_uid))[1:2]), '[]'::jsonb) as faces
            from public.chat_group_members x
            join public.profiles p on p.id = x.member_id
           where x.conversation_id = g.conversation_id and x.left_at is null
             and public.visible_between(v_uid, x.member_id)
             and (x.member_id = v_uid or not public.profile_hidden(x.member_id))) f
       where me.member_id = v_uid and me.left_at is null
         and public.group_member_active(me.conversation_id, me.member_id)
    ) x;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_incoming
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             a.is_host, c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.requester_id
        join public.accounts a on a.id = p.id
       where c.addressee_id = v_uid
         and public.connection_view(c, v_uid) = 'incoming'
         and public.visible_between(v_uid, p.id)
    ) r;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_outgoing
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             a.is_host, c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.addressee_id
        join public.accounts a on a.id = p.id
       where c.requester_id = v_uid
         and public.connection_view(c, v_uid) = 'requested'
         and public.visible_between(v_uid, p.id)
    ) r;

  return jsonb_build_object(
    'conversations', v_conversations,
    'incoming', v_incoming,
    'outgoing', v_outgoing,
    -- A call's open invitations (G6): rows beside the requests, here.
    'invitations', '[]'::jsonb,
    'unread_total', (select coalesce(sum((e ->> 'unread')::int), 0)
                       from jsonb_array_elements(v_conversations) e
                      where not coalesce((e ->> 'muted')::boolean, false))
  );
end;
$$;

-- As in 20270112120000_chat_media.sql, plus the groups that are not muted. A call's open invitations (G6) join the
-- dot here.
create or replace function public.inbox_summary()
returns table (unread_total integer, unread_conversations integer, incoming_requests integer)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with visible as (
    select v.id
      from public.conversations v
     where auth.uid() in (v.member_a, v.member_b)
       and public.conversation_party(v.id)
  ), unread as (
    select m.conversation_id, count(*)::int as n
      from public.messages m
     where m.conversation_id in (select id from visible)
       and m.kind <> 'system' and m.sender_id is distinct from auth.uid() and m.read_at is null
     group by m.conversation_id
  ), group_unread as (
    select x.conversation_id, x.n
      from (
        select me.conversation_id,
               case when me.last_read_at >= (select cv.last_message_at from public.conversations cv where cv.id = me.conversation_id)
                    then 0
                    else (select count(*)::int
                            from public.group_messages_readable(me.conversation_id, p_after => me.last_read_at, p_limit => 100,
                                                                p_not_by => auth.uid(), p_no_system => true)) end as n
          from public.chat_group_members me
         where me.member_id = auth.uid() and me.left_at is null
           and not coalesce(me.muted_until > now(), false)
           and public.group_member_active(me.conversation_id, me.member_id)) x
     where x.n > 0
  ), counted as (
    select * from unread union all select * from group_unread
  )
  select coalesce((select sum(n)::int from counted), 0),
         (select count(*)::int from counted),
         (select count(*)::int from public.connections c
           where c.addressee_id = auth.uid()
             and public.connection_view(c, auth.uid()) = 'incoming'
             and public.visible_between(auth.uid(), c.requester_id));
$$;


-- ------------------------------------------------------------------ ban and unban

-- As in 20261215140000_orga.sql (the latest before), plus the groups she was in.
create or replace function public.ban_member(p_member uuid, p_reason text DEFAULT NULL::text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $$
declare
  v_uid uuid := public.require_admin();
  v_group record;
  v_account public.accounts;
  v_email text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_member is null or p_member = v_uid then
    raise exception 'admin_ban_self' using errcode = 'check_violation';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'admin_ban_reason_too_long' using errcode = 'check_violation';
  end if;

  -- Two admins banning at once must not leave the circle without one.
  perform pg_advisory_xact_lock(hashtextextended('last_admin', 0));

  select * into v_account from public.accounts where id = p_member for update;
  if not found then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  if v_account.is_host then
    raise exception 'admin_ban_host' using errcode = 'check_violation';
  end if;
  if v_account.banned_at is not null then
    return v_account.banned_at;
  end if;
  if v_account.role = 'admin' and not exists (
       select 1 from public.accounts where role = 'admin' and banned_at is null and id <> p_member) then
    raise exception 'admin_ban_last_admin' using errcode = 'check_violation';
  end if;

  select email into v_email from auth.users where id = p_member;

  update public.accounts
     set banned_at = now(), banned_by = v_uid, ban_reason = v_reason
   where id = p_member;

  if v_email is not null then
    insert into public.banned_emails (email, banned_by, member_id)
    values (v_email, v_uid, p_member)
    on conflict (email) do update set banned_at = now(), banned_by = excluded.banned_by,
                                      member_id = excluded.member_id;
  end if;

  -- GoTrue: no refresh, no new session, from now on. A far-future time rather
  -- than 'infinity', which GoTrue cannot read. Her open sessions go too.
  update auth.users set banned_until = now() + interval '100 years' where id = p_member;
  delete from auth.sessions where user_id = p_member;

  -- A group she was the only admin of gets a stand-in (the longest member), and the others' lists drop her. She stays
  -- a member (unban brings her back), so her row and her role stay.
  for v_group in select m.conversation_id from public.chat_group_members m
                  where m.member_id = p_member and m.left_at is null loop
    perform public.group_lock(v_group.conversation_id);
    -- Every group she is in, whatever her role was a moment ago: it looks for an active admin under the lock.
    perform public.group_stand_in(v_group.conversation_id, null);
    perform public.group_changed(v_group.conversation_id);
  end loop;

  perform public.admin_log_write('member_banned', p_member,
    coalesce(public.account_label(p_member), v_email), jsonb_build_object('reason', v_reason));
  return now();
end;
$$;


create or replace function public.unban_member(p_member uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $$
declare
  v_account public.accounts;
  v_group uuid;
  v_email text;
begin
  perform public.require_admin();
  select * into v_account from public.accounts where id = p_member for update;
  if not found then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  if v_account.banned_at is null then
    return;
  end if;

  select email into v_email from auth.users where id = p_member;

  update public.accounts set banned_at = null, banned_by = null, ban_reason = null where id = p_member;
  delete from public.banned_emails where member_id = p_member or email = v_email::citext;
  update auth.users set banned_until = null where id = p_member;

  -- She is back in her groups: the members' lists show her again.
  for v_group in select m.conversation_id from public.chat_group_members m
                  where m.member_id = p_member and m.left_at is null loop
    perform public.group_changed(v_group);
  end loop;

  perform public.admin_log_write('member_unbanned', p_member,
    coalesce(public.account_label(p_member), v_email), '{}'::jsonb);
end;
$$;


-- ------------------------------------------------------------------ deleting her

-- As in 20270326120000_feed_comments_push.sql, plus her groups.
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
                    where m.conversation_id = v_group.conversation_id and m.left_at is null and m.member_id <> old.id) then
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


-- ------------------------------------------------------------------ the export

-- As in 20270430120000_profile_dream_city_recommendation.sql, plus her groups; the reactions of the conversations are
-- the 1:1 ones, a group's are in its entry.
create or replace function public.export_my_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'format', 'trappist-export-1',
    'exported_at', now(),

    'account', (
      select jsonb_build_object(
               'id', a.id,
               'email', u.email,
               'role', a.role,
               'is_host', a.is_host,
               'hidden', a.hidden,
               'in_suggestions', a.in_suggestions,
               'created_at', a.created_at,
               'terms_accepted_at', a.terms_accepted_at,
               'invite', case when i.id is null then null
                              else jsonb_build_object('code', i.code, 'label', i.label) end)
        from public.accounts a
        join auth.users u on u.id = a.id
        left join public.invite_codes i on i.id = a.invite_code_id
       where a.id = v_uid),

    'profile', (
      select jsonb_build_object(
               'name', p.name, 'job', p.job, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'city2', p.city2, 'lat2', p.lat2, 'lng2', p.lng2,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce((select to_jsonb(array_agg(s.poster order by s.position))
                                               from public.screens s where s.profile_id = v_uid), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
               'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
               'sub_range', p.sub_range, 'sub_count', p.sub_count, 'dream_city', p.dream_city,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'recommended_book', (
      select jsonb_build_object(
               'title', r.title, 'author', r.author, 'cover', r.cover, 'isbn', r.isbn, 'blurb', r.blurb, 'note', r.note,
               'created_at', r.created_at, 'updated_at', r.updated_at)
        from public.recommended_books r
       where r.profile_id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'screens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', s.position, 'title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id, 'year', s.year,
               'poster', s.poster, 'created_at', s.created_at, 'updated_at', s.updated_at)
             order by s.position)
        from public.screens s
       where s.profile_id = v_uid), '[]'::jsonb),

    'autobuy_authors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', x.position, 'name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work,
               'created_at', x.created_at, 'updated_at', x.updated_at)
             order by x.position)
        from public.autobuy_authors x
       where x.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', public.weekend_name(w.title, w.volume),
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, public.weekend_name(w.title, w.volume))
        from public.profile_weekends pw
        join public.weekends w on w.id = pw.weekend_id
       where pw.profile_id = v_uid), '[]'::jsonb),

    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
               'member_id', o.id, 'member_name', o.name, 'state', s.state,
               'requested_by_me', c.requester_id = v_uid,
               'created_at', c.created_at, 'responded_at', c.responded_at)
             order by c.created_at desc, c.id)
        from public.connections c
        join public.profiles o on o.id = public.connection_other(c, v_uid)
        cross join lateral (
          select case when c.status = 'declined' and c.addressee_id = v_uid then 'declined'
                      else public.connection_view(c, v_uid) end as state) s
       where v_uid in (c.requester_id, c.addressee_id)
         and s.state <> 'none'), '[]'::jsonb),

    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', v.id,
               'member_id', o.id,
               'member_name', o.name,
               'created_at', v.created_at,
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'from_me', m.sender_id is not distinct from v_uid,
                          'kind', m.kind,
                          'body', case when m.kind = 'phone_share' and m.sender_id is distinct from v_uid
                                       then null else m.body end,
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height,
                                     'duration_ms', m.media_duration_ms, 'peaks', m.media_peaks) end,
                          'created_at', m.created_at,
                          'read_at', m.read_at,
                          -- The message this one answers (#r10): its id, or null.
                          'reply_to', m.reply_to)
                        order by m.created_at, m.id)
                   from public.messages m
                  where m.conversation_id = v.id), '[]'::jsonb))
             order by v.last_message_at desc, v.id)
        from public.conversations v
        left join public.profiles o
          on o.id = case when v.member_a = v_uid then v.member_b else v.member_a end
       where v_uid in (v.member_a, v.member_b)), '[]'::jsonb),

    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', m.conversation_id,
               'message_created_at', m.created_at,
               'message_from_me', m.sender_id is not distinct from v_uid,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.message_id)
        from public.message_reactions r
        join public.messages m on m.id = r.message_id
        join public.conversations c on c.id = m.conversation_id and c.kind <> 'group'
       where r.account_id = v_uid), '[]'::jsonb),

    -- Her groups, those she left too: when she came in and went, her role, and in each only what she herself wrote and
    -- reacted to (what the others said is theirs). A message of hers stays in the group after she left.
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', g.conversation_id,
               'title', g.title,
               'history', g.history,
               'created_by_me', g.created_by is not distinct from v_uid,
               'created_at', g.created_at,
               'role', gm.role,
               'joined_at', gm.joined_at,
               'left_at', gm.left_at,
               'left_reason', gm.left_reason,
               'muted_until', gm.muted_until,
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'kind', m.kind,
                          'body', m.body,
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height,
                                     'duration_ms', m.media_duration_ms, 'peaks', m.media_peaks) end,
                          'created_at', m.created_at,
                          'reply_to', m.reply_to)
                        order by m.created_at, m.id)
                   from public.messages m
                  where m.conversation_id = g.conversation_id and m.sender_id = v_uid), '[]'::jsonb),
               'reactions', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'message_created_at', m.created_at,
                          'message_from_me', m.sender_id is not distinct from v_uid,
                          'emoji', r.emoji,
                          'created_at', r.created_at)
                        order by r.created_at, r.message_id)
                   from public.message_reactions r
                   join public.messages m on m.id = r.message_id
                  where m.conversation_id = g.conversation_id and r.account_id = v_uid), '[]'::jsonb))
             order by gm.joined_at, g.conversation_id)
        from public.chat_group_members gm
        join public.chat_groups g on g.conversation_id = gm.conversation_id
       where gm.member_id = v_uid), '[]'::jsonb),

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
                                          'reado', h.reado, 'tiktok', h.tiktok, 'fable', h.fable, 'bookie', h.bookie,
                                          'updated_at', h.updated_at)
                  from public.profile_handles h where h.profile_id = v_uid),

    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.id, 'member_name', o.name, 'created_at', b.created_at)
             order by b.created_at desc, o.id)
        from public.blocks b
        join public.profiles o on o.id = b.blocked_id
       where b.blocker_id = v_uid), '[]'::jsonb),

    'notification_prefs', (
      select jsonb_build_object('requests', n.requests, 'messages', n.messages, 'accepts', n.accepts,
                                'feed_comments', n.feed_comments, 'feed_replies', n.feed_replies,
                                'feed_reactions', n.feed_reactions, 'feed_poll_ended', n.feed_poll_ended,
                                'feed_pinned', n.feed_pinned, 'feed_friend_posts', n.feed_friend_posts, 'orga_mail', n.orga_mail,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n),

    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'user_agent', s.user_agent,
                                          'last_used_at', s.last_used_at)
             order by s.created_at, s.id)
        from public.push_subscriptions s
       where s.profile_id = v_uid), '[]'::jsonb),

    'feed_posts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'kind', p.kind,
               'visibility', p.visibility,
               'body', p.body,
               'images', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'position', i.position, 'kind', i.media_kind, 'path', i.path,
                          'width', i.width, 'height', i.height)
                        order by i.position)
                   from public.feed_post_images i
                  where i.post_id = p.id), '[]'::jsonb),
               'created_at', p.created_at,
               'edited_at', p.edited_at,
               'pinned', p.pinned_at is not null,
               'hidden_by_orga', p.hidden_at is not null,
               'book', case when p.kind = 'book' then (
                 select jsonb_build_object(
                          'status', b.status, 'title', b.book_title, 'author', b.book_author, 'cover', b.book_cover,
                          'isbn', b.book_isbn, 'blurb', b.book_blurb,
                          'progress_page', b.progress_page, 'page_count', b.page_count,
                          'rating', b.rating, 'verdict', b.verdict, 'starts_on', b.starts_on,
                          'quote', b.quote, 'quote_page', b.quote_page,
                          'joiners', (select count(*)::int from public.feed_book_joins j where j.post_id = b.post_id))
                   from public.feed_book_posts b
                  where b.post_id = p.id) end,
               'poll', case when p.kind = 'poll' then (
                 select jsonb_build_object(
                          'question', f.question, 'multi', f.multi, 'ends_at', f.ends_at, 'closed_at', f.closed_at,
                          'options', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'label', o.label, 'book_title', o.book_title, 'book_author', o.book_author,
                                     'book_cover', o.book_cover,
                                     'votes', (select count(*)::int from public.feed_poll_votes v where v.option_id = o.id))
                                   order by o.position)
                              from public.feed_poll_options o
                             where o.post_id = f.post_id), '[]'::jsonb))
                   from public.feed_polls f
                  where f.post_id = p.id) end)
             order by p.created_at, p.id)
        from public.feed_posts p
       where p.author_id = v_uid), '[]'::jsonb),

    'feed_reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.post_id)
        from public.feed_reactions r
        join public.feed_posts p on p.id = r.post_id
        left join public.profiles pa on pa.id = p.author_id
       where r.account_id = v_uid), '[]'::jsonb),

    'feed_comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'is_reply', c.parent_id is not null,
               'body', c.body,
               'gif_url', case when c.deleted_at is null then c.media_url end,
               'created_at', c.created_at,
               'edited_at', c.edited_at,
               'deleted', c.deleted_at is not null,
               'hidden_by_orga', c.hidden_at is not null)
             order by c.created_at, c.id)
        from public.feed_comments c
        join public.feed_posts p on p.id = c.post_id
        left join public.profiles pa on pa.id = p.author_id
       where c.author_id = v_uid), '[]'::jsonb),

    'feed_poll_votes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'question', f.question,
               'option', coalesce(o.label, o.book_title),
               'option_author', o.book_author,
               'created_at', v.created_at)
             order by v.created_at, v.option_id)
        from public.feed_poll_votes v
        join public.feed_poll_options o on o.id = v.option_id
        join public.feed_polls f on f.post_id = v.post_id
        join public.feed_posts p on p.id = v.post_id
        left join public.profiles pa on pa.id = p.author_id
       where v.voter_id = v_uid), '[]'::jsonb),

    'feed_book_joins', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'book_title', b.book_title,
               'book_author', b.book_author,
               'created_at', j.created_at)
             order by j.created_at, j.post_id)
        from public.feed_book_joins j
        join public.feed_book_posts b on b.post_id = j.post_id
        join public.feed_posts p on p.id = j.post_id
        left join public.profiles pa on pa.id = p.author_id
       where j.account_id = v_uid), '[]'::jsonb)
  );
end;
$$;

do $comment$
begin
  execute format('comment on function public.export_my_data() is %L',
    obj_description('public.export_my_data()'::regprocedure, 'pg_proc')
    || ' Since the groups (G2): groups, a group she is or was in: its name, how much history a later joiner reads, whether she made it, her role, when she joined and left and why, her mute, and what she wrote there (the messages with their kind, text, media and reply, and her reactions), never what the others wrote; the reactions of the 1:1 conversations stay in reactions.');
end;
$comment$;
