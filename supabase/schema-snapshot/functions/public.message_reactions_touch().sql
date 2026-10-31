CREATE OR REPLACE FUNCTION public.message_reactions_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  new.created_at := now();
  return new;
end;
$function$
;
