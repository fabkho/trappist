CREATE OR REPLACE FUNCTION public.profiles_keep_minimum()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if old.completed_at is not null and new.completed_at is not null
     and (new.name is null or new.birth_date is null or new.city is null) then
    raise exception 'profile_field_required' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$
;
