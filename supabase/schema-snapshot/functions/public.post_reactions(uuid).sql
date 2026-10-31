CREATE OR REPLACE FUNCTION public.post_reactions(p_post uuid)
 RETURNS TABLE(account_id uuid, name text, avatar_path text, updated_at timestamp with time zone, emoji text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select r.account_id, pr.name, pr.avatar_path, pr.updated_at, r.emoji, r.created_at
    from public.feed_reactions_readable(p_post) r
    left join public.profiles pr on pr.id = r.account_id
   order by r.created_at desc, r.account_id;
$function$
;
