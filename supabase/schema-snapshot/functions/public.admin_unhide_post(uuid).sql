CREATE OR REPLACE FUNCTION public.admin_unhide_post(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row public.feed_posts;
begin
  perform public.require_admin();
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is null then
    return;
  end if;
  update public.feed_posts set hidden_at = null, hidden_by = null, hidden_reason = null where id = p_id;
  perform public.admin_log_write('post_unhidden', p_id, public.account_label(v_row.author_id), public.feed_log_detail(v_row));
end;
$function$
;
