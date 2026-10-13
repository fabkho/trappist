-- The Orga sees who is connected with whom (r10-orga-connections, variant a; docs/plans/orga-connections.md).
--
--  1. admin_connection_pairs(): every accepted connection, once per side (member_id, other_id, since), neither
--     account banned. Pending, declined and withdrawn rows never show (a decline is never revealed, not even
--     to the Orga). Callable only from the other admin_* functions; never message data.
--  2. admin_members(): + connection_count, and the filters `alone` (no connection) and `single` (exactly one),
--     both for completed profiles only (a member still in the wizard cannot connect).
--  3. admin_member(): + connections [{id, name, avatar_path, updated_at, since, volumes, shared_volumes}].
-- Rebuilt from their latest definitions (20261229120000 and 20270318120000). No table, no grant on
-- `connections`, nothing new stored: export_my_data() stays as it is.

create or replace function public.admin_connection_pairs()
returns table (member_id uuid, other_id uuid, since timestamptz)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select s.member_id, s.other_id, s.since
    from (
      select c.requester_id as member_id, c.addressee_id as other_id, coalesce(c.responded_at, c.created_at) as since
        from public.connections c where c.status = 'accepted'
      union all
      select c.addressee_id, c.requester_id, coalesce(c.responded_at, c.created_at)
        from public.connections c where c.status = 'accepted'
    ) s
    join public.accounts am on am.id = s.member_id and am.banned_at is null
    join public.accounts ao on ao.id = s.other_id and ao.banned_at is null;
$$;

comment on function public.admin_connection_pairs() is
  'Accepted connections, one row per side (member_id, other_id, since), both accounts not banned. For the admin_* '
  'functions only; pending and declined requests and every message stay out of it.';

revoke all on function public.admin_connection_pairs() from public, anon, authenticated;

-- ---------------------------------------------------------------- admin_members

drop function public.admin_members(text, text);

create function public.admin_members(p_search text default null, p_filter text default 'all')
returns table (
  id               uuid,
  name             text,
  email            text,
  avatar_path      text,
  updated_at       timestamptz,
  city             text,
  role             text,
  is_host          boolean,
  completed        boolean,
  banned           boolean,
  joined_at        timestamptz,
  hidden           boolean,
  connection_count integer
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_filter text := coalesce(p_filter, 'all');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_admin();
  if v_filter not in ('all', 'incomplete', 'admin', 'banned', 'alone', 'single') then
    raise exception 'admin_filter_invalid' using errcode = 'check_violation';
  end if;

  return query
    select m.id, m.name, m.email, m.avatar_path, m.updated_at, m.city, m.role, m.is_host, m.completed,
           m.banned, m.joined_at, m.hidden, m.connection_count
      from (
        select a.id, p.name, u.email::text as email, p.avatar_path, p.updated_at, p.city, a.role::text as role,
               a.is_host, p.completed_at is not null as completed, a.banned_at is not null as banned,
               a.created_at as joined_at, a.hidden,
               (select count(*)::int from public.admin_connection_pairs() cp where cp.member_id = a.id) as connection_count
          from public.accounts a
          join auth.users u on u.id = a.id
          left join public.profiles p on p.id = a.id
         where (v_search is null
                or p.name ilike '%' || v_search || '%'
                or u.email ilike '%' || v_search || '%'
                or p.city ilike '%' || v_search || '%')
           and case v_filter
                 when 'all' then a.banned_at is null
                 -- Members still in the wizard; an admin who never fills in a
                 -- profile (the owner's account) is not one of them.
                 when 'incomplete' then a.banned_at is null and p.completed_at is null and a.role = 'member'
                 when 'admin' then a.banned_at is null and a.role = 'admin'
                 when 'banned' then a.banned_at is not null
                 else a.banned_at is null and p.completed_at is not null
               end
      ) m
     where case v_filter
             when 'alone' then m.connection_count = 0
             when 'single' then m.connection_count = 1
             else true
           end
     order by m.name nulls last, m.email, m.id;
end;
$$;

comment on function public.admin_members(text, text) is
  'The member list: p_filter all (not banned) | incomplete (members, not admins, still in the wizard) | '
  'admin | banned | alone (completed, no connection) | single (completed, exactly one), p_search matched in name, '
  'address and city. id, name, email, avatar_path (+ updated_at), city, role, is_host, completed, banned, '
  'joined_at, hidden (an admin who hid her profile from members), connection_count (accepted connections); by '
  'name. Raises admin_filter_invalid, admin_only.';

revoke all on function public.admin_members(text, text) from public, anon;
grant execute on function public.admin_members(text, text) to authenticated;

-- ----------------------------------------------------------------- admin_member

-- As in 20270318120000_profile_fields_autobuy_authors.sql, plus her connections.
create or replace function public.admin_member(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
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
           'weekend_titles', coalesce((select jsonb_agg(w.title order by w.starts_on desc, w.title)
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
                                                   where v in (select jsonb_array_elements(mine.volumes))), '[]'::jsonb))
                    order by cp.since desc, o.name)
               from public.admin_connection_pairs() cp
               cross join lateral (
                 select p2.id, p2.name, p2.avatar_path, p2.updated_at,
                        coalesce((select jsonb_agg(w.volume order by w.volume)
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = p2.id), '[]'::jsonb) as volumes
                   from public.profiles p2 where p2.id = cp.other_id) o
               cross join lateral (
                 select coalesce((select jsonb_agg(w.volume order by w.volume)
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = a.id), '[]'::jsonb) as volumes) mine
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
$$;

comment on function public.admin_member(uuid) is
  'One member for the organizer: account (email, role, is_host, hidden, joined_at, consent, invite {id, code, '
  'label}), profile (name, photo, city, birth_date, age, weekend_titles, weekends [{id, title, starts_on, '
  'ends_on, is_active, volume}], genres, books, bio, job; "Mehr über dich": sub_books, screens (title, kind, tmdb_id, year) and top_screens, reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other), reading_formats, pets, sub_range, sub_count, autobuy_authors, instagram, goodreads, reado, tiktok, fable, bookie; completed, '
  'missing keys), ban (banned, banned_at, banned_by + name, ban_reason), reports about her (all, open), connections '
  '[{id, name, avatar_path, updated_at, since, volumes, shared_volumes}] (accepted, newest first). Never her '
  'chats, never her phone. Raises admin_member_unavailable, admin_only.';
