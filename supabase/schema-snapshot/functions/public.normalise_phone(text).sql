CREATE OR REPLACE FUNCTION public.normalise_phone(p_input text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v text := coalesce(p_input, '');
begin
  v := replace(v, '(0)', '');
  v := regexp_replace(v, '[\s\-./()]', '', 'g');
  if v like '00%' then
    v := '+' || substr(v, 3);
  elsif v like '0%' then
    v := '+49' || substr(v, 2);
  end if;
  if v like '+490%' then
    v := '+49' || substr(v, 5);
  end if;
  if v !~ '^\+[1-9][0-9]{6,14}$' then
    return null;
  end if;
  -- A German number has at least a three-digit area code and a few digits more.
  if v like '+49%' and char_length(v) < 3 + 7 then
    return null;
  end if;
  return v;
end;
$function$
;
