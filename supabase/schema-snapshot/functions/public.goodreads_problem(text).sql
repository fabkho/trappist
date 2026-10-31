CREATE OR REPLACE FUNCTION public.goodreads_problem(p_value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case
    when p_value is null then null
    when p_value ~* '^https?://' or p_value ~* '^(www\.|m\.)?(goodreads\.com|reado\.app)(/|$)' then
      case when char_length(p_value) <= 200
             and p_value ~* '^(https?://)?(www\.|m\.)?goodreads\.com(/\S*)?$'
           then null else 'goodreads_link_invalid' end
    when char_length(p_value) > 40 then 'goodreads_too_long'
    else null
  end;
$function$
;
