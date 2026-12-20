set lock_timeout = '3s';

-- Owner report (1.34.0 create-sheet polish): an Orga admin whose profile is hidden could not add members or start
-- a group/community - the picker and the create calls refused her with group_member_hidden before they looked at the
-- member, which the app worded as „Dieses Mitglied kannst du gerade nicht hinzufügen.“. The Orga admin may add and
-- create with the members she may see (the same visible, complete, unbanned, non-hidden targets as every member);
-- she stays hidden herself: addable_members() and group_may_add() still leave her out for everybody else, and the
-- map, discovery and connection rules are unchanged. Non-admin visibility is untouched.

CREATE OR REPLACE FUNCTION public.addable_members()
 RETURNS TABLE(id uuid, name text, avatar_path text, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) and not public.is_admin() then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  return query
  select p.id, p.name, p.avatar_path, p.updated_at
    from public.profiles p
   where p.id <> v_uid
     and public.profile_is_complete(p.id)
     and not public.is_banned(p.id)
     and not public.profile_hidden(p.id)
     and public.visible_between(v_uid, p.id)
     and public.visible_between(p.id, v_uid)
   order by p.name, p.id;
end;
$function$
;
;

CREATE OR REPLACE FUNCTION public.create_group(p_title text, p_members uuid[], p_client_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
  if public.profile_hidden(v_uid) and not public.is_admin() then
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
$function$
;
;

CREATE OR REPLACE FUNCTION public.add_group_members(p_conversation uuid, p_members uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
  if public.profile_hidden(v_uid) and not public.is_admin() then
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
$function$
;
;

CREATE OR REPLACE FUNCTION public.create_community(p_title text, p_description text, p_members uuid[], p_client_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
  if public.profile_hidden(v_uid) and not public.is_admin() then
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
$function$
;
;
