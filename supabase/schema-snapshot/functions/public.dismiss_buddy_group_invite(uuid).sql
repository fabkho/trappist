CREATE OR REPLACE FUNCTION public.dismiss_buddy_group_invite(p_post uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  update public.feed_book_joins set chat_dismissed_at = now()
   where post_id = p_post and account_id = auth.uid();
end;
$function$
;
