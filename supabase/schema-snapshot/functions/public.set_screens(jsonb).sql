CREATE OR REPLACE FUNCTION public.set_screens(p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_known jsonb;
  v_keys text[];
  v_titles text[];
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object') then
    raise exception 'screens_items_invalid' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 10 then
    raise exception 'screens_too_many' using errcode = 'check_violation';
  end if;

  select array_agg(public.screen_identity(btrim(coalesce(t.item ->> 'title', '')), nullif(t.item ->> 'kind', ''),
                                          nullif(t.item ->> 'tmdb_id', '')::integer) order by t.ord),
         array_agg(public.screen_key(t.item ->> 'title') order by t.ord)
    into v_keys, v_titles
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  -- The same entry, or the same title, twice.
  if (select count(distinct k) from unnest(v_keys) k) <> coalesce(cardinality(v_keys), 0)
     or (select count(distinct k) from unnest(v_titles) k) <> coalesce(cardinality(v_titles), 0) then
    raise exception 'screens_duplicate' using errcode = 'check_violation';
  end if;

  -- The posters she has, before the list is replaced.
  select coalesce(jsonb_agg(jsonb_build_object('key', public.screen_identity(s.title, s.kind, s.tmdb_id),
                                               'poster', s.poster, 'checked', s.tmdb_checked_at)), '[]'::jsonb)
    into v_known
    from public.screens s where s.profile_id = v_uid;

  delete from public.screens where profile_id = v_uid;

  insert into public.screens (profile_id, position, title, kind, tmdb_id, year, poster, tmdb_checked_at)
  select v_uid, t.ord::smallint, btrim(coalesce(t.item ->> 'title', '')),
         nullif(t.item ->> 'kind', ''), nullif(t.item ->> 'tmdb_id', '')::integer, nullif(t.item ->> 'year', '')::smallint,
         coalesce(
           nullif(t.item ->> 'poster', ''),
           (select k.poster
              from jsonb_to_recordset(v_known) as k(key text, poster text)
             where k.key = public.screen_identity(btrim(coalesce(t.item ->> 'title', '')), nullif(t.item ->> 'kind', ''),
                                                  nullif(t.item ->> 'tmdb_id', '')::integer)
               and k.poster is not null
             limit 1)),
         -- The clock of TMDB's six months: an entry she keeps keeps its date, a newly picked one starts now.
         case when nullif(t.item ->> 'tmdb_id', '') is null then null
              else coalesce(
                (select k.checked
                   from jsonb_to_recordset(v_known) as k(key text, checked timestamptz)
                  where k.key = public.screen_identity(btrim(coalesce(t.item ->> 'title', '')), nullif(t.item ->> 'kind', ''),
                                                       nullif(t.item ->> 'tmdb_id', '')::integer)
                  limit 1), now()) end
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  perform public.screens_refresh_mirror(v_uid);
end;
$function$
;
