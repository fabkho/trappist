CREATE OR REPLACE FUNCTION public.pin_post(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := public.require_admin();
  v_row public.feed_posts;
  v_member uuid;
begin
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.visibility <> 'all' or v_row.hidden_at is not null then
    raise exception 'feed_pin_needs_all' using errcode = 'check_violation';
  end if;
  if v_row.pinned_at is not null then
    return;
  end if;
  update public.feed_posts set pinned_at = null, pinned_by = null where pinned_at is not null;
  update public.feed_posts set pinned_at = now(), pinned_by = v_uid where id = p_id;
  perform public.admin_log_write('post_pinned', p_id, public.account_label(v_row.author_id), public.feed_log_detail(v_row));

  begin
    for v_member in select pr.id from public.profiles pr where pr.id <> v_uid loop
      perform public.push_enqueue(v_member, 'feed_pinned', v_uid, null, null, p_id, null);
    end loop;
  exception when others then
    raise warning 'push: pin of % not queued: %', p_id, sqlerrm;
  end;
end;
$function$
;
