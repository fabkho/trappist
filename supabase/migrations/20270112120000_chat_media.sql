-- Photos and GIFs in the 1:1 chat (spec 4.4, §7; owner's decisions).
--
-- A message may carry one picture: kind `media`, with media_kind `image` (a
-- photo from her gallery, downscaled and re-encoded on her phone, so no EXIF
-- and no location) or `gif` (chosen in the GIF picker; the Edge Function
-- `gifs` copied it from GIPHY into our storage, so the other member never
-- loads anything from GIPHY). The body stays '' for now (captions later).
--
--   bucket chat-media (private)   {conversation}/{sender}/{uuid}.{jpg|webp|gif},
--                                 ≤ 2 MB, image/jpeg | image/webp | image/gif.
--                                 Read by the conversation's parties only
--                                 (conversation_party: blocks, bans and a
--                                 departed member follow from it), written by
--                                 the sender into her own folder (photos) or by
--                                 the function as the service role (GIFs),
--                                 deleted by the sender (account deletion).
--   send_media(conversation, kind, path, width, height, client_id)
--                                 posts it: the path must be in this
--                                 conversation's folder and hers, the object
--                                 must exist with a matching type, and no other
--                                 message may point at it. Idempotent like
--                                 send_message.
--   chat_media_post_allowed(conversation)  for the function: may she write here?
--   gifs_allowed()                for the function: a signed-in, complete,
--                                 non-banned member.
--   my_chat_media()               her objects, for the account deletion (the
--                                 data layer removes them through the Storage
--                                 API before delete_my_account(), as it does
--                                 with her photo).
--
-- Deleting her account removes her pictures: the data layer deletes her
-- objects, and profiles_before_delete clears media_path on her media messages
-- (like a shared number's body), so the other member sees "Foto entfernt" /
-- "GIF entfernt" in place of it. Her texts stay as before.
--
-- The inbox names a picture ("Foto" / "GIF", last_media_kind), the push says
-- "Ida hat dir ein Foto geschickt." (push_events.media), the export lists her
-- media messages with their paths (not the bytes).

-- ------------------------------------------------------------------ bucket

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 2 * 1024 * 1024, array['image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------- messages

alter table public.messages
  add column media_kind   text,
  add column media_path   text,
  add column media_width  integer,
  add column media_height integer;

alter table public.messages drop constraint messages_kind_known;
alter table public.messages add constraint messages_kind_known
  check (kind in ('text', 'phone_share', 'system', 'media'));

alter table public.messages
  add constraint messages_media_shape check (
    (kind = 'media') = (media_kind is not null)
    and (media_kind is null or media_kind in ('image', 'gif'))
    -- A deleted member's picture is gone (path null); anybody else's has one.
    and (kind <> 'media' or media_path is not null or sender_id is null)
    and (kind <> 'media' or (media_width between 1 and 10000 and media_height between 1 and 10000))
    and (kind = 'media' or (media_path is null and media_width is null and media_height is null))
    and (kind <> 'media' or char_length(body) <= 2000));

create unique index messages_media_path_idx on public.messages (media_path) where media_path is not null;

comment on column public.messages.media_kind is
  'kind = media: image (a photo from her gallery) or gif (copied from GIPHY by the function `gifs`).';
comment on column public.messages.media_path is
  'kind = media: the object in the private bucket chat-media, {conversation}/{sender}/{uuid}.{jpg|webp|gif}. '
  'Null once its sender deleted her account (the picture went with her).';

-- -------------------------------------------------------------- the paths

-- The conversation a chat-media object belongs to (its first folder), or null.
create or replace function public.chat_media_conversation(p_name text)
returns uuid
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end;
$$;

revoke all on function public.chat_media_conversation(text) from public, anon;
grant execute on function public.chat_media_conversation(text) to authenticated;

-- A party of the conversation reads its pictures (also a departed one, read-only).
create or replace function public.chat_media_readable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(public.conversation_party(public.chat_media_conversation(p_name)), false);
$$;

revoke all on function public.chat_media_readable(text) from public, anon;
grant execute on function public.chat_media_readable(text) to authenticated;

-- She writes a photo into her own folder of a conversation she may write into.
create or replace function public.chat_media_writable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
     and split_part(p_name, '/', 2) = auth.uid()::text
     and public.conversation_partner(public.chat_media_conversation(p_name)) is not null;
$$;

revoke all on function public.chat_media_writable(text) from public, anon;
grant execute on function public.chat_media_writable(text) to authenticated;

create policy chat_media_select_parties on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-media' and public.chat_media_readable(name));

create policy chat_media_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-media' and public.chat_media_writable(name));

-- No update: a picture is never replaced. Deleting is the sender's (her folder),
-- for the account deletion.
create policy chat_media_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'chat-media' and split_part(name, '/', 2) = (select auth.uid())::text);

-- --------------------------------------------------- for the function `gifs`

create or replace function public.gifs_allowed()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and public.profile_is_complete(auth.uid())
     and not public.is_banned(auth.uid());
$$;

comment on function public.gifs_allowed() is
  'Whether the caller may search GIFs: signed in, her profile complete, not banned. Asked by the Edge '
  'Function `gifs` with the member''s token.';

revoke all on function public.gifs_allowed() from public, anon;
grant execute on function public.gifs_allowed() to authenticated;

create or replace function public.chat_media_post_allowed(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.conversation_partner(p_conversation) is not null;
$$;

comment on function public.chat_media_post_allowed(uuid) is
  'Whether the caller may post into p_conversation (conversation_partner): the function `gifs` asks it with '
  'her token before it stores a GIF in her folder of that conversation.';

revoke all on function public.chat_media_post_allowed(uuid) from public, anon;
grant execute on function public.chat_media_post_allowed(uuid) to authenticated;

create or replace function public.my_chat_media()
returns setof text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select o.name from storage.objects o
   where o.bucket_id = 'chat-media'
     and auth.uid() is not null
     and split_part(o.name, '/', 2) = auth.uid()::text
   order by o.name;
$$;

comment on function public.my_chat_media() is
  'The caller''s objects in chat-media (her photos and the GIFs stored for her), for the account deletion: '
  'the data layer removes them through the Storage API before delete_my_account().';

revoke all on function public.my_chat_media() from public, anon;
grant execute on function public.my_chat_media() to authenticated;

-- ------------------------------------------------------------ post_message

-- As in 20261110160000_messages_written_order.sql, plus the picture.
drop function public.post_message(uuid, text, text, uuid);

create function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid,
  p_media_kind text default null, p_media_path text default null,
  p_media_width integer default null, p_media_height integer default null)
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
                               media_kind, media_path, media_width, media_height)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height)
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.post_message(uuid, text, text, uuid, text, text, integer, integer)
  from public, anon, authenticated;

-- -------------------------------------------------------------- send_media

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

  select o.metadata ->> 'mimetype' into v_mime
    from storage.objects o
   where o.bucket_id = 'chat-media' and o.name = p_path;
  if not found then
    raise exception 'media_missing' using errcode = 'check_violation';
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

comment on function public.send_media(uuid, text, text, integer, integer, uuid) is
  'The caller posts a picture into a conversation she may write into: p_kind image (a photo she uploaded) or '
  'gif (stored by the function `gifs`), p_path its object in chat-media ({conversation}/{her id}/{uuid}.ext), '
  'p_width/p_height its size in pixels. Idempotent on p_client_id like send_message; the same rate limit. '
  'Raises media_kind_unknown, media_size_invalid, media_path_invalid (not this conversation''s, not hers, '
  'already sent), media_missing (no such object), media_type_invalid, message_conversation_unavailable, '
  'message_rate_limited, message_client_id_reused, not_signed_in.';

revoke all on function public.send_media(uuid, text, text, integer, integer, uuid) from public, anon;
grant execute on function public.send_media(uuid, text, text, integer, integer, uuid) to authenticated;

-- ------------------------------------------------------- deleting her

-- As in 20261215120000_host_and_ban.sql, plus her pictures: the path goes
-- (the object is removed by the data layer before), the message stays as
-- "Foto entfernt" for the other member.
create or replace function public.profiles_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  delete from public.conversations v
   where old.id in (v.member_a, v.member_b)
     and (public.conversation_departed(v) or public.blocked_between(v.member_a, v.member_b));

  update public.messages
     set sender_id = null,
         body = case when kind = 'phone_share' then '' else body end,
         media_path = null
   where sender_id = old.id;
  return old;
end;
$$;

-- ------------------------------------------------------------------ push

alter table public.push_events add column media text
  constraint push_events_media check (media is null or media in ('image', 'gif'));

comment on column public.push_events.media is
  'A message with a picture: image | gif, so the push says "… hat dir ein Foto geschickt." Null otherwise.';

drop function public.push_enqueue(uuid, text, uuid, uuid);

create function public.push_enqueue(
  p_recipient uuid, p_kind text, p_actor uuid, p_conversation uuid, p_media text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if public.push_wanted(p_recipient, p_actor, p_kind) then
    insert into public.push_events (recipient, kind, actor, conversation_id, media)
    values (p_recipient, p_kind, p_actor, p_conversation, p_media);
  end if;
exception when others then
  raise warning 'push: % for % not queued: %', p_kind, p_recipient, sqlerrm;
end;
$$;

revoke all on function public.push_enqueue(uuid, text, uuid, uuid, text) from public, anon, authenticated;

-- As in 20261220120000_web_push.sql, with the picture's kind.
create or replace function public.messages_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.conversations;
begin
  if new.sender_id is null or new.kind = 'system' then
    return null;
  end if;
  begin
    select * into v from public.conversations where id = new.conversation_id;
    perform public.push_enqueue(
      case when v.member_a = new.sender_id then v.member_b
           when v.member_b = new.sender_id then v.member_a end,
      'message', new.sender_id, new.conversation_id,
      case when new.kind = 'media' then new.media_kind end);
  exception when others then
    raise warning 'push: message % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

create or replace function public.push_delivery(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
           'id', e.id,
           'kind', e.kind,
           'conversation_id', e.conversation_id,
           'media', e.media,
           'wanted', public.push_wanted(e.recipient, e.actor, e.kind),
           'actor_first_name', (select (regexp_split_to_array(btrim(p.name), '\s+'))[1]
                                  from public.profiles p where p.id = e.actor),
           'subscriptions', coalesce((
             select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint,
                                                 'p256dh', s.p256dh, 'auth', s.auth)
                              order by s.created_at)
               from public.push_subscriptions s
              where s.profile_id = e.recipient), '[]'::jsonb))
    from public.push_events e
   where e.id = p_event
     and e.sent_at is null
     and e.error is null;
$$;

comment on function public.push_delivery(uuid) is
  'For the Edge Function `push` (service role only): one event as it is to be sent now: kind, '
  'conversation_id, media (image | gif for a message with a picture), wanted (push_wanted asked again), the '
  'actor''s first name, the recipient''s subscriptions. Null when the event is unknown or already handled.';

-- ------------------------------------------------------------------- inbox

-- As in 20261215120000_host_and_ban.sql, plus last_media_kind ("Foto" / "GIF").
create or replace function public.inbox()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_conversations jsonb;
  v_incoming jsonb;
  v_outgoing jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.last_message_at desc, r.conversation_id), '[]')
    into v_conversations
    from (
      select v.id as conversation_id,
             p.id as member_id, p.name, p.avatar_path, p.updated_at,
             coalesce(a.is_host, false) as is_host,
             public.conversation_departed(v) as departed,
             v.last_message_at,
             l.kind as last_kind,
             l.media_kind as last_media_kind,
             case when l.kind = 'text' then left(l.body, 200)
                  when l.kind = 'system' then l.body end as last_body,
             l.created_at as last_at,
             coalesce(l.sender_id = v_uid, false) as last_mine,
             (select count(*)::int from public.messages u
               where u.conversation_id = v.id and u.kind <> 'system'
                 and u.sender_id is distinct from v_uid and u.read_at is null) as unread
        from public.conversations v
        left join public.profiles p on p.id = public.conversation_partner(v.id)
        left join public.accounts a on a.id = p.id
        left join lateral (
          select m.kind, m.body, m.created_at, m.sender_id, m.media_kind from public.messages m
           where m.conversation_id = v.id
           order by m.created_at desc, m.id desc limit 1) l on true
       -- Hers to write into (connected or the host's, visible both ways), or
       -- departed and hers to read.
       where v_uid in (v.member_a, v.member_b)
         and public.conversation_party(v.id)
    ) r;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_incoming
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             a.is_host, c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.requester_id
        join public.accounts a on a.id = p.id
       where c.addressee_id = v_uid
         and public.connection_view(c, v_uid) = 'incoming'
         and public.visible_between(v_uid, p.id)
    ) r;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_outgoing
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             a.is_host, c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.addressee_id
        join public.accounts a on a.id = p.id
       where c.requester_id = v_uid
         and public.connection_view(c, v_uid) = 'requested'
         and public.visible_between(v_uid, p.id)
    ) r;

  return jsonb_build_object(
    'conversations', v_conversations,
    'incoming', v_incoming,
    'outgoing', v_outgoing,
    'unread_total', (select coalesce(sum((e ->> 'unread')::int), 0) from jsonb_array_elements(v_conversations) e)
  );
end;
$$;

comment on function public.inbox() is
  'The caller''s inbox (spec 4.4, #15) as one object: conversations [{conversation_id, member_id, name, '
  'avatar_path, updated_at, is_host, departed, last_message_at, last_kind, last_body (text: first 200 '
  'characters; system: its key; phone_share and media: null), last_media_kind (media: image | gif), last_at, last_mine, unread}] by last activity, the '
  'host''s conversations included (departed: the other member deleted her account; member_id, name, '
  'avatar_path, updated_at are null and it is read-only; a conversation across a block or with a banned '
  'member is not listed); incoming and outgoing pending requests [{connection_id, member_id, name, '
  'avatar_path, updated_at, city, is_host, requested_at}], newest first (a decline is never revealed: '
  'outgoing keeps it, incoming drops it); unread_total.';

-- ------------------------------------------------------------------ export

-- As in 20270105120000_profile_more.sql, plus each message's picture (kind,
-- path, size; not the bytes).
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
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author,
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
                                     'kind', m.media_kind, 'path', m.media_path,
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
  'account (email, role, is_host, hidden, consent, invite used), profile (her birth_date and the "Mehr über dich" fields included), books (top, hate, sub), '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media and its size, never the bytes), her '
  'phone, her Instagram and Goodreads/READO (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
