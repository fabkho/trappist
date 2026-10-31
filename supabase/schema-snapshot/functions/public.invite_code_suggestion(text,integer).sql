CREATE OR REPLACE FUNCTION public.invite_code_suggestion(p_text text, p_year integer)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with words as (
    select w, ord
      from regexp_split_to_table(
             upper(translate(replace(replace(replace(replace(coalesce(p_text, ''),
               'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
               'ÄÖÜáàâéèêíìîóòôúùûç', 'AOUaaaeeeiiiooouuuc')),
             '[^A-Z0-9]+') with ordinality as t(w, ord)
     where char_length(w) >= 3
       and w not in ('DIE', 'DER', 'DAS', 'DEN', 'DEM', 'DES', 'EIN', 'EINE', 'EINER', 'UND', 'AM', 'IM',
                     'AN', 'AUF', 'MIT', 'VON', 'VOM', 'ZUM', 'ZUR', 'FUER', 'THE', 'AND', 'OF')
       and w !~ '^[0-9]+$'
  )
  select coalesce((select left(w, 8) from words order by ord limit 1), 'TRAPPIST')
         || lpad((coalesce(p_year, extract(year from now())::integer) % 100)::text, 2, '0');
$function$
;
