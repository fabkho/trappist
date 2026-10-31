CREATE OR REPLACE FUNCTION public.normalise_fable(p_input text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v text := lower(btrim(coalesce(p_input, '')));
begin
  v := regexp_replace(v, '^(https?://)?(www\.)?fable\.co/fabler/', '');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  if v !~ '^[a-z0-9_-]{1,70}-[0-9]{6,20}$' then
    return null;
  end if;
  return v;
end;
$function$
;
