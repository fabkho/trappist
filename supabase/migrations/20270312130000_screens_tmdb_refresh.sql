-- TMDB's terms allow no cache of its data older than six months (api-terms-of-use, 1.C): the titles, years and
-- posters of the screens rows that came from TMDB are looked at again in time.
--
--   screens.tmdb_checked_at   when the TMDB data of the row was fetched (null for a typed title). set_screens()
--                             keeps the date of an entry she keeps, a newly picked one starts now.
--   screens_to_refresh()      the entries (kind + id) not checked for p_days days, for the Edge Function
--                             `screens` (`{refresh}`: the operator's call, README "Serien & Filme (TMDB)").
--   refresh_screen_tmdb()     the entry as TMDB has it now (title, year, poster) for every row that holds it.
--   forget_screen_tmdb()      TMDB no longer has it: the rows lose kind, id, year and poster and stay as titles.

alter table public.screens add column tmdb_checked_at timestamptz;
alter table public.screens
  add constraint screens_checked_with_tmdb check ((tmdb_id is null) = (tmdb_checked_at is null));

comment on column public.screens.tmdb_checked_at is
  'When the TMDB data of the row (title, year, poster) was fetched: TMDB''s terms allow no cache older than six months, '
  'so the refresh asks again after 150 days. Null exactly for a title without a TMDB entry.';

-- As in 20270312120000_screens_tmdb.sql, and each row with a TMDB entry carries the date of its data.
create or replace function public.set_screens(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_known jsonb;
  v_keys text[];
  v_current text[];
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

  select coalesce(array_agg(public.screen_identity(s.title, s.kind, s.tmdb_id) order by s.position), '{}'::text[])
    into v_current
    from public.screens s where s.profile_id = v_uid;

  -- None, or three to ten: one or two is refused, unless it is the list she has (a list kept from before
  -- stays as it is while she edits something else).
  if coalesce(cardinality(v_keys), 0) between 1 and 2 and v_keys is distinct from v_current then
    raise exception 'screens_min_three' using errcode = 'check_violation';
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
$$;

comment on function public.set_screens(jsonb) is
  'Replaces the caller''s Serien & Filme with p_items, a JSON array of up to ten {title, kind?, tmdb_id?, year?, '
  'poster?} in display order (kind and tmdb_id together or not at all; poster: a path in the bucket `covers`, '
  'without one the poster she already has for that entry stays). None, or three to ten: one or two raises '
  'screens_min_three, unless it is the list she has. The same entry or title twice raises screens_duplicate, more '
  'than ten screens_too_many. Atomic: on any error the old list stays. Also refreshes the profiles.top_screens mirror; '
  'an entry from TMDB keeps its tmdb_checked_at when she keeps it, a newly picked one starts now.';

-- As in 20270312120000_screens_tmdb.sql, and the row's clock starts.
create or replace function public.attach_screen_tmdb(
  p_title text, p_kind text, p_tmdb_id integer, p_year integer, p_name text, p_poster text)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_count integer;
begin
  update public.screens s
     set kind = p_kind, tmdb_id = p_tmdb_id, year = p_year, title = left(coalesce(nullif(btrim(p_name), ''), s.title), 120),
         poster = coalesce(p_poster, s.poster), tmdb_checked_at = now()
   where s.tmdb_id is null
     and public.screen_key(s.title) = public.screen_key(p_title)
     and not exists (select 1 from public.screens o
                      where o.profile_id = s.profile_id and o.id <> s.id and o.tmdb_id = p_tmdb_id and o.kind = p_kind)
     and not exists (select 1 from public.screens o
                      where o.profile_id = s.profile_id and o.id <> s.id
                        and public.screen_key(o.title) = public.screen_key(coalesce(nullif(btrim(p_name), ''), s.title)));
  get diagnostics v_count = row_count;
  perform public.screens_refresh_mirror(x.profile_id)
     from (select distinct profile_id from public.screens where tmdb_id = p_tmdb_id and kind = p_kind) x;
  return v_count;
end;
$$;


-- As in 20270312120000_screens_tmdb.sql: a title she keeps also keeps the date of its TMDB data.
create or replace function public.profiles_screens_from_legacy()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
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
$$;

-- ------------------------------------------------------ for the function

create or replace function public.screens_to_refresh(p_limit integer, p_days integer default 150)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('kind', x.kind, 'tmdb_id', x.tmdb_id) order by x.checked)
        from (select s.kind, s.tmdb_id, min(s.tmdb_checked_at) as checked
                from public.screens s
               where s.tmdb_id is not null and s.tmdb_checked_at < now() - make_interval(days => p_days)
               group by s.kind, s.tmdb_id
               order by min(s.tmdb_checked_at)
               limit greatest(p_limit, 0)) x), '[]'::jsonb),
    'total', (select count(*) from (select 1 from public.screens s
                                     where s.tmdb_id is not null and s.tmdb_checked_at < now() - make_interval(days => p_days)
                                     group by s.kind, s.tmdb_id) d));
$$;

create or replace function public.refresh_screen_tmdb(
  p_kind text, p_tmdb_id integer, p_title text, p_year integer, p_poster text)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_count integer;
begin
  update public.screens s
     set title = case when nullif(btrim(p_title), '') is not null
                       and not exists (select 1 from public.screens o
                                        where o.profile_id = s.profile_id and o.id <> s.id
                                          and public.screen_key(o.title) = public.screen_key(p_title))
                      then left(btrim(p_title), 120) else s.title end,
         year = p_year, poster = coalesce(p_poster, s.poster), tmdb_checked_at = now()
   where s.kind = p_kind and s.tmdb_id = p_tmdb_id;
  get diagnostics v_count = row_count;
  perform public.screens_refresh_mirror(x.profile_id)
     from (select distinct profile_id from public.screens where kind = p_kind and tmdb_id = p_tmdb_id) x;
  return v_count;
end;
$$;

create or replace function public.forget_screen_tmdb(p_kind text, p_tmdb_id integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_count integer;
begin
  update public.screens
     set kind = null, tmdb_id = null, year = null, poster = null, tmdb_checked_at = null
   where kind = p_kind and tmdb_id = p_tmdb_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.screens_to_refresh(integer, integer) from public, anon, authenticated;
revoke all on function public.refresh_screen_tmdb(text, integer, text, integer, text) from public, anon, authenticated;
revoke all on function public.forget_screen_tmdb(text, integer) from public, anon, authenticated;
grant execute on function public.screens_to_refresh(integer, integer) to service_role;
grant execute on function public.refresh_screen_tmdb(text, integer, text, integer, text) to service_role;
grant execute on function public.forget_screen_tmdb(text, integer) to service_role;

comment on function public.screens_to_refresh(integer, integer) is 'Service role: the TMDB entries (kind, id) whose data was last fetched more than p_days days ago, oldest first (at most p_limit), and how many there are.';
comment on function public.refresh_screen_tmdb(text, integer, text, integer, text) is 'Service role: the entry as TMDB has it now (title, year, poster path) for every row that holds it; the check date starts again.';
comment on function public.forget_screen_tmdb(text, integer) is 'Service role: TMDB no longer has the entry: its rows lose their TMDB data and stay typed titles.';
