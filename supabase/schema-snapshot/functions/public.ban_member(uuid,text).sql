CREATE OR REPLACE FUNCTION public.ban_member(p_member uuid, p_reason text DEFAULT NULL::text)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
$function$
;
