-- Answering one message (owner's round r10: "auf genau eine Nachricht antworten", as in WhatsApp).
--
-- A message may point at another message of the same conversation: `reply_to`.
-- The composer quotes the one she picked above the field; the sent message
-- carries the quote inside its bubble, on top, and a tap on it scrolls back to
-- the original and lights it up for a moment.
--
--   * `reply_to` is a plain reference to `public.messages(id)`, `on delete set
--     null`: a reply never keeps a dangling pointer, and a message that is
--     deleted takes the pointers of its answers with it.
--   * A reply stays inside its conversation. The one place that is decided is
--     post_message(), so every way of sending (a text, a picture, a GIF, a
--     recording) holds the same rule; the refusal is `message_reply_unavailable`.
--   * The realtime payload carries the column by itself (`messages_broadcast_new`
--     sends `to_jsonb(new)`), so a live answer shows its quote at once. The
--     client resolves the quote from the messages it has loaded and fetches one
--     it has not seen (it is a message of the same conversation, so the two
--     members may read it like any other).
--   * An answer to her own message and one to the other member's are the same
--     thing; the quote says who wrote it ("Du" for her own).

-- ------------------------------------------------------------------ column

alter table public.messages
  add column reply_to uuid references public.messages(id) on delete set null;

comment on column public.messages.reply_to is
  'The message this one answers (both members may answer either side), or null. Always a message of the '
  'same conversation (post_message refuses anything else with message_reply_unavailable). On delete set '
  'null: the reply of a message that was deleted keeps no pointer.';

-- An answer is found by the message it quotes (the thread resolves its quotes).
create index messages_reply_to_idx on public.messages (reply_to);

-- A message can never answer itself.
alter table public.messages
  add constraint messages_reply_not_itself check (reply_to is null or reply_to <> id);

-- ------------------------------------------------------------ post_message

-- As in 20270310120000_chat_voice.sql, plus the message it answers (#r10).
drop function if exists public.post_message(uuid, text, text, uuid);
drop function if exists public.post_message(uuid, text, text, uuid, text, text, integer, integer);
drop function if exists public.post_message(uuid, text, text, uuid, text, text, integer, integer, text);
drop function if exists public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[]);

create function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid,
  p_media_kind text default null, p_media_path text default null,
  p_media_width integer default null, p_media_height integer default null,
  p_media_url text default null,
  p_media_duration_ms integer default null, p_media_peaks smallint[] default null,
  p_reply_to uuid default null)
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

  -- The message she answers has to be one of this conversation's: a quote never
  -- reaches across conversations (nor at a message that is not there at all).
  if p_reply_to is not null
     and not exists (select 1 from public.messages m
                      where m.id = p_reply_to and m.conversation_id = p_conversation) then
    raise exception 'message_reply_unavailable' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.messages
       where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'message_rate_limited' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));

  insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at,
                               media_kind, media_path, media_width, media_height, media_url,
                               media_duration_ms, media_peaks, reply_to)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height, p_media_url,
          p_media_duration_ms, p_media_peaks, p_reply_to)
  returning * into v_row;
  return v_row;
end;
$$;

comment on function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid) is
  'The one writer of a message: the party, the idempotency on client_id, the rate limit, the quote, the row. '
  'p_reply_to is a message of the same conversation, or null. Only the database calls it (send_message, '
  'send_media, send_gif, send_voice, share_phone).';

revoke all on function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid)
  from public, anon, authenticated;

-- ------------------------------------------------------------ send_message

drop function public.send_message(uuid, text, uuid);

create function public.send_message(
  p_conversation uuid, p_body text, p_client_id uuid, p_reply_to uuid default null)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r');
begin
  if v_body = '' then
    raise exception 'message_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'message_too_long' using errcode = 'check_violation';
  end if;
  return public.post_message(p_conversation, 'text', v_body, p_client_id, p_reply_to => p_reply_to);
end;
$$;

comment on function public.send_message(uuid, text, uuid, uuid) is
  'The caller writes into a conversation she is a party of; returns the message row. Body trimmed, '
  '1–2000 characters. p_reply_to is the message this one answers (of the same conversation), or null. '
  'Idempotent on p_client_id: sending the same client_id again returns the first row. '
  'Raises message_empty, message_too_long, message_conversation_unavailable (none, not hers, not connected, '
  'not visible both ways), message_reply_unavailable (the message it answers is not one of this '
  'conversation''s), message_rate_limited (30 per sender per minute), message_client_id_required, '
  'message_client_id_reused (the id belongs to another conversation), not_signed_in.';

revoke all on function public.send_message(uuid, text, uuid, uuid) from public, anon;
grant execute on function public.send_message(uuid, text, uuid, uuid) to authenticated;

-- -------------------------------------------------------------- send_media

-- As in 20270310120000_chat_voice.sql, plus the message it answers (#r10).
drop function public.send_media(uuid, text, text, integer, integer, uuid);

create function public.send_media(
  p_conversation uuid, p_kind text, p_path text, p_width integer, p_height integer, p_client_id uuid,
  p_reply_to uuid default null)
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

  return public.post_message(p_conversation, 'media', '', p_client_id, p_kind, p_path, p_width, p_height,
                             p_reply_to => p_reply_to);
end;
$$;

comment on function public.send_media(uuid, text, text, integer, integer, uuid, uuid) is
  'The caller posts a picture into a conversation she may write into: p_kind image (a photo she uploaded) or '
  'gif (stored by the function `gifs`), p_path its object in chat-media ({conversation}/{her id}/{uuid}.ext), '
  'p_width/p_height its size in pixels, p_reply_to the message it answers (of the same conversation) or null. '
  'Idempotent on p_client_id like send_message; the same rate limit. '
  'Raises media_kind_unknown, media_size_invalid, media_path_invalid (not this conversation''s, not hers, '
  'already sent), media_missing (no such object), media_type_invalid, media_too_large, '
  'message_conversation_unavailable, message_reply_unavailable, message_rate_limited, message_client_id_reused, '
  'not_signed_in.';

revoke all on function public.send_media(uuid, text, text, integer, integer, uuid, uuid) from public, anon;
grant execute on function public.send_media(uuid, text, text, integer, integer, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- send_gif

-- As in 20270305120000_klipy_gifs.sql, plus the message it answers (#r10).
drop function public.send_gif(uuid, text, integer, integer, uuid);

create function public.send_gif(
  p_conversation uuid, p_url text, p_width integer, p_height integer, p_client_id uuid,
  p_reply_to uuid default null)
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

  return public.post_message(p_conversation, 'media', '', p_client_id, 'gif', null, p_width, p_height, p_url,
                             p_reply_to => p_reply_to);
end;
$$;

comment on function public.send_gif(uuid, text, integer, integer, uuid, uuid) is
  'The caller posts a GIF from KLIPY into a conversation she may write into: p_url its address at KLIPY '
  '(https, static*.klipy.com), p_width/p_height its size in pixels, p_reply_to the message it answers (of '
  'the same conversation) or null. Idempotent on p_client_id like send_media; the same rate limit. '
  'Raises media_size_invalid, media_url_invalid, message_conversation_unavailable, message_reply_unavailable, '
  'message_rate_limited, message_client_id_reused, not_signed_in.';

revoke all on function public.send_gif(uuid, text, integer, integer, uuid, uuid) from public, anon;
grant execute on function public.send_gif(uuid, text, integer, integer, uuid, uuid) to authenticated;

-- -------------------------------------------------------------- send_voice

-- As in 20270310120000_chat_voice.sql, plus the message it answers (#r10).
drop function public.send_voice(uuid, text, integer, smallint[], uuid);

create function public.send_voice(
  p_conversation uuid, p_path text, p_duration_ms integer, p_peaks smallint[], p_client_id uuid,
  p_reply_to uuid default null)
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
                             p_duration_ms, p_peaks, p_reply_to => p_reply_to);
end;
$$;

comment on function public.send_voice(uuid, text, integer, smallint[], uuid, uuid) is
  'The caller posts a voice message into a conversation she may write into: p_path its object in chat-media '
  '({conversation}/{her id}/{uuid}.m4a|webm|ogg, uploaded before; the object''s type must be the extension''s, ≤ 3 MB), '
  'p_duration_ms how long it plays (1 – 120000), p_peaks its waveform (up to 48 values 0 – 100, or null), '
  'p_reply_to the message it answers (of the same conversation) or null. '
  'Idempotent on p_client_id like send_media; the same rate limit. Raises media_duration_invalid, media_peaks_invalid, '
  'media_path_invalid (not this conversation''s, not hers, already sent), media_missing, media_too_large, '
  'media_type_invalid, message_conversation_unavailable, message_reply_unavailable, message_rate_limited, '
  'message_client_id_reused, not_signed_in.';

revoke all on function public.send_voice(uuid, text, integer, smallint[], uuid, uuid) from public, anon;
grant execute on function public.send_voice(uuid, text, integer, smallint[], uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ export

-- As in 20270326120000_feed_comments_push.sql, plus the message a reply answers (#r10).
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
               'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
               'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
               'sub_range', p.sub_range, 'sub_count', p.sub_count,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb,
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

    'autobuy_authors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', x.position, 'name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work,
               'created_at', x.created_at, 'updated_at', x.updated_at)
             order by x.position)
        from public.autobuy_authors x
       where x.profile_id = v_uid), '[]'::jsonb),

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
                          'read_at', m.read_at,
                          -- The message this one answers (#r10): its id, or null.
                          'reply_to', m.reply_to)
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
                                'feed_comments', n.feed_comments, 'feed_replies', n.feed_replies,
                                'feed_reactions', n.feed_reactions, 'feed_poll_ended', n.feed_poll_ended,
                                'feed_pinned', n.feed_pinned, 'feed_friend_posts', n.feed_friend_posts,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n),

    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'user_agent', s.user_agent,
                                          'last_used_at', s.last_used_at)
             order by s.created_at, s.id)
        from public.push_subscriptions s
       where s.profile_id = v_uid), '[]'::jsonb),

    'feed_posts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'kind', p.kind,
               'visibility', p.visibility,
               'body', p.body,
               'created_at', p.created_at,
               'edited_at', p.edited_at,
               'pinned', p.pinned_at is not null,
               'hidden_by_orga', p.hidden_at is not null)
             order by p.created_at, p.id)
        from public.feed_posts p
       where p.author_id = v_uid), '[]'::jsonb),

    'feed_reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.post_id)
        from public.feed_reactions r
        join public.feed_posts p on p.id = r.post_id
        left join public.profiles pa on pa.id = p.author_id
       where r.account_id = v_uid), '[]'::jsonb),

    'feed_comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'is_reply', c.parent_id is not null,
               'body', c.body,
               'created_at', c.created_at,
               'edited_at', c.edited_at,
               'deleted', c.deleted_at is not null,
               'hidden_by_orga', c.hidden_at is not null)
             order by c.created_at, c.id)
        from public.feed_comments c
        join public.feed_posts p on p.id = c.post_id
        left join public.profiles pa on pa.id = p.author_id
       where c.author_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited), her reactions on posts (the emoji, the post''s time and author) and her comments (text, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
