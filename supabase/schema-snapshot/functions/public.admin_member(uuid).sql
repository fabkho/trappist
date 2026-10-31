CREATE OR REPLACE FUNCTION public.admin_member(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
           'id', a.id, 'email', u.email, 'role', a.role, 'is_host', a.is_host, 'hidden', a.hidden,
           'joined_at', a.created_at, 'terms_accepted_at', a.terms_accepted_at,
           'invite', case when i.id is null then null
                          else jsonb_build_object('id', i.id, 'code', i.code, 'label', i.label) end,
           'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at, 'city', p.city,
           'birth_date', p.birth_date, 'age', public.age_from(p.birth_date),
           'completed', p.completed_at is not null, 'completed_at', p.completed_at,
           'missing', coalesce(to_jsonb(public.profile_missing(a.id)), '[]'::jsonb),
           'weekend_titles', coalesce((select jsonb_agg(public.weekend_name(w.title, w.volume)
                                          order by w.starts_on desc, public.weekend_name(w.title, w.volume))
                                         from public.profile_weekends pw
                                         join public.weekends w on w.id = pw.weekend_id
                                        where pw.profile_id = a.id), '[]'::jsonb),
           'weekends', coalesce((select jsonb_agg(jsonb_build_object(
                                          'id', w.id, 'title', w.title, 'volume', w.volume,
                                          'starts_on', w.starts_on, 'ends_on', w.ends_on,
                                          'is_active', w.is_active)
                                        order by w.starts_on desc, w.title)
                                   from public.profile_weekends pw
                                   join public.weekends w on w.id = pw.weekend_id
                                  where pw.profile_id = a.id), '[]'::jsonb),
           'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
           'top_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                   order by b.position)
                                    from public.books b where b.profile_id = a.id and b.kind = 'top'), '[]'::jsonb),
           'hate_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                    order by b.position)
                                     from public.books b where b.profile_id = a.id and b.kind = 'hate'), '[]'::jsonb),
           'bio', p.bio,
           'sub_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                   order by b.position)
                                    from public.books b where b.profile_id = a.id and b.kind = 'sub'), '[]'::jsonb),
           'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
           'screens', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id,
                                                                    'year', s.year)
                                                  order by s.position)
                                  from public.screens s where s.profile_id = a.id), '[]'::jsonb),
           'reading_language', p.reading_language,
           'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
           'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
           'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
           'job', p.job,
           'instagram', h.instagram, 'goodreads', h.goodreads,
           'reado', h.reado, 'tiktok', h.tiktok, 'fable', h.fable, 'bookie', h.bookie,
           'banned', a.banned_at is not null, 'banned_at', a.banned_at, 'banned_by', a.banned_by,
           'banned_by_name', public.account_label(a.banned_by), 'ban_reason', a.ban_reason,
           'reports', (select count(*)::int from public.reports r where r.reported_id = a.id),
           'open_reports', (select count(*)::int from public.reports r
                             where r.reported_id = a.id and r.resolved_at is null))
         || jsonb_build_object(
           'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
           'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
           'sub_range', p.sub_range, 'sub_count', p.sub_count,
           'dream_city', p.dream_city,
           'recommended_book', (select jsonb_build_object('title', r.title, 'author', r.author, 'note', r.note)
                                  from public.recommended_books r where r.profile_id = a.id),
           'autobuy_authors', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work)
                                                         order by x.position)
                                          from public.autobuy_authors x where x.profile_id = a.id), '[]'::jsonb))
         || jsonb_build_object(
           'connections', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', o.id, 'name', o.name, 'avatar_path', o.avatar_path, 'updated_at', o.updated_at,
                      'since', cp.since,
                      'volumes', o.volumes,
                      'shared_volumes', coalesce((select jsonb_agg(v order by v)
                                                    from jsonb_array_elements(o.volumes) v
                                                   where v in (select jsonb_array_elements(mine.volumes))), '[]'::jsonb),
                      'weekends', o.weekends,
                      'shared_weekends', coalesce((select jsonb_agg(v order by v)
                                                     from jsonb_array_elements(o.weekends) v
                                                    where v in (select jsonb_array_elements(mine.weekends))), '[]'::jsonb))
                    order by cp.since desc, o.name)
               from public.admin_connection_pairs() cp
               cross join lateral (
                 select p2.id, p2.name, p2.avatar_path, p2.updated_at,
                        coalesce((select jsonb_agg(w.volume order by w.volume)
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = p2.id), '[]'::jsonb) as volumes,
                        coalesce((select jsonb_agg(public.weekend_name(w.title, w.volume)
                                                   order by w.volume nulls last, public.weekend_name(w.title, w.volume))
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = p2.id), '[]'::jsonb) as weekends
                   from public.profiles p2 where p2.id = cp.other_id) o
               cross join lateral (
                 select coalesce((select jsonb_agg(w.volume order by w.volume)
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = a.id), '[]'::jsonb) as volumes,
                        coalesce((select jsonb_agg(public.weekend_name(w.title, w.volume)
                                                   order by w.volume nulls last, public.weekend_name(w.title, w.volume))
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = a.id), '[]'::jsonb) as weekends) mine
              where cp.member_id = a.id), '[]'::jsonb))
    into v_result
    from public.accounts a
    join auth.users u on u.id = a.id
    left join public.profiles p on p.id = a.id
    left join public.invite_codes i on i.id = a.invite_code_id
    left join public.profile_handles h on h.profile_id = a.id
   where a.id = p_id;

  if v_result is null then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$function$
;
