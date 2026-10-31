CREATE OR REPLACE FUNCTION public.profiles_prepare()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  steps constant text[] := array['about', 'photo', 'weekends-genre', 'top', 'hate', 'bio', 'more'];
  moved record;
begin
  new.name        := nullif(btrim(new.name), '');
  new.city        := nullif(btrim(new.city), '');
  new.city2       := nullif(btrim(new.city2), '');
  new.genre_other := nullif(btrim(new.genre_other), '');
  new.bio         := nullif(btrim(new.bio), '');
  new.job         := nullif(btrim(new.job), '');
  new.dream_city  := nullif(btrim(new.dream_city), '');
  new.drink_other := nullif(btrim(new.drink_other), '');
  new.hobby_other := nullif(btrim(new.hobby_other), '');
  new.top_screens := public.clean_text_list(new.top_screens);
  new.emojis      := public.clean_text_list(new.emojis);
  new.drinks      := nullif(new.drinks, '{}');
  new.hobbies     := nullif(new.hobbies, '{}');

  if new.job is not null and char_length(new.job) > 60 then
    raise exception 'job_too_long' using errcode = 'check_violation';
  end if;

  if new.dream_city is not null and char_length(new.dream_city) > 60 then
    raise exception 'dream_city_too_long' using errcode = 'check_violation';
  end if;

  if not coalesce('andere' = any(new.genres), false) then
    new.genre_other := null;
  end if;
  if not coalesce('andere' = any(new.drinks), false) then
    new.drink_other := null;
  end if;
  if not coalesce('andere' = any(new.hobbies), false) then
    new.hobby_other := null;
  end if;

  if new.birth_date is not null
     and (tg_op = 'INSERT' or new.birth_date is distinct from old.birth_date)
     and (new.birth_date > (now() at time zone 'Europe/Berlin')::date
          or public.age_from(new.birth_date) not between 18 and 99) then
    raise exception 'birth_date_out_of_range' using errcode = 'check_violation';
  end if;

  if new.lat is not null and new.lng is not null
     and (tg_op = 'INSERT' or new.lat is distinct from old.lat or new.lng is distinct from old.lng) then
    if new.lat not between 47.0 and 55.3 or new.lng not between 5.5 and 15.5 then
      raise exception 'location_outside_germany' using errcode = 'check_violation';
    end if;
    moved := public.jitter_point(new.lat, new.lng);
    new.lat := round(moved.lat::numeric, 6)::double precision;
    new.lng := round(moved.lng::numeric, 6)::double precision;
  end if;

  -- Der zweite Ort: er braucht einen ersten, und zwei gleiche Orte sind einer.
  -- Der Client fragt beides vorher ab; das hier ist der Rückhalt für alles, was
  -- die Zeile auf einem anderen Weg schreibt. Verglichen wird mit matching_fold,
  -- wie die Stadt-Gemeinsamkeit im Matching: Schreibweise, Akzente und Umlaute
  -- ("Zürich" ist "Zurich") zählen nicht. Der Client faltet genauso
  -- (web/app/utils/places.ts, samePlace: NFKD, Akzente weg, klein), ist aber
  -- enger (keine Artikel, keine Satzzeichen) — hier gilt dieselbe Regel wie
  -- beim Matching: was dort eine Stadt ist, wird nicht zweimal gespeichert.
  if new.city2 is not null
     and (new.city is null
          or public.matching_fold(new.city) = public.matching_fold(new.city2)) then
    new.city2 := null;
    new.lat2  := null;
    new.lng2  := null;
  end if;

  -- Der zweite Pin, genau wie der erste: ein zurückgeschriebener (schon
  -- gejitterter) Punkt ist ein No-op, alles andere wird frisch gejittert.
  if new.lat2 is not null and new.lng2 is not null
     and (tg_op = 'INSERT' or new.lat2 is distinct from old.lat2 or new.lng2 is distinct from old.lng2) then
    if new.lat2 not between 47.0 and 55.3 or new.lng2 not between 5.5 and 15.5 then
      raise exception 'location_outside_germany' using errcode = 'check_violation';
    end if;
    moved := public.jitter_point(new.lat2, new.lng2);
    new.lat2 := round(moved.lat::numeric, 6)::double precision;
    new.lng2 := round(moved.lng::numeric, 6)::double precision;
  end if;

  if tg_op = 'UPDATE' and old.wizard_step is not null
     and (new.wizard_step is null
          or array_position(steps, new.wizard_step) < array_position(steps, old.wizard_step)) then
    new.wizard_step := old.wizard_step;
  end if;

  return new;
end;
$function$
;
