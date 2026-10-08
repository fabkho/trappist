-- GIFs from KLIPY instead of GIPHY (#68). KLIPY's integration requirements ask that its
-- media is loaded from KLIPY's own URLs by the member's phone, never copied or proxied, so
-- the chat's GIFs are no longer copied into our storage by an Edge Function: a GIF message
-- holds KLIPY's address (`media_url`, an animated WebP on static*.klipy.com), and the other
-- member's phone loads it from there.
--
--   messages.media_url      kind = media, media_kind = gif: the address at KLIPY. A message has
--                           a `media_path` (a photo, or a GIF stored before this migration) or
--                           a `media_url`, never both. The database accepts only https
--                           addresses on KLIPY's media hosts (static.klipy.com, static1, …),
--                           so a member cannot make the other one's phone load anything else.
--   send_gif(conversation, url, width, height, client_id)
--                           posts it, idempotent like send_media, same rate limit.
--   post_message            takes the url too.
--   export_my_data()        lists the url of a GIF.
--
-- The function `gifs` is gone, and with it the two checks it called with a member's token:
-- gifs_allowed() and chat_media_post_allowed(). GIFs stored in chat-media before keep their
-- path and show as they did; the sweep, the deletion of an account (the stored object goes,
-- "GIF entfernt") and the quota are about stored objects only. A KLIPY GIF of a member who
-- deletes her account stays as hers was: her messages stay, signed "Gelöschtes Mitglied"
-- (the address names no member).

-- ---------------------------------------------------------------- messages

alter table public.messages add column media_url text;

alter table public.messages drop constraint messages_media_shape;
alter table public.messages
  add constraint messages_media_shape check (
    (kind = 'media') = (media_kind is not null)
    and (media_kind is null or media_kind in ('image', 'gif'))
    -- A deleted member's stored picture is gone (both null); anybody else's has a path or a url.
    and (kind <> 'media' or media_path is not null or media_url is not null or sender_id is null)
    and (media_path is null or media_url is null)
    -- A url is a GIF at KLIPY, nothing else.
    and (media_url is null or (
          media_kind = 'gif'
          and char_length(media_url) <= 500
          and media_url ~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$'))
    and (kind <> 'media' or (media_width between 1 and 10000 and media_height between 1 and 10000))
    and (kind = 'media' or (media_path is null and media_url is null and media_width is null and media_height is null))
    and (kind <> 'media' or char_length(body) <= 2000));

comment on column public.messages.media_kind is
  'kind = media: image (a photo from her gallery) or gif (from KLIPY: media_url; before #68 copied from GIPHY into chat-media: media_path).';
comment on column public.messages.media_url is
  'kind = media, media_kind = gif: the GIF''s address at KLIPY (https, static*.klipy.com), shown by the phones as it is. '
  'Null for a photo and for a GIF stored in chat-media (media_path).';

-- ------------------------------------------------------------ post_message

-- As in 20270112120000_chat_media.sql, plus the url.
drop function public.post_message(uuid, text, text, uuid, text, text, integer, integer);

create function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid,
  p_media_kind text default null, p_media_path text default null,
  p_media_width integer default null, p_media_height integer default null,
  p_media_url text default null)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'message_client_id_required' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('message_sender:' || v_uid::text, 0));

  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> p_kind then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if public.conversation_partner(p_conversation) is null then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.messages
       where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'message_rate_limited' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));

  insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at,
                               media_kind, media_path, media_width, media_height, media_url)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height, p_media_url)
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------- send_gif

create function public.send_gif(
  p_conversation uuid, p_url text, p_width integer, p_height integer, p_client_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'media' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'media_size_invalid' using errcode = 'check_violation';
  end if;
  if p_url is null
     or char_length(p_url) > 500
     or p_url !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$' then
    raise exception 'media_url_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, 'gif', null, p_width, p_height, p_url);
end;
$$;

comment on function public.send_gif(uuid, text, integer, integer, uuid) is
  'The caller posts a GIF from KLIPY into a conversation she may write into: p_url its address at KLIPY '
  '(https, static*.klipy.com), p_width/p_height its size in pixels. Idempotent on p_client_id like send_media; '
  'the same rate limit. Raises media_size_invalid, media_url_invalid, message_conversation_unavailable, '
  'message_rate_limited, message_client_id_reused, not_signed_in.';

revoke all on function public.send_gif(uuid, text, integer, integer, uuid) from public, anon;
grant execute on function public.send_gif(uuid, text, integer, integer, uuid) to authenticated;

-- ------------------------------------------------- the function `gifs` is gone

drop function public.gifs_allowed();
drop function public.chat_media_post_allowed(uuid);

-- The comment on my_chat_media named the GIFs stored for her; they are only the old ones now.
comment on function public.my_chat_media() is
  'The caller''s objects in chat-media (her photos and the GIFs stored for her before #68), for the account deletion: '
  'the data layer removes them through the Storage API before delete_my_account().';

-- ------------------------------------------------------------- the export

-- As in 20270224120000_message_reactions.sql, plus the url of a GIF from KLIPY.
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
               'name', p.name, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce(to_jsonb(public.screen_covers(p.top_screens)), '[]'::jsonb),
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

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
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
                                     'width', m.media_width, 'height', m.media_height) end,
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
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size, never the bytes), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her Instagram and Goodreads/READO (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
