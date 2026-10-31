CREATE OR REPLACE FUNCTION public.unban_member(p_member uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
$function$
;
