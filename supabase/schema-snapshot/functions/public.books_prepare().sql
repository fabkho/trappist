CREATE OR REPLACE FUNCTION public.books_prepare()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  new.title  := btrim(coalesce(new.title, ''));
  new.author := nullif(btrim(new.author), '');
  return new;
end;
$function$
;
