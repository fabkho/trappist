CREATE OR REPLACE FUNCTION public.admin_unhide_comment(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row public.feed_comments;
begin
  perform public.require_admin();
  select * into v_row from public.feed_comments c where c.id = p_id and c.deleted_at is null for update;
  if not found then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is null then
    return;
  end if;
  update public.feed_comments set hidden_at = null, hidden_by = null where id = p_id;
  perform public.admin_log_write('comment_unhidden', p_id, public.account_label(v_row.author_id),
    public.feed_comment_log_detail(v_row));
end;
$function$
;
