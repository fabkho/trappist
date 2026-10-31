CREATE OR REPLACE FUNCTION public.weekend_code_base(p_title text, p_volume integer)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare
  v_base text;
begin
  -- A number names it: VOLUME<n>, as it always did.
  if p_volume is not null then
    return 'VOLUME' || p_volume;
  end if;
  if p_title is null then
    return 'WEEKEND';
  end if;
  -- Umlauts transliterated before upper-casing (ä → AE), so „Wälder“ reads WAELDER and not WLDER;
  -- everything that is not A–Z or 0–9 goes.
  v_base := regexp_replace(
              upper(replace(replace(replace(replace(replace(replace(replace(replace(
                btrim(p_title),
                'ä', 'AE'), 'Ä', 'AE'), 'ö', 'OE'), 'Ö', 'OE'), 'ü', 'UE'), 'Ü', 'UE'), 'ß', 'SS'), 'ẞ', 'SS')),
              '[^A-Z0-9]', '', 'g');
  -- A code is 4–32 characters of A–Z, 0–9 and "-" (`admin_invite_code_invalid`): keep room for
  -- the "-2" a taken one gets, and fall back when too little is left to read as one („Rom“ → WEEKEND).
  if char_length(v_base) < 4 then
    return 'WEEKEND';
  end if;
  return left(v_base, 27);
end;
$function$
;
