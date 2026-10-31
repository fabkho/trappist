CREATE OR REPLACE FUNCTION public.matching_sides()
 RETURNS SETOF matching_side
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with bk as materialized (select * from public.matching_canon()),
  -- A title with a TMDB entry is the same title for two members by its id, kind included (a film and a series
  -- of one name are two). One she typed (no id) is by its folded title; if somebody has the title with an id,
  -- hers is that entry too (the most common one when titles collide), so a typed „Dark“ meets a picked one.
  sf as materialized (
    select s.profile_id, s.position, s.title, s.kind, s.tmdb_id, public.matching_fold(s.title) as f
      from public.screens s),
  st as materialized (
    select distinct on (g.f) g.f, 'tmdb:' || g.kind || ':' || g.tmdb_id as k
      from (select x.f, x.kind, x.tmdb_id, count(*) as n
              from sf x where x.tmdb_id is not null
             group by x.f, x.kind, x.tmdb_id) g
     order by g.f, g.n desc, g.kind, g.tmdb_id),
  sk as materialized (
    select s.profile_id, s.position, s.title,
           case when s.tmdb_id is not null then 'tmdb:' || s.kind || ':' || s.tmdb_id
                else coalesce(t.k, s.f) end as k
      from sf s
      left join st t on s.tmdb_id is null and t.f = s.f),
  -- The authors: the name folded once per row (matching_author_key is the costly call), then the identity. Two
  -- entries are one author when their folded names are equal: the Open Library key only joins spellings (every
  -- entry with one key reads as the name most of them carry), because Open Library has several records for one
  -- popular author and the search hands out whichever it ranks first, so two members who both picked „Colleen
  -- Hoover“ need not hold the same key.
  ab0 as materialized (
    select x.profile_id, x.position, x.name, x.ol_key, public.matching_author_key(x.name) as a
      from public.autobuy_authors x),
  abkey as materialized (
    select g.ol_key, (array_agg(g.a order by g.n desc, g.a))[1] as a
      from (select ol_key, a, count(*) as n from ab0 where ol_key is not null and a is not null group by ol_key, a) g
     group by g.ol_key),
  ab as materialized (
    select x.profile_id, x.position, x.name, x.a, x.ol_key is not null as picked, 'n:' || coalesce(c.a, x.a) as k
      from ab0 x left join abkey c on c.ol_key = x.ol_key
     where x.a is not null)
  select p.id, p.city, p.lat, p.lng,
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title, 'author', b.author, 'a', b.a)
                                    order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'top'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title) order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'hate'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title) order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'sub'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'volume', w.volume)
                                    order by w.starts_on desc, w.title)
                     from public.profile_weekends pw join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '[]'),
         public.matching_keys(p.genres, p.genre_other), p.genre_other,
         public.matching_keys(p.hobbies, p.hobby_other), p.hobby_other,
         public.matching_keys(p.drinks, p.drink_other), p.drink_other,
         coalesce((select jsonb_agg(jsonb_build_object('k', sc.k, 'title', sc.title) order by sc.position)
                     from sk sc where sc.profile_id = p.id), '[]'),
         coalesce(p.emojis, '{}'),
         p.reading_language,
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'a', b.a, 'name', b.name, 'ol', b.picked) order by b.position)
                     from ab b where b.profile_id = p.id), '[]'),
         p.city2, p.lat2, p.lng2
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.completed_at is not null
     and a.banned_at is null
     and not a.hidden;
$function$
;
