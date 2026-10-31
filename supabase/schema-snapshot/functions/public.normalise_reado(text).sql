CREATE OR REPLACE FUNCTION public.normalise_reado(p_input text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v text := btrim(coalesce(p_input, ''));
begin
  v := regexp_replace(v, '^(https?://)?(www\.|m\.)?reado\.app/([A-Za-z]{2}/)?profile/', '', 'i');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  -- A link to reado.app that names nobody (reado.app/de) is no name.
  if v !~ '^[A-Za-z0-9._-]{1,40}$' or v ~* '^(www\.|m\.)?reado\.app$' then
    return null;
  end if;
  return v;
end;
$function$
;
