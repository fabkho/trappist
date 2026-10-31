CREATE OR REPLACE FUNCTION public.profile_option_slug(p_label text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce(nullif(left(btrim(regexp_replace(
           translate(replace(replace(replace(replace(lower(p_label), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
                     'àáâãåèéêëìíîïòóôõøùúûýÿñç', 'aaaaaeeeeiiiiooooouuuyync'),
           '[^a-z0-9]+', '-', 'g'), '-'), 50), ''), 'option');
$function$
;
