-- Her external links: StoryGraph goes (prod: nobody uses it), Fable and Bookie come.
--
--   * profile_handles loses storygraph (and normalise_storygraph with it), gains
--     fable and bookie;
--   * Fable (https://fable.co) has no user names: a public profile lives at
--     https://fable.co/fabler/<slug>, the slug being the display name plus a
--     numeric id ("nela-138806641854"; the profile links members share on
--     r/FableApp, sometimes with a ?referralID=… that is dropped here). So she
--     pastes the link (or the slug) and the database keeps the bare lower-case
--     slug, as it keeps a name of the other platforms. `normalise_fable`.
--   * Bookie (https://www.bookie.de) shows no public profile page we could find
--     (the web site is a landing page, the profiles live in the app), so there is
--     no pattern to build a link from: she pastes a link and the database keeps it
--     when it leads to bookie.de (https:// added, fragment cut, at most 200
--     characters). `normalise_bookie`.
--
-- set_handles takes (instagram, goodreads, reado, tiktok, fable, bookie) and
-- member_handles returns the same six; admin_member and export_my_data are
-- rebuilt on their latest definition (20270312120000_screens_tmdb.sql) with the
-- new keys. Nothing else about the handles changes.

-- ------------------------------------------------------------ the columns

alter table public.profile_handles drop constraint profile_handles_something;
alter table public.profile_handles drop constraint profile_handles_storygraph_shape;
alter table public.profile_handles drop column storygraph;

alter table public.profile_handles
  add column fable  text,
  add column bookie text;

delete from public.profile_handles
 where instagram is null and goodreads is null and reado is null and tiktok is null;

alter table public.profile_handles
  add constraint profile_handles_fable_shape check (fable is null or fable ~ '^[a-z0-9_-]{1,70}-[0-9]{6,20}$'),
  add constraint profile_handles_bookie_shape check (
    bookie is null or (char_length(bookie) <= 200 and bookie ~* '^https://([a-z0-9-]+\.)*bookie\.de/[^/?#[:space:]]\S*$')),
  add constraint profile_handles_something check (
    instagram is not null or goodreads is not null or reado is not null or tiktok is not null
    or fable is not null or bookie is not null);

comment on table public.profile_handles is
  'Her external links: Instagram, TikTok and READO as a bare name (normalised by normalise_*), Fable as the bare '
  'slug of her fable.co/fabler/<slug> profile, Goodreads and Bookie as the link to her profile (Goodreads as given, '
  'trimmed, goodreads_problem(), a legacy name stays as it was; Bookie normalise_bookie()). Shown only to members '
  'she is connected with (member_handles) and to the Orga (admin_member); never on the map, never in '
  'member_profile(). No grant: written by set_handles(), read through member_handles().';

-- ------------------------------------------------------------ the normalisers

drop function public.normalise_storygraph(text);

-- Fable: "https://fable.co/fabler/nela-138806641854?referralID=x" and "nela-138806641854" become
-- "nela-138806641854"; null when it is no profile slug (a name and a number of at least six digits).
create or replace function public.normalise_fable(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v text := lower(btrim(coalesce(p_input, '')));
begin
  v := regexp_replace(v, '^(https?://)?(www\.)?fable\.co/fabler/', '');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  if v !~ '^[a-z0-9_-]{1,70}-[0-9]{6,20}$' then
    return null;
  end if;
  return v;
end;
$$;

comment on function public.normalise_fable(text) is
  'A Fable profile as pasted (https://fable.co/fabler/<slug>, with or without the query) or as the bare slug, as the '
  'lower-case slug, or null when it is not one: a name and a number of 6 to 20 digits after a "-". '
  'web/app/data/more.ts mirrors it.';

-- Bookie: a link to a page of bookie.de (any subdomain, a path after the host); https:// is added, a fragment cut.
-- Null when it leads elsewhere, names no page or is longer than 200.
create or replace function public.normalise_bookie(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v text := btrim(coalesce(p_input, ''));
begin
  v := regexp_replace(v, '#.*$', '');
  v := regexp_replace(v, '^(https?://)?', 'https://', 'i');
  if char_length(v) > 200 or v !~* '^https://([a-z0-9-]+\.)*bookie\.de/[^/?#[:space:]]\S*$' then
    return null;
  end if;
  return v;
end;
$$;

comment on function public.normalise_bookie(text) is
  'A Bookie profile link as pasted, with https://, or null when it does not lead to a page of bookie.de (or is '
  'longer than 200). web/app/data/more.ts mirrors it.';

revoke all on function public.normalise_fable(text), public.normalise_bookie(text) from public, anon;
grant execute on function public.normalise_fable(text), public.normalise_bookie(text) to authenticated, service_role;

-- ------------------------------------------------------------ set_handles, member_handles

drop function public.set_handles(text, text, text, text, text);

create function public.set_handles(
  p_instagram  text,
  p_goodreads  text,
  p_reado      text default null,
  p_tiktok     text default null,
  p_fable      text default null,
  p_bookie     text default null)
returns table (instagram text, goodreads text, reado text, tiktok text, fable text, bookie text)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_instagram  text;
  v_goodreads  text := nullif(btrim(coalesce(p_goodreads, '')), '');
  v_reado      text;
  v_tiktok     text;
  v_fable      text;
  v_bookie     text;
  v_problem text;
begin
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if nullif(btrim(coalesce(p_instagram, '')), '') is not null then
    v_instagram := public.normalise_instagram(p_instagram);
    if v_instagram is null then
      raise exception 'instagram_invalid' using errcode = 'check_violation';
    end if;
  end if;
  v_problem := public.goodreads_problem(v_goodreads);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = 'check_violation';
  end if;
  if nullif(btrim(coalesce(p_reado, '')), '') is not null then
    v_reado := public.normalise_reado(p_reado);
    if v_reado is null then
      raise exception 'reado_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_tiktok, '')), '') is not null then
    v_tiktok := public.normalise_tiktok(p_tiktok);
    if v_tiktok is null then
      raise exception 'tiktok_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_fable, '')), '') is not null then
    v_fable := public.normalise_fable(p_fable);
    if v_fable is null then
      raise exception 'fable_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_bookie, '')), '') is not null then
    v_bookie := public.normalise_bookie(p_bookie);
    if v_bookie is null then
      raise exception 'bookie_invalid' using errcode = 'check_violation';
    end if;
  end if;

  if v_instagram is null and v_goodreads is null and v_reado is null and v_tiktok is null
     and v_fable is null and v_bookie is null then
    delete from public.profile_handles h where h.profile_id = v_uid;
  else
    insert into public.profile_handles as h (profile_id, instagram, goodreads, reado, tiktok, fable, bookie)
    values (v_uid, v_instagram, v_goodreads, v_reado, v_tiktok, v_fable, v_bookie)
    on conflict (profile_id) do update
      set instagram = excluded.instagram, goodreads = excluded.goodreads, reado = excluded.reado,
          tiktok = excluded.tiktok, fable = excluded.fable, bookie = excluded.bookie, updated_at = now();
  end if;

  instagram := v_instagram;
  goodreads := v_goodreads;
  reado := v_reado;
  tiktok := v_tiktok;
  fable := v_fable;
  bookie := v_bookie;
  return next;
end;
$$;

comment on function public.set_handles(text, text, text, text, text, text) is
  'Stores (all blank: removes) the caller''s six external links and returns them as stored: Instagram, READO and '
  'TikTok as the bare name (normalise_*), Fable as the bare slug of her profile, Goodreads and Bookie as the link to '
  'her profile (Goodreads trimmed, as given, goodreads_problem(); Bookie normalise_bookie()). The last four default '
  'to null (not given). Raises not_signed_in, instagram_invalid, goodreads_too_long, goodreads_link_invalid, '
  'reado_invalid, tiktok_invalid, fable_invalid, bookie_invalid.';

revoke all on function public.set_handles(text, text, text, text, text, text) from public, anon;
grant execute on function public.set_handles(text, text, text, text, text, text) to authenticated;

drop function public.member_handles(uuid);

create function public.member_handles(p_id uuid)
returns table (instagram text, goodreads text, reado text, tiktok text, fable text, bookie text)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select h.instagram, h.goodreads, h.reado, h.tiktok, h.fable, h.bookie
    from public.profile_handles h
   where h.profile_id = p_id
     and auth.uid() is not null
     and (p_id = auth.uid()
          or (exists (select 1 from public.connections c
                       where c.status = 'accepted'
                         and ((c.requester_id = auth.uid() and c.addressee_id = p_id)
                              or (c.requester_id = p_id and c.addressee_id = auth.uid())))
              and public.visible_between(auth.uid(), p_id)
              and public.visible_between(p_id, auth.uid())));
$$;

comment on function public.member_handles(uuid) is
  'The six external links (Instagram, Goodreads, READO, TikTok, Fable, Bookie) of member p_id: her own for the '
  'caller herself; another member''s only while the two are connected (an accepted connection) and see each '
  'other (no block either way, neither banned). No row otherwise, the same as no links.';

revoke all on function public.member_handles(uuid) from public, anon;
grant execute on function public.member_handles(uuid) to authenticated;

-- ------------------------------------------------------------ admin_member

-- As in 20270312120000_screens_tmdb.sql, with Fable and Bookie instead of StoryGraph.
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
  '(+ drink_other), emojis, hobbies (+ hobby_other), instagram, goodreads, reado, tiktok, fable, bookie; completed, '
  'missing keys), ban (banned, banned_at, banned_by + name, ban_reason), reports about her (all, open). Never her '
  'chats, never her phone. Raises admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------------- export

-- As in 20270312120000_screens_tmdb.sql, with Fable and Bookie instead of StoryGraph.
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'format', 'trappist-export-1',
    'exported_at', now(),

    'account', (
      select jsonb_build_object(
               'id', a.id,
               'email', u.email,
               'role', a.role,
               'is_host', a.is_host,
               'hidden', a.hidden,
               'in_suggestions', a.in_suggestions,
               'created_at', a.created_at,
               'terms_accepted_at', a.terms_accepted_at,
               'invite', case when i.id is null then null
                              else jsonb_build_object('code', i.code, 'label', i.label) end)
        from public.accounts a
        join auth.users u on u.id = a.id
        left join public.invite_codes i on i.id = a.invite_code_id
       where a.id = v_uid),

    'profile', (
      select jsonb_build_object(
               'name', p.name, 'job', p.job, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce((select to_jsonb(array_agg(s.poster order by s.position))
                                               from public.screens s where s.profile_id = v_uid), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'screens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', s.position, 'title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id, 'year', s.year,
               'poster', s.poster, 'created_at', s.created_at, 'updated_at', s.updated_at)
             order by s.position)
        from public.screens s
       where s.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, w.title)
        from public.profile_weekends pw
        join public.weekends w on w.id = pw.weekend_id
       where pw.profile_id = v_uid), '[]'::jsonb),

    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
               'member_id', o.id, 'member_name', o.name, 'state', s.state,
               'requested_by_me', c.requester_id = v_uid,
               'created_at', c.created_at, 'responded_at', c.responded_at)
             order by c.created_at desc, c.id)
        from public.connections c
        join public.profiles o on o.id = public.connection_other(c, v_uid)
        cross join lateral (
          select case when c.status = 'declined' and c.addressee_id = v_uid then 'declined'
                      else public.connection_view(c, v_uid) end as state) s
       where v_uid in (c.requester_id, c.addressee_id)
         and s.state <> 'none'), '[]'::jsonb),

    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', v.id,
               'member_id', o.id,
               'member_name', o.name,
               'created_at', v.created_at,
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'from_me', m.sender_id is not distinct from v_uid,
                          'kind', m.kind,
                          'body', case when m.kind = 'phone_share' and m.sender_id is distinct from v_uid
                                       then null else m.body end,
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height,
                                     'duration_ms', m.media_duration_ms, 'peaks', m.media_peaks) end,
                          'created_at', m.created_at,
                          'read_at', m.read_at)
                        order by m.created_at, m.id)
                   from public.messages m
                  where m.conversation_id = v.id), '[]'::jsonb))
             order by v.last_message_at desc, v.id)
        from public.conversations v
        left join public.profiles o
          on o.id = case when v.member_a = v_uid then v.member_b else v.member_a end
       where v_uid in (v.member_a, v.member_b)), '[]'::jsonb),

    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', m.conversation_id,
               'message_created_at', m.created_at,
               'message_from_me', m.sender_id is not distinct from v_uid,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.message_id)
        from public.message_reactions r
        join public.messages m on m.id = r.message_id
       where r.account_id = v_uid), '[]'::jsonb),

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
                                          'reado', h.reado, 'tiktok', h.tiktok, 'fable', h.fable, 'bookie', h.bookie,
                                          'updated_at', h.updated_at)
                  from public.profile_handles h where h.profile_id = v_uid),

    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.id, 'member_name', o.name, 'created_at', b.created_at)
             order by b.created_at desc, o.id)
        from public.blocks b
        join public.profiles o on o.id = b.blocked_id
       where b.blocker_id = v_uid), '[]'::jsonb),

    'notification_prefs', (
      select jsonb_build_object('requests', n.requests, 'messages', n.messages, 'accepts', n.accepts,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n),

    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'user_agent', s.user_agent,
                                          'last_used_at', s.last_used_at)
             order by s.created_at, s.id)
        from public.push_subscriptions s
       where s.profile_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
