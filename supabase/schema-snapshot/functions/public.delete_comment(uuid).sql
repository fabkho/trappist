CREATE OR REPLACE FUNCTION public.delete_comment(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.feed_comments;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select c.* into v_row
    from public.feed_comments c
    join public.feed_posts p on p.id = c.post_id
   where c.id = p_id and c.deleted_at is null and (c.author_id = v_uid or p.author_id = v_uid)
     for update of c;
  if not found then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  perform public.feed_comment_remove(p_id);
end;
$function$
;
