-- Drinks and hobbies without an upper bound: a profile may pick every drink
-- and every hobby. The lower bound (at least one when set), distinctness and
-- the known-key rules stay. Only the cardinality ceilings go (1-3 drinks, 1-5
-- hobbies); the constraint names stay, so the app keeps its sentences.

alter table public.profiles
  drop constraint profiles_drinks_count,
  drop constraint profiles_hobbies_count,
  add constraint profiles_drinks_count check (drinks is null or cardinality(drinks) >= 1),
  add constraint profiles_hobbies_count check (hobbies is null or cardinality(hobbies) >= 1);

comment on column public.profiles.drinks is
  'Drink der Wahl: one or more distinct keys of profile_options (kind drink) or andere; drink_other is her own '
  'word for andere. Null until she has chosen.';
comment on column public.profiles.hobbies is
  'Hobbys: one or more distinct keys of profile_options (kind hobby) or andere; hobby_other is her own word for '
  'andere. Null until she has chosen.';
