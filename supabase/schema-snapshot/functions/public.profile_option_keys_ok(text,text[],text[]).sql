CREATE OR REPLACE FUNCTION public.profile_option_keys_ok(p_kind text, p_new text[], p_old text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select not exists (
    select 1
      from unnest(coalesce(p_new, '{}')) as n(k)
     where n.k <> 'andere'
       and not (n.k = any(coalesce(p_old, '{}')))
       and not exists (select 1 from public.profile_options o
                        where o.kind = p_kind and o.key = n.k and o.retired_at is null));
$function$
;
