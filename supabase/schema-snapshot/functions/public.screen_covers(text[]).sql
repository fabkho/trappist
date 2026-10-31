CREATE OR REPLACE FUNCTION public.screen_covers(p_titles text[])
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce(array_agg(sp.cover order by t.ord), '{}'::text[])
    from unnest(p_titles) with ordinality as t(title, ord)
    left join public.screen_posters sp on sp.title_key = public.screen_key(t.title)
   where auth.uid() is not null;
$function$
;
