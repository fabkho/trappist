-- Voice messages in the 1:1 chat (r6): a member records up to two minutes on her phone, sends
-- it, the other plays it in the bubble.
--
-- A voice message is a media message: kind `media`, media_kind `voice`. It rides on everything
-- a photo has — the private bucket chat-media, its read/write rules, the queue of objects to
-- remove (chat_media_trash, the Edge Function chat-media-sweep: a message, a conversation or an
-- account that goes takes its audio along), reactions, the unread counter, the inbox's
-- last_media_kind, push_events.media and the export's media block. What is new:
--
--   messages.media_duration_ms  1 – 120000, how long it plays (a MediaRecorder file often says
--                               Infinity itself, so the phone reads it from here)
--   messages.media_peaks        up to 48 values 0 – 100, the waveform the bubble draws
--   bucket chat-media           ≤ 3 MB (a photo is still ≤ 2 MB: send_media checks the object's
--                               size now), audio/mp4 (Safari, Chrome ≥ 126), audio/webm (older
--                               Chrome, Android), audio/ogg (Firefox) added
--   {conversation}/{sender}/{uuid}.{m4a|webm|ogg}
--   send_voice(...)             posts it: her folder, the object must exist, its type must be
--                               the extension's, ≤ 3 MB, nobody else's message on it;
--                               idempotent like send_media
--   export_my_data()            lists a voice message with its path, length and waveform
--   push                        "… hat dir eine Sprachnachricht geschickt."
--
-- Without a width and height a voice message has no picture: the shape check below says which
-- columns a kind carries.

-- ------------------------------------------------------------------ bucket

update storage.buckets
   set file_size_limit = 3 * 1024 * 1024,
       allowed_mime_types = array['image/jpeg', 'image/webp', 'image/gif', 'audio/mp4', 'audio/webm', 'audio/ogg']
 where id = 'chat-media';

-- As in 20270112120000_chat_media.sql, plus the audio extensions.
create or replace function public.chat_media_writable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif|m4a|webm|ogg)$'
     and split_part(p_name, '/', 2) = auth.uid()::text
     and public.conversation_partner(public.chat_media_conversation(p_name)) is not null;
$$;

-- ---------------------------------------------------------------- messages

alter table public.messages
  add column media_duration_ms integer,
  add column media_peaks       smallint[];

alter table public.messages drop constraint messages_media_shape;
alter table public.messages
  add constraint messages_media_shape check (
    (kind = 'media') = (media_kind is not null)
    and (media_kind is null or media_kind in ('image', 'gif', 'voice'))
    -- A deleted member's stored picture or recording is gone (both null); anybody else's has a path or a url.
    and (kind <> 'media' or media_path is not null or media_url is not null or sender_id is null)
    and (media_path is null or media_url is null)
    -- A url is a GIF at KLIPY, nothing else.
    and (media_url is null or (
          media_kind = 'gif'
          and char_length(media_url) <= 500
          and media_url ~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$'))
    -- A picture has a size and no length; a voice message a length (at most two minutes) and no size.
    and (kind <> 'media' or media_kind = 'voice' or (media_width between 1 and 10000 and media_height between 1 and 10000))
    and (media_kind is distinct from 'voice' or (media_width is null and media_height is null and media_url is null
                                                  and media_duration_ms between 1 and 120000))
    and (media_kind = 'voice' or (media_duration_ms is null and media_peaks is null))
    and (media_peaks is null or (cardinality(media_peaks) between 1 and 48
                                 and 0 <= all (media_peaks) and 100 >= all (media_peaks)))
    and (kind = 'media' or (media_path is null and media_url is null and media_width is null and media_height is null))
    and (kind <> 'media' or char_length(body) <= 2000));

comment on column public.messages.media_kind is
  'kind = media: image (a photo from her gallery), gif (from KLIPY: media_url; before #68 copied from GIPHY into chat-media: media_path) or voice (a recording in chat-media: media_path .m4a/.webm/.ogg).';
comment on column public.messages.media_duration_ms is
  'media_kind = voice: how long the recording plays, 1 – 120000 ms (the phone limits a recording to two minutes). Null otherwise.';
comment on column public.messages.media_peaks is
  'media_kind = voice: the waveform the bubble draws, up to 48 values 0 – 100 (loudness per slice, loudest slice 100). Null otherwise or when the phone sent none.';

-- ------------------------------------------------------------ post_message

-- As in 20270305120000_klipy_gifs.sql, plus the length and the waveform.
drop function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text);

create function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid,
  p_media_kind text default null, p_media_path text default null,
  p_media_width integer default null, p_media_height integer default null,
  p_media_url text default null,
  p_media_duration_ms integer default null, p_media_peaks smallint[] default null)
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
                               media_kind, media_path, media_width, media_height, media_url,
                               media_duration_ms, media_peaks)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height, p_media_url,
          p_media_duration_ms, p_media_peaks)
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[])
  from public, anon, authenticated;

-- -------------------------------------------------------------- send_media

-- As in 20270112120000_chat_media.sql, plus the 2 MB a photo may have (the bucket allows 3 MB now,
-- for a recording): media_too_large.
create or replace function public.send_media(
  p_conversation uuid, p_kind text, p_path text, p_width integer, p_height integer, p_client_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_mime text;
  v_size bigint;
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

  if p_kind is null or p_kind not in ('image', 'gif') then
    raise exception 'media_kind_unknown' using errcode = 'check_violation';
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'media_size_invalid' using errcode = 'check_violation';
  end if;
  -- In this conversation's folder, hers, and a name the bucket's rules make.
  if p_path is null
     or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
     or public.chat_media_conversation(p_path) is distinct from p_conversation
     or split_part(p_path, '/', 2) <> v_uid::text then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  select o.metadata ->> 'mimetype', coalesce((o.metadata ->> 'size')::bigint, 0) into v_mime, v_size
    from storage.objects o
   where o.bucket_id = 'chat-media' and o.name = p_path;
  if not found then
    raise exception 'media_missing' using errcode = 'check_violation';
  end if;
  if v_size > 2 * 1024 * 1024 then
    raise exception 'media_too_large' using errcode = 'check_violation';
  end if;
  if (p_kind = 'gif' and v_mime is distinct from 'image/gif')
     or (p_kind = 'image' and v_mime not in ('image/jpeg', 'image/webp')) then
    raise exception 'media_type_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.media_path = p_path) then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, p_kind, p_path, p_width, p_height);
end;
$$;

-- -------------------------------------------------------------- send_voice

create function public.send_voice(
  p_conversation uuid, p_path text, p_duration_ms integer, p_peaks smallint[], p_client_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_mime text;
  v_size bigint;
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

  if p_duration_ms is null or p_duration_ms not between 1 and 120000 then
    raise exception 'media_duration_invalid' using errcode = 'check_violation';
  end if;
  if p_peaks is not null
     and (cardinality(p_peaks) not between 1 and 48 or 0 > any (p_peaks) or 100 < any (p_peaks)) then
    raise exception 'media_peaks_invalid' using errcode = 'check_violation';
  end if;
  -- In this conversation's folder, hers, and a name the bucket's rules make.
  if p_path is null
     or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(m4a|webm|ogg)$'
     or public.chat_media_conversation(p_path) is distinct from p_conversation
     or split_part(p_path, '/', 2) <> v_uid::text then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  select o.metadata ->> 'mimetype', coalesce((o.metadata ->> 'size')::bigint, 0) into v_mime, v_size
    from storage.objects o
   where o.bucket_id = 'chat-media' and o.name = p_path;
  if not found then
    raise exception 'media_missing' using errcode = 'check_violation';
  end if;
  if v_size > 3 * 1024 * 1024 then
    raise exception 'media_too_large' using errcode = 'check_violation';
  end if;
  -- The real type, said by the extension and by the object alike.
  if v_mime is distinct from (case right(p_path, 4)
                                when '.m4a' then 'audio/mp4'
                                when 'webm' then 'audio/webm'
                                when '.ogg' then 'audio/ogg' end) then
    raise exception 'media_type_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.media_path = p_path) then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, 'voice', p_path, null, null, null,
                             p_duration_ms, p_peaks);
end;
$$;

comment on function public.send_voice(uuid, text, integer, smallint[], uuid) is
  'The caller posts a voice message into a conversation she may write into: p_path its object in chat-media '
  '({conversation}/{her id}/{uuid}.m4a|webm|ogg, uploaded before; the object''s type must be the extension''s, ≤ 3 MB), '
  'p_duration_ms how long it plays (1 – 120000), p_peaks its waveform (up to 48 values 0 – 100, or null). '
  'Idempotent on p_client_id like send_media; the same rate limit. Raises media_duration_invalid, media_peaks_invalid, '
  'media_path_invalid (not this conversation''s, not hers, already sent), media_missing, media_too_large, '
  'media_type_invalid, message_conversation_unavailable, message_rate_limited, message_client_id_reused, not_signed_in.';

revoke all on function public.send_voice(uuid, text, integer, smallint[], uuid) from public, anon;
grant execute on function public.send_voice(uuid, text, integer, smallint[], uuid) to authenticated;

-- ------------------------------------------------------------------ push

alter table public.push_events drop constraint push_events_media;
alter table public.push_events add constraint push_events_media check (media is null or media in ('image', 'gif', 'voice'));

comment on column public.push_events.media is
  'A message with a picture or a recording: image | gif | voice, so the push says "… hat dir ein Foto / eine Sprachnachricht geschickt." Null otherwise.';

-- ------------------------------------------------------------------ export

-- As in 20270309120000_weekends_volume.sql, plus a voice message's length and waveform.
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
                                          'reado', h.reado, 'storygraph', h.storygraph, 'tiktok', h.tiktok,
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
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her external links: Instagram, Goodreads, READO, StoryGraph, TikTok (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';