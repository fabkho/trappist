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
