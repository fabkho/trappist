CREATE OR REPLACE FUNCTION public.group_invitees(p_post uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce(array_agg(j.account_id order by j.created_at, j.account_id), '{}')
    from public.feed_book_joins j
   where j.post_id = p_post
     and j.chat_dismissed_at is null
     and public.buddy_group_invited(p_post, j.account_id);
$function$
;
