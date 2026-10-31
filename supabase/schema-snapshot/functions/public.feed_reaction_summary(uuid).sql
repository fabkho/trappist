CREATE OR REPLACE FUNCTION public.feed_reaction_summary(p_post uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with rx as (select x.account_id, x.emoji from public.feed_reactions_readable(p_post) x),
       n as (select rx.emoji, count(*)::int as c from rx group by rx.emoji)
  select jsonb_build_object(
           'my', (select rx.emoji from rx where rx.account_id = auth.uid()),
           'counts', coalesce((select jsonb_object_agg(n.emoji, n.c) from n), '{}'::jsonb));
$function$
;
