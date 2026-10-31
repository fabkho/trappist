create table public.profiles (
  id uuid not null,
  name text,
  completed_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  city text,
  lat double precision,
  lng double precision,
  genre_other text,
  bio text,
  avatar_path text,
  wizard_step text,
  genres text[],
  birth_date date,
  top_screens text[],
  reading_language text,
  drinks text[],
  drink_other text,
  emojis text[],
  hobbies text[],
  hobby_other text,
  job text,
  reading_formats text[],
  pets text[],
  sub_range text,
  sub_count integer,
  city2 text,
  lat2 double precision,
  lng2 double precision,
  dream_city text
);

-- constraints
alter table public.profiles add constraint profiles_avatar_own CHECK (((avatar_path IS NULL) OR (avatar_path ~~ ((id)::text || '/%'::text))));
alter table public.profiles add constraint profiles_bio_len CHECK (((bio IS NULL) OR (char_length(bio) <= 300)));
alter table public.profiles add constraint profiles_birth_date_sane CHECK (((birth_date IS NULL) OR ((birth_date >= '1900-01-01'::date) AND (birth_date <= '2200-12-31'::date))));
alter table public.profiles add constraint profiles_city2_len CHECK (((city2 IS NULL) OR ((char_length(city2) >= 1) AND (char_length(city2) <= 80))));
alter table public.profiles add constraint profiles_city_len CHECK (((city IS NULL) OR ((char_length(city) >= 1) AND (char_length(city) <= 80))));
alter table public.profiles add constraint profiles_dream_city_len CHECK (((dream_city IS NULL) OR ((char_length(dream_city) >= 1) AND (char_length(dream_city) <= 60))));
alter table public.profiles add constraint profiles_drink_other_len CHECK (((drink_other IS NULL) OR ((char_length(drink_other) >= 1) AND (char_length(drink_other) <= 40))));
alter table public.profiles add constraint profiles_drink_other_required CHECK (((drink_other IS NOT NULL) = COALESCE(('andere'::text = ANY (drinks)), false)));
alter table public.profiles add constraint profiles_drinks_count CHECK (((drinks IS NULL) OR (cardinality(drinks) >= 1)));
alter table public.profiles add constraint profiles_drinks_distinct CHECK (((drinks IS NULL) OR genres_are_distinct(drinks)));
alter table public.profiles add constraint profiles_emojis_valid CHECK (emojis_ok(emojis));
alter table public.profiles add constraint profiles_genre_other_len CHECK (((genre_other IS NULL) OR ((char_length(genre_other) >= 1) AND (char_length(genre_other) <= 40))));
alter table public.profiles add constraint profiles_genre_other_required CHECK (((genre_other IS NOT NULL) = COALESCE(('andere'::text = ANY (genres)), false)));
alter table public.profiles add constraint profiles_genres_count CHECK (((genres IS NULL) OR (array_position(genres, NULL::text) IS NULL)));
alter table public.profiles add constraint profiles_genres_distinct CHECK (((genres IS NULL) OR genres_are_distinct(genres)));
alter table public.profiles add constraint profiles_hobbies_count CHECK (((hobbies IS NULL) OR (cardinality(hobbies) >= 1)));
alter table public.profiles add constraint profiles_hobbies_distinct CHECK (((hobbies IS NULL) OR genres_are_distinct(hobbies)));
alter table public.profiles add constraint profiles_hobby_other_len CHECK (((hobby_other IS NULL) OR ((char_length(hobby_other) >= 1) AND (char_length(hobby_other) <= 40))));
alter table public.profiles add constraint profiles_hobby_other_required CHECK (((hobby_other IS NOT NULL) = COALESCE(('andere'::text = ANY (hobbies)), false)));
alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.profiles add constraint profiles_job_len CHECK (((job IS NULL) OR ((char_length(job) >= 1) AND (char_length(job) <= 60))));
alter table public.profiles add constraint profiles_location2_complete CHECK ((((city2 IS NULL) = (lat2 IS NULL)) AND ((lat2 IS NULL) = (lng2 IS NULL))));
alter table public.profiles add constraint profiles_location_complete CHECK ((((city IS NULL) = (lat IS NULL)) AND ((lat IS NULL) = (lng IS NULL))));
alter table public.profiles add constraint profiles_name_len CHECK (((name IS NULL) OR ((char_length(name) >= 2) AND (char_length(name) <= 40))));
alter table public.profiles add constraint profiles_pets_none_alone CHECK (((pets IS NULL) OR (NOT ('none'::text = ANY (pets))) OR (cardinality(pets) = 1)));
alter table public.profiles add constraint profiles_pets_valid CHECK (keys_ok(pets, ARRAY['dog'::text, 'cat'::text, 'rabbit'::text, 'bird'::text, 'fish'::text, 'horse'::text, 'reptile'::text, 'none'::text], 8));
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_reading_formats_valid CHECK (keys_ok(reading_formats, ARRAY['print'::text, 'ebook'::text, 'audio'::text], 3));
alter table public.profiles add constraint profiles_reading_language_known CHECK (((reading_language IS NULL) OR (reading_language = ANY (ARRAY['de'::text, 'en'::text, 'mixed'::text]))));
alter table public.profiles add constraint profiles_sub_count_matches CHECK (((sub_count IS NULL) OR (NOT (sub_range IS DISTINCT FROM
CASE
    WHEN (sub_count < 20) THEN 'lt20'::text
    WHEN (sub_count < 50) THEN '20_50'::text
    WHEN (sub_count < 100) THEN '50_100'::text
    WHEN (sub_count < 200) THEN '100_200'::text
    ELSE '200plus'::text
END))));
alter table public.profiles add constraint profiles_sub_count_range CHECK (((sub_count IS NULL) OR ((sub_count >= 0) AND (sub_count <= 9999))));
alter table public.profiles add constraint profiles_sub_range_known CHECK (((sub_range IS NULL) OR (sub_range = ANY (ARRAY['lt20'::text, '20_50'::text, '50_100'::text, '100_200'::text, '200plus'::text]))));
alter table public.profiles add constraint profiles_top_screens_valid CHECK (text_list_ok(top_screens, 10, 120));
alter table public.profiles add constraint profiles_wizard_step_known CHECK (((wizard_step IS NULL) OR (wizard_step = ANY (ARRAY['about'::text, 'photo'::text, 'weekends-genre'::text, 'top'::text, 'hate'::text, 'bio'::text, 'more'::text]))));

-- row level security
alter table public.profiles enable row level security;

-- grants (anon, authenticated, service_role, public)
grant delete on table public.profiles to authenticated;
grant delete on table public.profiles to service_role;
grant insert on table public.profiles to service_role;
grant maintain on table public.profiles to authenticated;
grant maintain on table public.profiles to service_role;
grant references on table public.profiles to service_role;
grant select (avatar_path) on table public.profiles to authenticated;
grant select (bio) on table public.profiles to authenticated;
grant select (city) on table public.profiles to authenticated;
grant select (city2) on table public.profiles to authenticated;
grant select (completed_at) on table public.profiles to authenticated;
grant select (created_at) on table public.profiles to authenticated;
grant select (dream_city) on table public.profiles to authenticated;
grant select (drink_other) on table public.profiles to authenticated;
grant select (drinks) on table public.profiles to authenticated;
grant select (emojis) on table public.profiles to authenticated;
grant select (genre_other) on table public.profiles to authenticated;
grant select (genres) on table public.profiles to authenticated;
grant select (hobbies) on table public.profiles to authenticated;
grant select (hobby_other) on table public.profiles to authenticated;
grant select (id) on table public.profiles to authenticated;
grant select (job) on table public.profiles to authenticated;
grant select (lat) on table public.profiles to authenticated;
grant select (lat2) on table public.profiles to authenticated;
grant select (lng) on table public.profiles to authenticated;
grant select (lng2) on table public.profiles to authenticated;
grant select (name) on table public.profiles to authenticated;
grant select (pets) on table public.profiles to authenticated;
grant select (reading_formats) on table public.profiles to authenticated;
grant select (reading_language) on table public.profiles to authenticated;
grant select (sub_count) on table public.profiles to authenticated;
grant select (sub_range) on table public.profiles to authenticated;
grant select (top_screens) on table public.profiles to authenticated;
grant select (updated_at) on table public.profiles to authenticated;
grant select (wizard_step) on table public.profiles to authenticated;
grant select on table public.profiles to service_role;
grant trigger on table public.profiles to service_role;
grant truncate on table public.profiles to service_role;
grant update (avatar_path) on table public.profiles to authenticated;
grant update (bio) on table public.profiles to authenticated;
grant update (birth_date) on table public.profiles to authenticated;
grant update (city) on table public.profiles to authenticated;
grant update (city2) on table public.profiles to authenticated;
grant update (dream_city) on table public.profiles to authenticated;
grant update (drink_other) on table public.profiles to authenticated;
grant update (drinks) on table public.profiles to authenticated;
grant update (emojis) on table public.profiles to authenticated;
grant update (genre_other) on table public.profiles to authenticated;
grant update (genres) on table public.profiles to authenticated;
grant update (hobbies) on table public.profiles to authenticated;
grant update (hobby_other) on table public.profiles to authenticated;
grant update (job) on table public.profiles to authenticated;
grant update (lat) on table public.profiles to authenticated;
grant update (lat2) on table public.profiles to authenticated;
grant update (lng) on table public.profiles to authenticated;
grant update (lng2) on table public.profiles to authenticated;
grant update (name) on table public.profiles to authenticated;
grant update (pets) on table public.profiles to authenticated;
grant update (reading_formats) on table public.profiles to authenticated;
grant update (reading_language) on table public.profiles to authenticated;
grant update (sub_count) on table public.profiles to authenticated;
grant update (sub_range) on table public.profiles to authenticated;
grant update (top_screens) on table public.profiles to authenticated;
grant update (wizard_step) on table public.profiles to authenticated;
grant update on table public.profiles to service_role;
