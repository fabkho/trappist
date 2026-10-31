CREATE OR REPLACE FUNCTION public.admin_hide_message(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := public.require_admin();
  v_row public.messages;
  v_group text;
begin
  select m.* into v_row from public.messages m where m.id = p_id for update;
  if not found then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  select g.title into v_group from public.chat_groups g where g.conversation_id = v_row.conversation_id;
  if v_group is null or v_row.kind = 'system' then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is not null then
    return;
  end if;
  update public.messages set hidden_at = now(), hidden_by = v_uid where id = p_id returning * into v_row;
  -- A push still waiting for its delivery is withdrawn (the Edge Function sends nothing for an event with an error).
  update public.push_events set error = 'message_hidden' where message_id = p_id and sent_at is null and error is null;
  perform public.message_hidden_changed(v_row);
  perform public.admin_log_write('message_hidden', p_id, coalesce(public.account_label(v_row.sender_id), '?'),
    '{}'::jsonb);
end;
$function$
;
