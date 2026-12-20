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
