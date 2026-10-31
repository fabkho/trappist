CREATE OR REPLACE FUNCTION public.normalise_bookie(p_input text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v    text := btrim(coalesce(p_input, ''));
  v_l  text;
  v_n  text;
begin
  -- an old bookie.de link stays a link
  v_l := regexp_replace(regexp_replace(v, '#.*$', ''), '^(https?://)?', 'https://', 'i');
  if char_length(v_l) <= 200 and v_l ~* '^https://([a-z0-9-]+\.)*bookie\.de/[^/?#[:space:]]\S*$' then
    return v_l;
  end if;

  v_n := regexp_replace(v, '^(https?://)?(www\.)?links\.bookietheapp\.de/profile/', '', 'i');
  v_n := regexp_replace(v_n, '[/?#].*$', '');
  v_n := regexp_replace(v_n, '^@+', '');
  if v_n !~ '^[A-Za-z0-9._-]{1,40}$' or v_n ~* '^(www\.)?(links\.bookietheapp|bookie)\.de$' then
    return null;
  end if;
  return v_n;
end;
$function$
;
