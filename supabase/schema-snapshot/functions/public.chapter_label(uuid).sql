CREATE OR REPLACE FUNCTION public.chapter_label(p_chapter uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when c.kind = 'end' then 'Das ganze Buch'
              -- Blanks and line breaks of a title are one blank: it cannot start a line of its own in the excerpt.
              else left(btrim(regexp_replace(c.title, '\s+', ' ', 'g')), 60) end
    from public.buddy_read_chapters c
   where c.id = p_chapter;
$function$
;
