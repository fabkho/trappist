CREATE OR REPLACE FUNCTION public.delete_post(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  delete from public.feed_posts where id = p_id and author_id = v_uid;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
end;
$function$
;
