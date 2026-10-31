CREATE OR REPLACE FUNCTION public.is_single_emoji(p text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  cps integer[];
  n integer;
  i integer := 1;
begin
  if p is null or p = '' or char_length(p) > 16 then
    return false;
  end if;
  select array_agg(ascii(t.ch) order by t.ord) into cps
    from regexp_split_to_table(p, '') with ordinality as t(ch, ord);
  n := cardinality(cps);

  -- Keycap: digit, # or *, an optional VS16, the combining keycap.
  if n between 2 and 3 and (cps[1] between 48 and 57 or cps[1] in (35, 42)) and cps[n] = 8419
     and (n = 2 or cps[2] = 65039) then
    return true;
  end if;
  -- Flag: two regional indicators.
  if n = 2 and cps[1] between 127462 and 127487 and cps[2] between 127462 and 127487 then
    return true;
  end if;

  loop
    if not public.emoji_base(cps[i]) then
      return false;
    end if;
    i := i + 1;
    while i <= n and (cps[i] in (65038, 65039) or cps[i] between 127995 and 127999
                      or cps[i] between 917536 and 917631) loop
      i := i + 1;
    end loop;
    if i > n then
      return true;
    end if;
    -- Only a zero-width joiner may lead on to the next pictograph.
    if cps[i] <> 8205 or i = n then
      return false;
    end if;
    i := i + 1;
  end loop;
end;
$function$
;
