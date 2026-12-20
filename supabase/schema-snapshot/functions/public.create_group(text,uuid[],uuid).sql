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
