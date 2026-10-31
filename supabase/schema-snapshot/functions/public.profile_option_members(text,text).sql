CREATE OR REPLACE FUNCTION public.profile_option_members(p_kind text, p_key text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select count(*)::integer
    from public.profiles p
   where p_key = any(case p_kind when 'genre' then p.genres when 'drink' then p.drinks else p.hobbies end);
$function$
;
