CREATE OR REPLACE FUNCTION public.covers_todo(p_limit integer, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select jsonb_build_object(
    'books', coalesce((
      select jsonb_agg(jsonb_build_object('title', d.title, 'author', d.author) order by d.title, d.author)
        from (select distinct b.title, b.author
                from public.books b
               where b.cover is null
               order by b.title, b.author
               limit greatest(p_limit, 0) offset greatest(p_offset, 0)) d), '[]'::jsonb),
    'books_total', (select count(*) from (select distinct b.title, b.author from public.books b where b.cover is null) d),
    'screens', coalesce((
      select jsonb_agg(x.title order by x.title)
        from (select s.title
                from (select distinct on (public.screen_key(u.title)) u.title
                        from public.profiles p
                        cross join lateral unnest(p.top_screens) as u(title)
                       order by public.screen_key(u.title)) s
               where cardinality(public.screens_to_look_up(array[s.title])) > 0
               order by s.title
               limit greatest(p_limit, 0)) x), '[]'::jsonb));
$function$
;
