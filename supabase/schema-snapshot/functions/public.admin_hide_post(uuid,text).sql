CREATE OR REPLACE FUNCTION public.admin_hide_post(p_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := public.require_admin();
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\n\r'), '');
  v_row public.feed_posts;
begin
  if char_length(v_reason) > 500 then
    raise exception 'feed_reason_too_long' using errcode = 'check_violation';
  end if;
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is not null then
    return;
  end if;
  update public.feed_posts
     set hidden_at = now(), hidden_by = v_uid, hidden_reason = v_reason, pinned_at = null, pinned_by = null
   where id = p_id;
  perform public.admin_log_write('post_hidden', p_id, public.account_label(v_row.author_id),
    public.feed_log_detail(v_row, jsonb_build_object('reason', v_reason)));
end;
$function$
;
