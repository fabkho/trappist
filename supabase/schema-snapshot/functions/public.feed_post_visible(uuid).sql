CREATE OR REPLACE FUNCTION public.feed_post_visible(p_post uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (
    select 1 from public.feed_posts p
     where p.id = p_post
       and (p.author_id = auth.uid()
            or (p.hidden_at is null
                and public.member_visible(p.author_id)
                and (p.visibility = 'all' or public.feed_is_friend(p.author_id)))));
$function$
;
