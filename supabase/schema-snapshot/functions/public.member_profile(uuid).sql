CREATE OR REPLACE FUNCTION public.member_profile(p_id uuid)
 RETURNS TABLE(id uuid, name text, age integer, city text, city2 text, avatar_path text, updated_at timestamp with time zone, weekend_volumes integer[], genres text[], genre_other text, top_books jsonb, hate_books jsonb, bio text, is_host boolean, sub_books jsonb, top_screens text[], reading_language text, drinks text[], drink_other text, emojis text[], hobbies text[], hobby_other text, top_screen_covers text[], job text, birthday text, screens jsonb, reading_formats text[], pets text[], sub_range text, sub_count integer, autobuy_authors jsonb, weekends jsonb, dream_city text, recommended_book jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.city2, p.avatar_path, p.updated_at,
         coalesce((select array_agg(w.volume order by w.volume) filter (where w.volume is not null)
                     from public.profile_weekends pw
                     join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '{}'::integer[]),
         coalesce(p.genres, '{}'::text[]),
         p.genre_other,
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'top'), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'hate'), '[]'::jsonb),
         p.bio,
         coalesce((select a.is_host from public.accounts a where a.id = p.id), false),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'sub'), '[]'::jsonb),
         coalesce(p.top_screens, '{}'::text[]),
         p.reading_language,
         coalesce(p.drinks, '{}'::text[]),
         p.drink_other,
         coalesce(p.emojis, '{}'::text[]),
         coalesce(p.hobbies, '{}'::text[]),
         p.hobby_other,
         coalesce((select array_agg(s.poster order by s.position) from public.screens s where s.profile_id = p.id), '{}'::text[]),
         p.job,
         to_char(p.birth_date, 'MM-DD'),
         coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id,
                                                       'year', s.year, 'poster', s.poster) order by s.position)
                     from public.screens s where s.profile_id = p.id), '[]'::jsonb),
         coalesce(p.reading_formats, '{}'::text[]),
         coalesce(p.pets, '{}'::text[]),
         p.sub_range,
         p.sub_count,
         coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work)
                                    order by x.position)
                     from public.autobuy_authors x where x.profile_id = p.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'volume', w.volume,
                                                       'starts_on', w.starts_on)
                                    order by w.volume nulls last, public.weekend_name(w.title, w.volume))
                     from public.profile_weekends pw
                     join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '[]'::jsonb),
         p.dream_city,
         (select jsonb_build_object('title', r.title, 'author', r.author, 'cover', r.cover, 'isbn', r.isbn,
                                    'blurb', r.blurb, 'note', r.note)
            from public.recommended_books r where r.profile_id = p.id)
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$function$
;
