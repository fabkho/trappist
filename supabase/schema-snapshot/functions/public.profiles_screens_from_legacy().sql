CREATE OR REPLACE FUNCTION public.profiles_screens_from_legacy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_known jsonb;
begin
  if coalesce(current_setting('trappist.screens_sync', true), '') = 'on' then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id,
                                               'year', s.year, 'poster', s.poster, 'checked', s.tmdb_checked_at)), '[]'::jsonb)
    into v_known
    from public.screens s where s.profile_id = new.id;
  delete from public.screens where profile_id = new.id;
  insert into public.screens (profile_id, position, title, kind, tmdb_id, year, poster, tmdb_checked_at)
  select new.id, t.ord::smallint, t.title, k.kind, k.tmdb_id, k.year,
         coalesce(k.poster, (select sp.cover from public.screen_posters sp where sp.title_key = public.screen_key(t.title))),
         k.checked
    from unnest(coalesce(new.top_screens, '{}'::text[])) with ordinality as t(title, ord)
    left join lateral (
      select kk.kind, kk.tmdb_id, kk.year, kk.poster, kk.checked
        from jsonb_to_recordset(v_known) as kk(title text, kind text, tmdb_id integer, year smallint, poster text, checked timestamptz)
       where public.screen_key(kk.title) = public.screen_key(t.title)
       limit 1) k on true;
  return null;
end;
$function$
;
