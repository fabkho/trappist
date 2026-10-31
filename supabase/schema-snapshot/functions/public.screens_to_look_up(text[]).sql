CREATE OR REPLACE FUNCTION public.screens_to_look_up(p_titles text[])
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce(array_agg(t.title order by t.ord), '{}'::text[])
    from unnest(p_titles) with ordinality as t(title, ord)
   where char_length(btrim(t.title)) between 1 and 120
     and not exists (select 1 from public.screen_posters sp
                      where sp.title_key = public.screen_key(t.title)
                        and (sp.cover is not null or sp.checked_at > now() - interval '7 days'));
$function$
;
