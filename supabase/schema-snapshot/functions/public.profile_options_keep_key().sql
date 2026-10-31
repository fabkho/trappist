CREATE OR REPLACE FUNCTION public.profile_options_keep_key()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if new.key is distinct from old.key or new.kind is distinct from old.kind then
    raise exception 'option_key_fixed' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$
;
