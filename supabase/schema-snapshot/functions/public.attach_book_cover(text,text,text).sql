CREATE OR REPLACE FUNCTION public.attach_book_cover(p_title text, p_author text, p_cover text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_count integer;
begin
  update public.books
     set cover = p_cover
   where cover is null
     and title = btrim(p_title)
     and author is not distinct from nullif(btrim(p_author), '');
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$
;
