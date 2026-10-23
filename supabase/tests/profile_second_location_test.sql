-- Der zweite Ort im Profil (Testrunde 10, Auftrag `r10-second-location`; 20270426120000_profile_second_location.sql):
--   supabase test db
--
-- Was der zweite Ort speichert und was nicht (Jitter, sechs Nachkommastellen, die Länge, die drei
-- Spalten zusammen, kein zweiter ohne ersten, zwei gleiche Orte sind einer, nichts außerhalb
-- Deutschlands), wer ihn sieht (map_members und member_profile wie beim ersten Ort, die Spaltenrechte,
-- RLS in beide Richtungen) und was er im Matching tut (der side trägt beide Orte; matching_km; gleiche
-- Stadt über beide Orte; der nächste der bis zu vier Abstände), dazu die Auskunft (export_my_data) und
-- der Matching-Cache, den ein zweiter Ort genau wie den ersten weckt.
--
-- Die Fixtures liegen weit weg vom Seed (in „Probstadt“, an Greifswalds Koordinaten) und benutzen
-- erfundene Städtenamen, damit der Seed nicht hineinredet.

begin;
select plan(40);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('LOC2', 'second location tests', 20);

create or replace function tests.signup(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true}'::jsonb || p_meta, now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

-- Ein vollständiges Mitglied mit einem Ort und, wenn angegeben, einem zweiten.
create or replace function tests.member(
  p_name text, p_city text, p_lat double precision, p_lng double precision,
  p_city2 text default null, p_lat2 double precision default null, p_lng2 double precision default null,
  p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(replace('loc2-' || p_name, ' ', '-') || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'LOC2'));
  update public.profiles
     set birth_date = '1990-06-15', city = p_city, lat = p_lat, lng = p_lng,
         city2 = p_city2, lat2 = p_lat2, lng2 = p_lng2
   where id = v_id;
  if p_complete then update public.profiles set completed_at = now() where id = v_id; end if;
  return v_id;
end;
$$;

-- Die Arten der Gründe, wie matching_test.sql sie liest.
create or replace function tests.kinds(p_reasons jsonb)
returns text[] language sql immutable as $$
  select coalesce(array(select r ->> 'kind' from jsonb_array_elements(coalesce(p_reasons, '[]')) r), '{}');
$$;
grant usage on schema tests to authenticated;
grant execute on function tests.kinds(jsonb) to authenticated;

-- Probstadt (Greifswalds Koordinaten), Nahstadt ~13 km davon, Weitstadt im Breisgau (~780 km).
\set prob_lat 54.0969
\set prob_lng 13.3821
\set nah_lat 54.19
\set nah_lng 13.5
\set weit_lat 47.996
\set weit_lng 7.8494

-- ------------------------------------------------------ jitter, in bulk (owner)

-- Ein zweites Mitglied mit einer zufälligen Kennung, damit das Jitter-Muster an einer freien Zeile läuft.
select tests.signup('loc2-rosa@example.com', '{"name":"Rosa","invite_code":"LOC2"}'::jsonb) as rosa_id \gset

-- Zweihundert Schreibvorgänge: dasselbe Muster wie in profile_fields_test.sql, für den zweiten Ort.
create temporary table jitter2_sample (lat float8, lng float8);
do $$
declare i int; v_id uuid := (select id from auth.users where email = 'loc2-rosa@example.com');
begin
  for i in 1..200 loop
    update public.profiles
       set city = 'Probstadt', lat = 54.0969, lng = 13.3821,
           city2 = 'Weitstadt', lat2 = 47.996, lng2 = 7.8494
     where id = v_id;
    insert into jitter2_sample select lat2, lng2 from public.profiles where id = v_id;
    -- Leeren, damit der nächste Schreibvorgang wieder ein frischer Punkt ist.
    update public.profiles set city2 = null, lat2 = null, lng2 = null where id = v_id;
  end loop;
end;
$$;

select is((select count(*)::int from jitter2_sample where lat is null), 0,
  'a second place is stored with its jittered point');
-- Der gesendete Mittelpunkt selbst wird nie gespeichert: der Ring von jitter_point() beginnt bei
-- 100 m, und profiles_prepare rundet auf sechs Nachkommastellen (~11 cm). Ein Zug kann deshalb auf
-- EINER Achse genau auf dem Mittelpunkt landen (ein fast rechtwinkliger Zug: cos bzw. sin ≈ 0), auf
-- beiden nie. Gemessen wird darum der Abstand: er bleibt über ~100 m. (Vorher stand hier
-- „lat = 47.996 or lng = 7.8494" = 0 — das schlug in etwa jedem hundertsten Lauf fehl, als ein Zug
-- fast senkrecht fiel.)
select ok((select min(public.matching_km(47.996, 7.8494, lat, lng)) from jitter2_sample) > 0.09,
  'no stored second point is the centre that was sent: every draw keeps the ring''s ~100 m');
select ok((select max(public.matching_km(47.996, 7.8494, lat, lng)) from jitter2_sample) <= 2.5,
  'and never further than ~2 km from it');
select ok((select max(public.matching_km(47.996, 7.8494, lat, lng)) from jitter2_sample) > 1,
  'yet it really moves: some points land well away from the centre');
select ok((select count(distinct (lat, lng)) from jitter2_sample) = 200,
  'and every write gets its own offset');
-- Die Punkte, deren eine Achse auf dem Mittelpunkt gerundet ist (siehe oben), tragen dort das
-- Vorzeichen 0 und sind keine Richtung; ihrer sind höchstens ein oder zwei von zweihundert, und sie
-- zählen hier nicht mit.
select is((select count(distinct (sign(lat - 47.996), sign(lng - 7.8494)))::int from jitter2_sample
             where lat <> 47.996 and lng <> 7.8494), 4,
  'the offsets spread in every direction');
select is((select count(*)::int from jitter2_sample where lat <> round(lat::numeric, 6)::float8
                                                        or lng <> round(lng::numeric, 6)::float8), 0,
  'the second point is rounded to six decimals, like the first');

-- --------------------------------------------------- die Regeln des zweiten Orts

select tests.signup('loc2-offen@example.com', '{"name":"Unfertig","invite_code":"LOC2"}'::jsonb) as offen_id \gset

-- Ein zweiter Ort ohne ersten gibt es nicht (der Trigger räumt ihn weg).
update public.profiles set city = null, lat = null, lng = null where id = :'offen_id';
update public.profiles set city2 = 'Weitstadt', lat2 = 47.996, lng2 = 7.8494 where id = :'offen_id';
select is((select city2 from public.profiles where id = :'offen_id'), null,
  'a second place without a first one is dropped');

-- Zwei gleiche Orte sind einer.
update public.profiles set city = 'Probstadt', lat = 54.0969, lng = 13.3821 where id = :'offen_id';
update public.profiles set city2 = ' Probstadt ', lat2 = 47.996, lng2 = 7.8494 where id = :'offen_id';
select is((select city2 from public.profiles where id = :'offen_id'), null,
  'the same city twice is one place');

-- Auch Akzente und Umlaute: "Zürich" und "Zurich" sind derselbe Ort (matching_fold,
-- dieselbe Regel wie die Stadt-Gemeinsamkeit im Matching).
update public.profiles set city = 'Zürich', lat = 47.3769, lng = 8.5417 where id = :'offen_id';
update public.profiles set city2 = 'Zurich', lat2 = 47.996, lng2 = 7.8494 where id = :'offen_id';
select is((select city2 from public.profiles where id = :'offen_id'), null,
  'a city under another accent is the same place');

-- Wird der erste Ort geleert, geht der zweite mit.
update public.profiles set city = null, lat = null, lng = null where id = :'offen_id';
select ok((select city2 is null and lat2 is null and lng2 is null from public.profiles where id = :'offen_id'),
  'clearing the first place clears the second one with it');

-- Die drei Spalten kommen und gehen zusammen (profiles_location2_complete).
select throws_ok(
  $$ update public.profiles set lat2 = 47.996 where id = (select id from public.profiles
                                                            where city2 is null order by id limit 1) $$,
  '23514', null, 'a second point without its city is refused');

-- Und die Länge (profiles_city2_len), wie beim ersten Ort.
select throws_ok(
  format($$ update public.profiles set city2 = repeat('a', 81), lat2 = %s, lng2 = %s where id = %L $$,
         :weit_lat, 7.8494, (select id from auth.users where email = 'loc2-rosa@example.com')),
  '23514', null, 'a second place longer than 80 characters is refused');

-- Außerhalb Deutschlands wird nicht gespeichert, wie beim ersten Ort.
select throws_ok(
  format($$ update public.profiles set city2 = 'Paris', lat2 = 48.85, lng2 = 2.35 where id = %L $$,
         (select id from auth.users where email = 'loc2-rosa@example.com')),
  '23514', null, 'a second place outside Germany is refused');

-- Der zurückgeschriebene (schon gejitterte) Punkt bleibt, wo er ist.
update public.profiles set city = 'Probstadt', lat = 54.0969, lng = 13.3821,
                          city2 = 'Weitstadt', lat2 = 47.996, lng2 = 7.8494
 where id = :'rosa_id';
select lat2 as jitter_lat2, lng2 as jitter_lng2 from public.profiles where id = :'rosa_id' \gset
update public.profiles set city2 = 'Weitstadt', lat2 = :jitter_lat2, lng2 = :jitter_lng2 where id = :'rosa_id';
select ok((select lat2 = :jitter_lat2 and lng2 = :jitter_lng2 from public.profiles where id = :'rosa_id'),
  'writing back the stored second point keeps the second pin where it is');

-- Die Mitglieder für das Matching (danach wird als sie gehandelt, nicht mehr angelegt).
select tests.member('Lea', 'Probstadt', :prob_lat, :prob_lng) as lea_id \gset
select tests.member('Ida', 'Kiel', 54.3233, 10.1228, 'Probstadt', :prob_lat, :prob_lng) as ida_id \gset
select tests.member('Nora', 'Weitstadt', :weit_lat, :weit_lng, 'Probstadt', :prob_lat, :prob_lng) as nora_id \gset
select tests.member('Paula', 'Nahstadt', :nah_lat, :nah_lng) as paula_id \gset
select tests.member('Quinn', 'Fernstadt', 48.5, 8.5, 'Nahstadt', :nah_lat, :nah_lng) as quinn_id \gset

-- Rosa ist jetzt auch fertig, mit zwei Orten (Probstadt + Weitstadt).
update public.profiles set city = 'Probstadt', lat = :prob_lat, lng = :prob_lng,
                          city2 = 'Weitstadt', lat2 = :weit_lat, lng2 = :weit_lng, completed_at = now()
 where id = :'rosa_id';

-- -------------------------------------------------------------------- Matching

select is(public.matching_km(54.0969, 13.3821, 54.0969, 13.3821), 0::double precision,
  'matching_km of one point with itself is zero');
select ok(public.matching_km(54.0969, 13.3821, 47.996, 7.8494)
          = public.matching_km(47.996, 7.8494, 54.0969, 13.3821),
  'matching_km is the same both ways round');
select ok((public.matching_km(54.0969, 13.3821, 47.996, 7.8494) between 770 and 790),
  'matching_km is the great-circle distance in km (Probstadt to Weitstadt ~780 km)');
select is(public.matching_km(null, 13.3821, 47.996, 7.8494), null,
  'matching_km without one of the points says nothing');
select ok((public.matching_km(54.0969, 13.3821, 54.19, 13.5) between 12 and 14),
  'matching_km over the short distance (Probstadt to Nahstadt ~13 km)');

-- Der side trägt den zweiten Ort mit: die drei Attribute stehen hinten am Typ matching_side, in derselben
-- Reihenfolge wie im select von matching_sides() — matching_compare liest sie von dort.
select ok((select s.city2 = 'Probstadt' and s.lat2 is not null and s.lng2 is not null
             from public.matching_sides() s where s.id = :'ida_id'),
  'the matching side carries her second place and its point');

-- Die gleiche Stadt zählt über beide Orte.
select tests.act_as(:'rosa_id');
select is(tests.kinds(public.shared_with(:'lea_id')), array['city'],
  'a member with one place and one with two share the city of their first places');
select is((public.shared_with(:'ida_id') -> 0 ->> 'city'), 'Probstadt',
  'and the shared city is named in her own spelling');

-- Der nächste der bis zu vier Abstände: hier liegt nur der ZWEITE Ort der einen nah.
select tests.act_as(:'nora_id');
select is(tests.kinds(public.shared_with(:'paula_id')), array['near'],
  'her second place is the one that is near: only a near reason, no shared city');
select ok((public.shared_with(:'paula_id') -> 0 ->> 'km')::int between 5 and 20,
  'and the distance is the near one (about 13 km), not the ~780 km of her first place');

-- Dieselbe Rechnung, nur liegt diesmal der zweite Ort der ANGESEHENEN nah.
select tests.act_as(:'paula_id');
select is(tests.kinds(public.shared_with(:'nora_id')), array['near'],
  'and the other way round: her own first place and the other''s second one');
select ok((public.shared_with(:'nora_id') -> 0 ->> 'km')::int between 5 and 20,
  'with the same near distance');

-- Beide haben zwei Orte, und ihr erster liegt am zweiten der anderen.
select tests.act_as(:'nora_id');
select ok((public.shared_with(:'quinn_id') -> 0 ->> 'km')::int between 5 and 20,
  'the nearest of the up-to-four pairs wins (both sides have two places)');

-- Ohne zweiten Ort bleibt alles, wie es war.
select tests.act_as(:'lea_id');
select is(tests.kinds(public.shared_with(:'rosa_id')), array['city'],
  'two members with one first place in common still share their city');

-- ------------------------------------------------------------------ die Auskunft

select tests.act_as(:'ida_id');
select is((public.export_my_data() -> 'profile' ?& array['city', 'lat', 'lng', 'city2', 'lat2', 'lng2']), true,
  'the export carries the second place next to the first one');
select is((public.export_my_data() -> 'profile' ->> 'city2'), 'Probstadt',
  'with the city as she named it');

-- ------------------------------------------------------------------- Sichtbarkeit

-- Ein unvollständiges Mitglied sieht niemanden, auch sich selbst nicht (member_visible).
select tests.act_as(:'offen_id');
select is((select count(*)::int from public.map_members()), 0,
  'an unfinished member sees nobody on the map, with or without a second place');
select is((select count(*)::int from public.profiles where id = :'ida_id'), 0,
  'nor reads anybody''s row, second place included');

-- Ein vollständiges Mitglied sieht die zweite Stadt und ihre Punkte auf der Karte.
select tests.act_as(:'lea_id');
select is((select city2 from public.map_members() where id = :'ida_id'), 'Probstadt',
  'the map carries the second city of a member she may see');
select ok((select lat2 is not null and lng2 is not null from public.map_members() where id = :'ida_id'),
  'and the second point');
select is((select city2 from public.map_members() where id = :'lea_id'), null,
  'her own row carries no second city (she has none)');

-- Das Profilblatt trägt die zweite Stadt; ein unvollständiges Mitglied hat keins.
select is((select city2 from public.member_profile(:'ida_id')), 'Probstadt',
  'the profile sheet carries the second city');
select is(public.member_profile(:'offen_id'), null,
  'and an unfinished member has no sheet at all');

-- Die Spaltenrechte: sie liest die zweite Stadt der anderen wie die erste …
select is((select city2 from public.profiles where id = :'ida_id'), 'Probstadt',
  'a member reads the second city of a member she may see, like the first one');
-- … schreibt aber nur ihre eigene Zeile.
update public.profiles set city2 = 'Hackstadt' where id = :'ida_id';
select is((select city2 from public.profiles where id = :'ida_id'), 'Probstadt',
  'a member cannot rewrite somebody else''s second place');
update public.profiles set city2 = 'Weitstadt', lat2 = :weit_lat, lng2 = :weit_lng where id = auth.uid();
select ok((select city2 = 'Weitstadt' and lat2 is not null from public.profiles where id = auth.uid()),
  'but writes her own, with its point');

reset role;
select * from finish();
rollback;
