CREATE OR REPLACE FUNCTION public.admin_unhide_message(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row public.messages;
  v_group text;
begin
  perform public.require_admin();
  select m.* into v_row from public.messages m where m.id = p_id for update;
  if not found then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  select g.title into v_group from public.chat_groups g where g.conversation_id = v_row.conversation_id;
  if v_group is null then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is null then
    return;
  end if;
  update public.messages set hidden_at = null, hidden_by = null where id = p_id returning * into v_row;
  perform public.message_hidden_changed(v_row);
  perform public.admin_log_write('message_unhidden', p_id, coalesce(public.account_label(v_row.sender_id), '?'),
    '{}'::jsonb);
end;
$function$
;
