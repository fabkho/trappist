set lock_timeout = '3s';

-- Communities, part 1 (docs/plans/chat-list-and-communities.md, C1/C2/C3/C5, M-C): the schema and the core RPCs.
-- A community is a public group chat: chat_groups.visibility = 'public', history 'all', no call and no book, with a
-- description; up to 200 members instead of 30; notifications off by default (chat_group_members.notify).
--
--   group_cap(visibility)           30 private, 200 public: one cap table for add_group_members and join_community.
--   add_group_members               rebuilt on group_cap(visibility) (same signature, checks and rate limits); a
--                                   member added to a public group starts with notify = false.
--   create_community                creates the public group with 0..199 initial members (no 'add' rate charge),
--                                   rate kind 'community' (3 a day, Orga admins unlimited), idempotent on the client
--                                   id; a client id of one of her private groups is refused (group_client_id_conflict).
--   join_community                  self-join of a public community: idempotent when active, reactivates a 'left'
--                                   row with notify = false, refuses a removed row (group_removed), cap 200 under
--                                   group_lock, rate kind 'join' (30 a day), one group_joined line, group_changed.
--   set_group_notify                a member's own notification switch (no rate, no line, no broadcast).
--
-- System lines reuse the existing messages_system_key keys (group_created, group_joined): wording by visibility is
-- web copy. leave_group stays unchanged; the new column defaults keep it working.

-- ------------------------------------------------------------------------ schema

alter table public.chat_groups
  add column visibility text not null default 'private',
  add column description text,
  add constraint chat_groups_visibility check (visibility in ('private', 'public')),
  add constraint chat_groups_description_len check (description is null or char_length(description) between 1 and 200),
  -- A public row is hand-made only: no feed call, no book, history all, a description. Private/call groups are
  -- free as before.
  add constraint chat_groups_public_shape check (
    visibility <> 'public'
    or (source_post_id is null and book is null and history = 'all' and description is not null));

alter table public.chat_group_members
  add column notify boolean not null default true;

alter table public.chat_group_rate_log
  drop constraint chat_group_rate_log_kind,
  add constraint chat_group_rate_log_kind check (kind in ('group', 'add', 'community', 'join'));

-- ------------------------------------------------------------------------ helpers

-- The member cap of a group, by visibility: 30 private (unchanged), 200 public. Internal helper.
create or replace function public.group_cap(p_visibility text)
returns integer
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case when p_visibility = 'public' then 200 else 30 end;
$$;

revoke all on function public.group_cap(text) from public, anon, authenticated;

-- ------------------------------------------------------------------ add_group_members

-- Unchanged in contract (signature, admin check, open group_may_add gate, 'add' rate limit, lines, broadcast);
-- the cap is group_cap(visibility) and a member added to a public group starts (or comes back) with notify = false.
create or replace function public.add_group_members(p_conversation uuid, p_members uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_visibility text;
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

  select g.visibility into v_visibility from public.chat_groups g where g.conversation_id = p_conversation;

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
       where m.conversation_id = p_conversation and m.left_at is null) + cardinality(v_new)
       > public.group_cap(v_visibility) then
    raise exception 'group_full' using errcode = 'check_violation';
  end if;
  -- Under her own lock after the group's (always in that order), from the log: two groups at once cannot both pass.
  if public.group_rate_used(v_uid, 'add') + cardinality(v_new) > 60 then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  -- A member who left or was removed comes back as an update, with a new joined_at (so a since_join group does not
  -- show her what was said while she was away) and as a plain member. In a public group (a community) she starts
  -- with notifications off, as every entry path into a community does.
  v_now := clock_timestamp();
  insert into public.chat_group_members as t (conversation_id, member_id, role, added_by, joined_at, last_read_at, notify)
  select p_conversation, m, 'member', v_uid, v_now, v_now, (v_visibility is distinct from 'public') from unnest(v_new) m
  on conflict (conversation_id, member_id) do update
     set role = 'member', added_by = excluded.added_by, joined_at = excluded.joined_at,
         left_at = null, left_reason = null, last_read_at = excluded.last_read_at,
         notify = case when v_visibility = 'public' then false else t.notify end;

  foreach v_member in array v_new loop
    perform public.group_system_line(p_conversation, 'group_added', v_uid, v_member);
  end loop;
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'add', cardinality(v_new));
  perform public.group_changed(p_conversation);
  return cardinality(v_new);
end;
$$;

-- -------------------------------------------------------------------- create_community

-- A public group, made by hand: 0..199 initial members (creator + others <= group_cap('public') = 200), each
-- passing the open group_may_add gate; creator is admin; added members start with notify = false, creator true.
-- Idempotent on her own public (created_by, client_id); a client id she used on a private group is refused
-- (group_client_id_conflict) and the private group is never returned or named. 3 communities per rolling 24 h,
-- unlimited for the boolean Orga-admin predicate (is_admin()). No 'add' rate charge for the initial members.
create or replace function public.create_community(p_title text, p_description text, p_members uuid[], p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
  v_description text := btrim(coalesce(p_description, ''), E' \t\n\r');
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

  -- One creation at a time per member (the same key create_group uses): two tries of the same community meet
  -- one row, not a unique violation.
  perform pg_advisory_xact_lock(hashtextextended('chat_group_rate:' || v_uid::text, 0));

  -- Made already (a retry after a lost answer): the same public community, before every other rule.
  select g.conversation_id into v_id from public.chat_groups g
   where g.created_by = v_uid and g.client_id = p_client_id and g.visibility = 'public';
  if found then
    return v_id;
  end if;

  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  -- The (created_by, client_id) key spans every group: a private group's client id is a conflict, not a retry.
  if exists (select 1 from public.chat_groups g where g.created_by = v_uid and g.client_id = p_client_id) then
    raise exception 'group_client_id_conflict' using errcode = 'check_violation';
  end if;

  if char_length(v_title) not between 1 and 60 then
    raise exception 'group_title_invalid' using errcode = 'check_violation';
  end if;
  if char_length(v_description) not between 1 and 200 then
    raise exception 'group_description_invalid' using errcode = 'check_violation';
  end if;

  -- Self, nulls and doubles count for nothing (the same filter create_group uses): 0 others is a community too.
  select coalesce(array_agg(distinct m), '{}') into v_members
    from unnest(p_members) m
   where m is not null and m <> v_uid;
  if cardinality(v_members) > public.group_cap('public') - 1 then
    raise exception 'group_too_many' using errcode = 'check_violation';
  end if;

  -- 3 communities a day, from the log (which outlives a deleted community), under her lock; the Orga is unlimited.
  if public.group_rate_used(v_uid, 'community') >= 3 and not public.is_admin() then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  foreach v_member in array v_members loop
    if not public.group_may_add(v_member) then
      raise exception 'group_not_connected' using errcode = 'check_violation';
    end if;
  end loop;

  v_now := clock_timestamp();
  insert into public.conversations (kind) values ('group') returning id into v_id;
  begin
    insert into public.chat_groups (conversation_id, title, description, visibility, history, created_by,
                                    source_post_id, book, client_id)
    values (v_id, v_title, v_description, 'public', 'all', v_uid, null, null, p_client_id);
  exception when unique_violation then
    raise exception 'group_client_id_conflict' using errcode = 'check_violation';
  end;
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at, notify)
  values (v_id, v_uid, 'admin', null, v_now, v_now, true);
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at, notify)
  select v_id, m, 'member', v_uid, v_now, v_now, false from unnest(v_members) m;
  perform public.group_system_line(v_id, 'group_created', v_uid, null);
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'community', 1);
  perform public.group_changed(v_id);
  return v_id;
end;
$$;

revoke all on function public.create_community(text, text, uuid[], uuid) from public, anon;
grant execute on function public.create_community(text, text, uuid[], uuid) to authenticated;

-- --------------------------------------------------------------------- join_community

-- Any complete, non-banned, non-hidden member joins a public community. Active member: no-op. A 'left' row is
-- reactivated (same row, notify = false, new joined_at, last_read_at now); a 'removed' row is refused
-- (group_removed: an admin adds her back). Cap group_cap('public') = 200 under group_lock; rate kind 'join', 30 a
-- rolling 24 h for every member (Orga included; only community creation has the bypass). One group_joined line,
-- then group_changed. Private group or unknown conversation: group_unavailable.
create or replace function public.join_community(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_visibility text;
  v_row public.chat_group_members;
  v_now timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  perform public.group_lock(p_conversation);
  select g.visibility into v_visibility from public.chat_groups g where g.conversation_id = p_conversation;
  if v_visibility is distinct from 'public' then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  select m.* into v_row from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid;
  if v_row.member_id is not null then
    if v_row.left_at is null then
      return; -- active member already: no line, no rate, no broadcast
    end if;
    if v_row.left_reason = 'removed' then
      raise exception 'group_removed' using errcode = 'check_violation';
    end if;
  end if;

  if (select count(*) from public.chat_group_members m
       where m.conversation_id = p_conversation and m.left_at is null) >= public.group_cap('public') then
    raise exception 'group_too_many' using errcode = 'check_violation';
  end if;
  if public.group_rate_used(v_uid, 'join') >= 30 then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  v_now := clock_timestamp();
  if v_row.member_id is null then
    insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at, notify)
    values (p_conversation, v_uid, 'member', null, v_now, v_now, false);
  else
    -- Coming back is an update with a new joined_at, added_by null (she came in herself), a plain member, notify off.
    update public.chat_group_members m
       set left_at = null, left_reason = null, added_by = null, role = 'member', joined_at = v_now,
           last_read_at = v_now, notify = false
     where m.conversation_id = p_conversation and m.member_id = v_uid;
  end if;
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'join', 1);
  perform public.group_system_line(p_conversation, 'group_joined', null, v_uid);
  perform public.group_changed(p_conversation);
end;
$$;

revoke all on function public.join_community(uuid) from public, anon;
grant execute on function public.join_community(uuid) to authenticated;

-- --------------------------------------------------------------------- set_group_notify

-- A member turns notifications for one group/community on or off (her own row only). No rate, no system line, no
-- broadcast; null means on. Push reads the column later (D5). No row -> group_unavailable.
create or replace function public.set_group_notify(p_conversation uuid, p_notify boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set notify = coalesce(p_notify, true)
   where m.conversation_id = p_conversation and m.member_id = v_uid and m.left_at is null;
end;
$$;

revoke all on function public.set_group_notify(uuid, boolean) from public, anon;
grant execute on function public.set_group_notify(uuid, boolean) to authenticated;
