CREATE OR REPLACE FUNCTION public.profiles_options_known()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  old_genres  text[];
  old_drinks  text[];
  old_hobbies text[];
begin
  if tg_op = 'UPDATE' then
    old_genres := old.genres;
    old_drinks := old.drinks;
    old_hobbies := old.hobbies;
  end if;
  if not public.profile_option_keys_ok('genre', new.genres, old_genres) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_genres_known"'
      using errcode = 'check_violation', constraint = 'profiles_genres_known';
  end if;
  if not public.profile_option_keys_ok('drink', new.drinks, old_drinks) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_drinks_known"'
      using errcode = 'check_violation', constraint = 'profiles_drinks_known';
  end if;
  if not public.profile_option_keys_ok('hobby', new.hobbies, old_hobbies) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_hobbies_known"'
      using errcode = 'check_violation', constraint = 'profiles_hobbies_known';
  end if;
  return new;
end;
$function$
;
