CREATE OR REPLACE FUNCTION public.emojis_ok(p_emojis text[])
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_emojis is null
      or (public.text_list_ok(p_emojis, 3, 16)
          and not exists (select 1 from unnest(p_emojis) as t(v) where not public.is_single_emoji(t.v)));
$function$
;
