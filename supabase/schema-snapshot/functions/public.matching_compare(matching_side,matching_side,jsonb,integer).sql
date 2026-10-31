CREATE OR REPLACE FUNCTION public.matching_compare(me matching_side, o matching_side, p_df jsonb, p_n integer)
 RETURNS TABLE(score double precision, reasons jsonb)
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_sum_ws double precision := 0;
  v_sum_w  double precision := 0;
  v_said   jsonb := '[]';   -- [{s: strength, r: reason}] in the order said
  v_spark  jsonb;
  v_e      double precision := 0;
  v_shared text[];
  v_names  text[];
  v_volumes integer[];
  v_city   text;
  v_n      integer;
  v_s      double precision;
  v_km     double precision;
  v_keys   text[];
  v_f      double precision := 1;
  v_ab_names text[] := '{}';   -- name keys of the auto-buy authors they share (the book-author reason leaves them out)
  v_ab_f   double precision;
  v_ab_e   double precision := 0;
  r        record;
begin
  v_ab_names := array(select distinct x ->> 'a' from jsonb_array_elements(coalesce(me.autobuy, '[]')) x
                       where exists (select 1 from jsonb_array_elements(coalesce(o.autobuy, '[]')) y where y ->> 'k' = x ->> 'k'));

  -- Lieblingsbücher (three to ten are required, so both always have some). The
  -- more books a pair may name, the likelier they share one by chance: the
  -- evidence of a shared book is scaled by sqrt(3 / the shorter list), so
  -- lists of up to three score as ever and two lists of ten count 0.55 per book.
  if jsonb_array_length(me.top) > 0 and jsonb_array_length(o.top) > 0 then
    v_f := sqrt(3.0 / greatest(3, least(jsonb_array_length(me.top), jsonb_array_length(o.top))));
    v_shared := array(select distinct x ->> 'k' from jsonb_array_elements(me.top) x
                       where x ->> 'k' <> ''
                         and exists (select 1 from jsonb_array_elements(o.top) y where y ->> 'k' = x ->> 'k'));
    for r in
      select * from (
      select distinct on (x ->> 'k') x ->> 'title' as title,
             coalesce(x ->> 'author', (select y ->> 'author' from jsonb_array_elements(o.top) y
                                        where y ->> 'k' = x ->> 'k' and y ->> 'author' is not null limit 1)) as author,
             public.matching_rarity(p_df, p_n, 'b:' || (x ->> 'k')) as rarity, i
        from jsonb_array_elements(me.top) with ordinality m(x, i)
       where x ->> 'k' = any(v_shared)
       order by x ->> 'k', i) d order by d.i
    loop
      v_e := v_e + v_f * (0.6 + 0.4 * r.rarity);
      v_said := v_said || jsonb_build_object('s', 2.3 + 0.2 * r.rarity,
                  'r', jsonb_build_object('kind', 'book', 'title', r.title, 'author', r.author));
    end loop;

    -- The same author with other books: the bridge across languages. Not for
    -- an author whose book they already share.
    for r in
      select distinct on (x ->> 'a') x ->> 'author' as name
        from jsonb_array_elements(me.top) with ordinality m(x, i)
       where x ->> 'a' is not null
         and x ->> 'a' <> all(v_ab_names)
         and x ->> 'k' <> all(v_shared)
         and exists (select 1 from jsonb_array_elements(o.top) y
                      where y ->> 'a' = x ->> 'a' and y ->> 'k' <> all(v_shared))
         and not exists (select 1 from jsonb_array_elements(me.top || o.top) z
                          where z ->> 'a' = x ->> 'a' and z ->> 'k' = any(v_shared))
       order by x ->> 'a', i
    loop
      v_e := v_e + v_f * 0.35;
      v_said := v_said || jsonb_build_object('s', 0.85, 'r', jsonb_build_object('kind', 'author', 'name', r.name));
    end loop;

    -- Her favourite lies on my SuB (loves: her), mine on hers (loves: you).
    for r in
      select z ->> 'title' as title, 'her' as loves, i
        from jsonb_array_elements(o.top) with ordinality t(y, i)
        join lateral (select z from jsonb_array_elements(me.sub) z where z ->> 'k' = y ->> 'k' limit 1) s on true
       where y ->> 'k' <> ''
      union all
      select x ->> 'title', 'you', 10 + i from jsonb_array_elements(me.top) with ordinality t(x, i)
       where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.sub) z where z ->> 'k' = x ->> 'k')
      order by 3
    loop
      v_e := v_e + v_f * 0.25;
      v_said := v_said || jsonb_build_object('s', 0.5,
                  'r', jsonb_build_object('kind', 'sub_love', 'title', r.title, 'loves', r.loves));
    end loop;

    v_sum_ws := v_sum_ws + 5 * (1 - exp(-1.4 * v_e));
    v_sum_w := v_sum_w + 5;

    -- Gesprächsstoff: one loves what the other could not stand. No points.
    select jsonb_build_object('kind', 'spark', 'title', t.title, 'loves', t.loves) into v_spark
      from (
        select z ->> 'title' as title, 'her' as loves, i
          from jsonb_array_elements(o.top) with ordinality t(y, i)
          join lateral (select z from jsonb_array_elements(me.hate) z where z ->> 'k' = y ->> 'k' limit 1) s on true
         where y ->> 'k' <> ''
        union all
        select x ->> 'title', 'you', 10 + i from jsonb_array_elements(me.top) with ordinality t(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.hate) z where z ->> 'k' = x ->> 'k')
      ) t
     order by t.i
     limit 1;
  end if;

  -- Weekends: none 0, one 0.8, two or more 1.
  if jsonb_array_length(me.weekends) > 0 and jsonb_array_length(o.weekends) > 0 then
    select coalesce(array_agg((x ->> 'volume')::integer order by (x ->> 'volume')::integer)
                      filter (where x ->> 'volume' is not null), '{}'),
           array_agg(public.weekend_name(x ->> 'title', (x ->> 'volume')::integer)
                     order by (x ->> 'volume')::integer nulls last, x ->> 'title'),
           count(*)
      into v_volumes, v_names, v_n
      from jsonb_array_elements(me.weekends) with ordinality m(x, i)
     where exists (select 1 from jsonb_array_elements(o.weekends) y where y ->> 'id' = x ->> 'id');
    v_sum_ws := v_sum_ws + 3 * case when v_n = 0 then 0 when v_n = 1 then 0.8 else 1 end;
    v_sum_w := v_sum_w + 3;
    if v_n > 0 then
      v_said := v_said || jsonb_build_object('s', least(2.2, 1.6 + 0.3 * v_n),
                  'r', jsonb_build_object('kind', 'weekend', 'volumes', to_jsonb(v_volumes),
                                          'names', to_jsonb(v_names)));
    end if;
  end if;

  -- Genres (required): rarity-weighted Dice.
  if cardinality(me.genres) > 0 and cardinality(o.genres) > 0 then
    v_sum_ws := v_sum_ws + 3 * public.matching_dice(me.genres, o.genres, 'g:', p_df, p_n);
    v_sum_w := v_sum_w + 3;
    v_keys := array(select g from unnest(me.genres) with ordinality u(g, i) where g = any(o.genres) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object(
        's', 0.4 + 0.4 * (select max(public.matching_rarity(p_df, p_n, 'g:' || g)) from unnest(v_keys) g),
        'r', jsonb_build_object('kind', 'genre',
               'keys', to_jsonb(array(select case when g like 'andere:%' then 'andere' else g end from unnest(v_keys) g)),
               'other', case when exists (select 1 from unnest(v_keys) g where g like 'andere:%') then me.genre_other end));
    end if;
  end if;

  -- Nicht meins, SuB-Leichen, Serien & Filme: shared titles, saturated.
  if jsonb_array_length(me.hate) > 0 and jsonb_array_length(o.hate) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.hate) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.hate) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 1.1, 'r', jsonb_build_object('kind', 'dislike', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 2 * (1 - exp(-1.6 * v_n * sqrt(3.0 / greatest(3, least(jsonb_array_length(me.hate), jsonb_array_length(o.hate))))));
    v_sum_w := v_sum_w + 2;
  end if;

  if jsonb_array_length(me.sub) > 0 and jsonb_array_length(o.sub) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.sub) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.sub) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 0.9, 'r', jsonb_build_object('kind', 'sub', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 1.5 * (1 - exp(-1.6 * v_n * sqrt(3.0 / greatest(3, least(jsonb_array_length(me.sub), jsonb_array_length(o.sub))))));
    v_sum_w := v_sum_w + 1.5;
  end if;

  if jsonb_array_length(me.screens) > 0 and jsonb_array_length(o.screens) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.screens) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.screens) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 0.5, 'r', jsonb_build_object('kind', 'screen', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 1.5 * (1 - exp(-1.4 * v_n));
    v_sum_w := v_sum_w + 1.5;
  end if;

  -- Auto-Buy-Autor:innen: shared authors, rarity-weighted, scaled like the long book lists
  -- (an empty list is unknown in matching, never different). Counts only when both have a list.
  if jsonb_array_length(coalesce(me.autobuy, '[]')) > 0 and jsonb_array_length(coalesce(o.autobuy, '[]')) > 0 then
    v_ab_f := sqrt(3.0 / greatest(3, least(jsonb_array_length(me.autobuy), jsonb_array_length(o.autobuy))));
    for r in
      select * from (
        select distinct on (x ->> 'k')
               -- Her spelling, unless the other has the better one: the entry picked from the search first (the
               -- name Open Library has), then one without a comma („Yarros, Rebecca“), then hers.
               (select c.n from (select x ->> 'name' as n, coalesce((x ->> 'ol')::boolean, false) as ol, 0 as side
                                 union all
                                 select y ->> 'name', coalesce((y ->> 'ol')::boolean, false), 1
                                   from jsonb_array_elements(o.autobuy) y where y ->> 'k' = x ->> 'k') c
                 order by c.ol desc, c.n like '%,%', c.side limit 1) as name,
               public.matching_rarity(p_df, p_n, 'a:' || (x ->> 'k')) as rarity, i
          from jsonb_array_elements(me.autobuy) with ordinality m(x, i)
         where exists (select 1 from jsonb_array_elements(o.autobuy) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_ab_e := v_ab_e + v_ab_f * (0.6 + 0.4 * r.rarity);
      v_said := v_said || jsonb_build_object('s', 1.9 + 0.2 * r.rarity,
                  'r', jsonb_build_object('kind', 'autobuy', 'name', r.name));
    end loop;
    v_sum_ws := v_sum_ws + 2.5 * (1 - exp(-1.4 * v_ab_e));
    v_sum_w := v_sum_w + 2.5;
  end if;

  -- Hobbys: rarity-weighted Dice.
  if cardinality(me.hobbies) > 0 and cardinality(o.hobbies) > 0 then
    v_sum_ws := v_sum_ws + 1.25 * public.matching_dice(me.hobbies, o.hobbies, 'h:', p_df, p_n);
    v_sum_w := v_sum_w + 1.25;
    v_keys := array(select h from unnest(me.hobbies) with ordinality u(h, i) where h = any(o.hobbies) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.35,
        'r', jsonb_build_object('kind', 'hobby',
               'keys', to_jsonb(array(select case when h like 'andere:%' then 'andere' else h end from unnest(v_keys) h)),
               'other', case when exists (select 1 from unnest(v_keys) h where h like 'andere:%') then me.hobby_other end));
    end if;
  end if;

  -- Lesesprache: same 1, one of them mixed 0.5. A reason only for en / mixed.
  if me.language is not null and o.language is not null then
    v_s := case when me.language = o.language then 1 when 'mixed' in (me.language, o.language) then 0.5 else 0 end;
    v_sum_ws := v_sum_ws + v_s;
    v_sum_w := v_sum_w + 1;
    if me.language = o.language and me.language <> 'de' then
      v_said := v_said || jsonb_build_object('s', 0.25,
                  'r', jsonb_build_object('kind', 'language', 'language', me.language));
    end if;
  end if;

  -- Drinks and emojis: small, plain Dice.
  if cardinality(me.drinks) > 0 and cardinality(o.drinks) > 0 then
    v_sum_ws := v_sum_ws + 0.5 * public.matching_dice(me.drinks, o.drinks, null, p_df, p_n);
    v_sum_w := v_sum_w + 0.5;
    v_keys := array(select d from unnest(me.drinks) with ordinality u(d, i) where d = any(o.drinks) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.2,
        'r', jsonb_build_object('kind', 'drink',
               'keys', to_jsonb(array(select case when d like 'andere:%' then 'andere' else d end from unnest(v_keys) d)),
               'other', case when exists (select 1 from unnest(v_keys) d where d like 'andere:%') then me.drink_other end));
    end if;
  end if;

  if cardinality(me.emojis) > 0 and cardinality(o.emojis) > 0 then
    v_sum_ws := v_sum_ws + 0.5 * public.matching_dice(me.emojis, o.emojis, null, p_df, p_n);
    v_sum_w := v_sum_w + 0.5;
    v_keys := array(select e from unnest(me.emojis) with ordinality u(e, i) where e = any(o.emojis) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.15, 'r', jsonb_build_object('kind', 'emoji', 'emojis', to_jsonb(v_keys)));
    end if;
  end if;

  -- Distance (the city is required): e^(−km/150) over the NEAREST of the up-to-four pairs — either side may
  -- have a second place, and a member who lives in two cities is as near as her nearer place. Same city, or
  -- under 60 km in steps of 5 km (the pins are jittered ~2 km; never finer than that).
  if me.lat is not null and o.lat is not null then
    v_km := least(
      public.matching_km(me.lat, me.lng, o.lat, o.lng),
      public.matching_km(me.lat, me.lng, o.lat2, o.lng2),
      public.matching_km(me.lat2, me.lng2, o.lat, o.lng),
      public.matching_km(me.lat2, me.lng2, o.lat2, o.lng2));
    v_sum_ws := v_sum_ws + 1.5 * exp(-v_km / 150);
    v_sum_w := v_sum_w + 1.5;
    -- The same city over both places; the reason names her spelling — her first place when it is the shared
    -- one, else her second.
    v_city := (select x
                 from unnest(array[me.city, me.city2]) x
                where public.matching_fold(x) <> ''
                  and public.matching_fold(x) = any (array[public.matching_fold(o.city),
                                                          public.matching_fold(o.city2)])
                order by x is distinct from me.city
                limit 1);
    if v_city is not null then
      v_said := v_said || jsonb_build_object('s', 0.9, 'r', jsonb_build_object('kind', 'city', 'city', v_city));
    elsif v_km < 60 then
      v_said := v_said || jsonb_build_object('s', 0.6,
                  'r', jsonb_build_object('kind', 'near', 'km', greatest(5, (round(v_km / 5) * 5)::integer)));
    end if;
  end if;

  score := (v_sum_ws + 4 * 0.18) / (v_sum_w + 4);
  -- At most two reasons of a kind (ten shared books would be four lines of „Ihr
  -- liebt beide …“ and push the weekends and the genres out).
  reasons := coalesce((select jsonb_agg(x -> 'r' order by (x ->> 's')::double precision desc, i)
                         from (select x, i
                                 from (select x, i, row_number() over (partition by x -> 'r' ->> 'kind'
                                                                       order by (x ->> 's')::double precision desc, i) as n
                                         from jsonb_array_elements(v_said) with ordinality t(x, i)) c
                                where n <= 2
                                order by (x ->> 's')::double precision desc, i limit 4) best), '[]')
             || case when v_spark is null then '[]'::jsonb else jsonb_build_array(v_spark) end;
  return next;
end;
$function$
;
