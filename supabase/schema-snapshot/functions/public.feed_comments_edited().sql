CREATE OR REPLACE FUNCTION public.feed_comments_edited()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  new.edited_at := now();
  return new;
end;
$function$
;
