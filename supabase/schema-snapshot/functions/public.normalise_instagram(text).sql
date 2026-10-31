CREATE OR REPLACE FUNCTION public.normalise_instagram(p_input text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v text := lower(btrim(coalesce(p_input, '')));
begin
  v := regexp_replace(v, '^(https?://)?(www\.|m\.)?(instagram\.com|instagr\.am)/', '');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  if v !~ '^[a-z0-9._]{1,30}$' or v ~ '^\.|\.$|\.\.' then
    return null;
  end if;
  return v;
end;
$function$
;
