-- G7 · The book card (docs/plans/groups.md, "The book card: messages.kind = 'book'").
--
-- A message of kind `book` carries one book and what she says about it: „Lese gerade“ (`reading`, the page), „Gerade
-- beendet“ (`finished`, stars and one line) or a passage (`quote`, with its page), in 1:1 chats and in groups (D10).
-- The card is a jsonb block on the row (`messages.book`) so that the realtime payload (`to_jsonb(new)`), the save
-- queue's job, the export and the reply's quote carry it with the message; `message_book_valid` holds the same limits
-- and shapes as `feed_book_posts`, and `send_book` is the one way in (through `post_message`: idempotency, rate, order).
--
--   messages.book                 jsonb, kind = 'book' only
--   message_book_valid(jsonb)     immutable: the shapes below, no other keys
--   post_message(…, p_book)       the last parameter is new; everything that called it keeps working
--   send_book(…)                  the caller posts a book card into a conversation she may write into
--   messages_push()               a book card is a push of its own wording (push_events.media = book_*)
--   inbox()                       last_book on a row whose last message is a card (1:1 and group)
--   export_my_data()              her book messages with the payload
--
-- Hot tables (messages, push_events): the constraints go in NOT VALID and are validated afterwards, which takes the
-- lighter lock; the file gives up in seconds if it cannot get its lock (AGENTS.md).

set lock_timeout = '3s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------- messages

alter table public.messages add column book jsonb;

comment on column public.messages.book is
  'kind = ''book'' only: {status: reading | finished | quote, title, author?, cover?, isbn?, progress_page?, page_count?, '
  'rating?, verdict?, quote?, quote_page?}, as feed_book_posts holds them (message_book_valid). The cover is a path in the '
  'public bucket covers, kept by the Edge Function books. body = her optional words (≤ 2000). Never changed after sending.';

-- The payload's shapes, the same limits as feed_book_posts (title 1–200, author ≤ 200, cover path, ISBN, page 1–10000 and
-- at most the count, the page only while reading, stars 1–5 and the verdict ≤ 140 only when finished, a passage 1–400
-- with its page only for a passage), and no other keys. A JSON null counts as absent. Written as plpgsql so that a
-- number typed as a string never reaches a cast: every field is looked at by its JSON type first.
create or replace function public.message_book_valid(b jsonb)
returns boolean
language plpgsql
immutable
parallel safe
as $$
declare
  v_status text;
  v_page integer;
  v_pages integer;
begin
  if b is null or jsonb_typeof(b) <> 'object' then
    return false;
  end if;
  if exists (select 1 from jsonb_object_keys(b) k
              where k not in ('status', 'title', 'author', 'cover', 'isbn', 'progress_page', 'page_count',
                              'rating', 'verdict', 'quote', 'quote_page')) then
    return false;
  end if;

  if jsonb_typeof(b -> 'status') is distinct from 'string' then
    return false;
  end if;
  v_status := b ->> 'status';
  if v_status not in ('reading', 'finished', 'quote') then
    return false;
  end if;

  -- the book
  if jsonb_typeof(b -> 'title') is distinct from 'string' or char_length(b ->> 'title') not between 1 and 200 then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'author'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'author') <> 'string' or char_length(b ->> 'author') not between 1 and 200) then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'cover'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'cover') <> 'string' or b ->> 'cover' !~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$') then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'isbn'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'isbn') <> 'string' or b ->> 'isbn' !~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$') then
    return false;
  end if;

  -- reading: the page, and of how many
  if coalesce(jsonb_typeof(b -> 'progress_page'), 'null') <> 'null' then
    if v_status <> 'reading' or jsonb_typeof(b -> 'progress_page') <> 'number'
       or b ->> 'progress_page' !~ '^[0-9]{1,5}$' then
      return false;
    end if;
    v_page := (b ->> 'progress_page')::integer;
    if v_page not between 1 and 10000 then
      return false;
    end if;
  end if;
  if coalesce(jsonb_typeof(b -> 'page_count'), 'null') <> 'null' then
    if v_status <> 'reading' or v_page is null or jsonb_typeof(b -> 'page_count') <> 'number'
       or b ->> 'page_count' !~ '^[0-9]{1,5}$' then
      return false;
    end if;
    v_pages := (b ->> 'page_count')::integer;
    if v_pages not between 1 and 10000 or v_page > v_pages then
      return false;
    end if;
  end if;

  -- finished: stars and one line
  if coalesce(jsonb_typeof(b -> 'rating'), 'null') <> 'null'
     and (v_status <> 'finished' or jsonb_typeof(b -> 'rating') <> 'number' or b ->> 'rating' !~ '^[1-5]$') then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'verdict'), 'null') <> 'null'
     and (v_status <> 'finished' or jsonb_typeof(b -> 'verdict') <> 'string'
          or char_length(b ->> 'verdict') not between 1 and 140) then
    return false;
  end if;

  -- quote: the passage (required) and its page
  if v_status = 'quote' then
    if jsonb_typeof(b -> 'quote') is distinct from 'string' or char_length(b ->> 'quote') not between 1 and 400 then
      return false;
    end if;
  elsif coalesce(jsonb_typeof(b -> 'quote'), 'null') <> 'null' then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'quote_page'), 'null') <> 'null'
     and (v_status <> 'quote' or jsonb_typeof(b -> 'quote_page') <> 'number'
          or b ->> 'quote_page' !~ '^[0-9]{1,5}$' or (b ->> 'quote_page')::integer not between 1 and 10000) then
    return false;
  end if;

  return true;
end;
$$;

revoke all on function public.message_book_valid(jsonb) from public, anon;
grant execute on function public.message_book_valid(jsonb) to authenticated;

comment on function public.message_book_valid(jsonb) is
  'Whether a messages.book payload is a book card: status reading | finished | quote, title 1–200, author ≤ 200, cover '
  '^books/[0-9a-f]{32}\.(jpg|png|webp)$, ISBN, progress_page 1–10000 (reading only) and page_count at least that, '
  'rating 1–5 and verdict ≤ 140 (finished only), quote 1–400 (required for a passage, else absent) and quote_page '
  '1–10000 (passage only); no other keys; a JSON null is absent. Immutable: the messages check asks it.';

alter table public.messages drop constraint messages_kind_known;
alter table public.messages
  add constraint messages_kind_known check (kind in ('text', 'phone_share', 'system', 'media', 'book')) not valid,
  add constraint messages_book_shape check (
    (kind = 'book') = (book is not null)
    and (book is null or public.message_book_valid(book))
    and (kind <> 'book' or char_length(body) <= 2000)) not valid;
alter table public.messages validate constraint messages_kind_known;
alter table public.messages validate constraint messages_book_shape;

-- ------------------------------------------------------------------ sending

-- As in 20270502120000_chat_groups.sql, plus the book card (p_book, last, so every caller stays as it is).
drop function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid);

create function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid,
  p_media_kind text default null, p_media_path text default null,
  p_media_width integer default null, p_media_height integer default null,
  p_media_url text default null,
  p_media_duration_ms integer default null, p_media_peaks smallint[] default null,
  p_reply_to uuid default null,
  p_book jsonb default null)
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

  if not public.conversation_writable(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The conversation's lock, then the gate again: an admin removing her (or a member leaving) holds this lock until the
  -- change is committed (group_system_line), so a message that passed the gate while it was still running waits here and
  -- is refused, not written after the member is gone. The first look spares a stranger a place in the queue.
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));
  if not public.conversation_writable(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The message she answers has to be one of this conversation's: a quote never
  -- reaches across conversations (nor at a message that is not there at all). In a
  -- group also one she may read: not before her window, not by a member across a block.
  if p_reply_to is not null
     and not (case when exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group')
                   then exists (select 1 from public.group_messages_readable(p_conversation, p_reply_to, p_one => true))
                   else exists (select 1 from public.messages m
                                 where m.id = p_reply_to and m.conversation_id = p_conversation) end) then
    raise exception 'message_reply_unavailable' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.messages
       where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'message_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at,
                               media_kind, media_path, media_width, media_height, media_url,
                               media_duration_ms, media_peaks, reply_to, book)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height, p_media_url,
          p_media_duration_ms, p_media_peaks, p_reply_to, p_book)
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid, jsonb)
  from public, anon, authenticated;

-- A book card into a conversation she may write into (1:1 or group: the gate is post_message's). p_book is the card as
-- the app builds it (`bookPayload` in data/bookMoment.ts: the cover already our copy, kept by the Edge Function books
-- before the job is queued); nulls are dropped and the strings trimmed before the shape is checked. p_body is her
-- optional words (≤ 2000). Idempotent on p_client_id like every message.
create function public.send_book(
  p_conversation uuid, p_book jsonb, p_body text, p_client_id uuid, p_reply_to uuid default null)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_book jsonb;
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r');
  v_key text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'book' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'message_too_long' using errcode = 'check_violation';
  end if;
  if p_book is null or jsonb_typeof(p_book) <> 'object' then
    raise exception 'message_book_invalid' using errcode = 'check_violation';
  end if;

  v_book := jsonb_strip_nulls(p_book);
  foreach v_key in array array['title', 'author', 'verdict', 'quote'] loop
    if jsonb_typeof(v_book -> v_key) = 'string' then
      v_book := jsonb_set(v_book, array[v_key], to_jsonb(btrim(v_book ->> v_key, E' \t\n\r')));
    end if;
  end loop;
  -- an empty author or verdict is none
  foreach v_key in array array['author', 'verdict'] loop
    if v_book ->> v_key = '' then
      v_book := v_book - v_key;
    end if;
  end loop;
  -- the ISBN as the Feed keeps it: digits and X only (the search may send it with hyphens)
  if jsonb_typeof(v_book -> 'isbn') = 'string' then
    v_key := regexp_replace(v_book ->> 'isbn', '[^0-9Xx]', '', 'g');
    v_book := case when v_key = '' then v_book - 'isbn' else jsonb_set(v_book, '{isbn}', to_jsonb(v_key)) end;
  end if;
  if not public.message_book_valid(v_book) then
    raise exception 'message_book_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'book', v_body, p_client_id, p_reply_to => p_reply_to, p_book => v_book);
end;
$$;

comment on function public.send_book(uuid, jsonb, text, uuid, uuid) is
  'The caller posts a book card into a conversation she may write into (1:1 or a group she is in): p_book {status: reading | '
  'finished | quote, title, author?, cover?, isbn?, progress_page?, page_count?, rating?, verdict?, quote?, quote_page?} '
  '(message_book_valid), p_body her optional words (≤ 2000), p_reply_to the message it answers or null. Idempotent on '
  'p_client_id like every message; the same rate limit. Raises message_book_invalid, message_too_long, '
  'message_conversation_unavailable, message_reply_unavailable, message_rate_limited, message_client_id_required, '
  'message_client_id_reused, not_signed_in.';

revoke all on function public.send_book(uuid, jsonb, text, uuid, uuid) from public, anon;
grant execute on function public.send_book(uuid, jsonb, text, uuid, uuid) to authenticated;

-- --------------------------------------------------------------------- push

alter table public.push_events drop constraint push_events_media;
alter table public.push_events
  add constraint push_events_media check (media is null or media in
    ('image', 'gif', 'voice', 'book_reading', 'book_finished', 'book_quote')) not valid;
alter table public.push_events validate constraint push_events_media;

comment on column public.push_events.media is
  'A message with a picture, a recording or a book card: image | gif | voice | book_reading | book_finished | book_quote, '
  'so the push says "… hat dir ein Foto geschickt." / "… hat ihren Lesestand geteilt." Null otherwise.';

-- As in 20270502120000_chat_groups.sql (a group's message is no push yet: G5), plus the book card's kind.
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
    if v.kind = 'group' then
      return null;
    end if;
    perform public.push_enqueue(
      case when v.member_a = new.sender_id then v.member_b
           when v.member_b = new.sender_id then v.member_a end,
      'message', new.sender_id, new.conversation_id,
      case when new.kind = 'media' then new.media_kind
           when new.kind = 'book' then 'book_' || (new.book ->> 'status') end);
  exception when others then
    raise warning 'push: message % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- As in 20270503120000_chat_groups_around.sql, plus last_book: the card of a last message of kind book, taken from the very row
-- the preview is drawn from (a group's through group_messages_readable: her window, blocks and hidden members apply).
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

  select coalesce(jsonb_agg(x.j order by x.at desc, x.id), '[]'::jsonb)
    into v_conversations
    from (
      select to_jsonb(r) || jsonb_build_object('kind', 'direct') as j, r.last_message_at as at, r.conversation_id as id
        from (
          select v.id as conversation_id,
                 p.id as member_id, p.name, p.avatar_path, p.updated_at,
                 coalesce(a.is_host, false) as is_host,
                 public.conversation_departed(v) as departed,
                 v.last_message_at,
                 l.kind as last_kind,
                 l.media_kind as last_media_kind,
                 case when l.kind = 'book' then l.book end as last_book,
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
              select m.kind, m.body, m.created_at, m.sender_id, m.media_kind, m.book from public.messages m
               where m.conversation_id = v.id
               order by m.created_at desc, m.id desc limit 1) l on true
           -- Hers to write into (connected or the host's, visible both ways), or
           -- departed and hers to read.
           where v_uid in (v.member_a, v.member_b)
             and public.conversation_party(v.id)
        ) r
      union all
      select jsonb_build_object(
               'kind', 'group',
               'conversation_id', g.conversation_id,
               'title', g.title,
               'photo_path', g.photo_path,
               'book_cover', g.book ->> 'cover',
               'faces', f.faces,
               'member_count', f.n,
               'last_message_at', coalesce(l.created_at, g.created_at),
               'last_kind', l.kind,
               'last_media_kind', l.media_kind,
               'last_book', case when l.kind = 'book' then l.book end,
               'last_body', case when l.kind = 'text' then left(l.body, 200)
                                 when l.kind = 'system' then l.body end,
               'last_at', l.created_at,
               'last_mine', coalesce(l.sender_id = v_uid, false),
               'last_sender_id', l.sender_id,
               'last_sender_name', split_part(sp.name, ' ', 1),
               'last_actor_id', l.actor_id,
               'last_actor_name', split_part(ap.name, ' ', 1),
               'last_subject_id', l.subject_id,
               'last_subject_name', split_part(bp.name, ' ', 1),
               'unread', u.n,
               'muted', coalesce(me.muted_until > now(), false)) as j,
             coalesce(l.created_at, g.created_at) as at,
             g.conversation_id as id
        from public.chat_group_members me
        join public.chat_groups g on g.conversation_id = me.conversation_id
        left join lateral (
          select r.* from public.group_messages_readable(g.conversation_id, null, null, null, 1) r) l on true
        left join public.profiles sp on sp.id = l.sender_id
        left join public.profiles ap on ap.id = l.actor_id
        left join public.profiles bp on bp.id = l.subject_id
        join public.conversations cv on cv.id = g.conversation_id
        cross join lateral (
          -- A cursor at or after the conversation's newest message (hidden ones included): nothing to count, and the
          -- read of the window is spared. Otherwise counted up to the cap, inside the one rule.
          select case when me.last_read_at >= cv.last_message_at then 0
                      else (select count(*)::int
                              from public.group_messages_readable(g.conversation_id, p_after => me.last_read_at,
                                     p_limit => 100, p_not_by => v_uid, p_no_system => true)) end as n) u
        cross join lateral (
          select count(*)::int as n,
                 coalesce(to_jsonb((array_agg(jsonb_build_object(
                          'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at)
                        order by x.joined_at, p.name, p.id) filter (where p.id <> v_uid))[1:2]), '[]'::jsonb) as faces
            from public.chat_group_members x
            join public.profiles p on p.id = x.member_id
           where x.conversation_id = g.conversation_id and x.left_at is null
             and public.visible_between(v_uid, x.member_id)
             and (x.member_id = v_uid or not public.profile_hidden(x.member_id))) f
       where me.member_id = v_uid and me.left_at is null
         and public.group_member_active(me.conversation_id, me.member_id)
    ) x;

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
    -- A call's open invitations (G6): rows beside the requests, here.
    'invitations', '[]'::jsonb,
    'unread_total', (select coalesce(sum((e ->> 'unread')::int), 0)
                       from jsonb_array_elements(v_conversations) e
                      where not coalesce((e ->> 'muted')::boolean, false))
  );
end;
$$;

-- ------------------------------------------------------------------ export

-- As in 20270503120000_chat_groups_around.sql, plus the book card's payload on a message (1:1 and her own group messages).
create or replace function public.export_my_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $$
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
               'city2', p.city2, 'lat2', p.lat2, 'lng2', p.lng2,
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
               'sub_range', p.sub_range, 'sub_count', p.sub_count, 'dream_city', p.dream_city,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'recommended_book', (
      select jsonb_build_object(
               'title', r.title, 'author', r.author, 'cover', r.cover, 'isbn', r.isbn, 'blurb', r.blurb, 'note', r.note,
               'created_at', r.created_at, 'updated_at', r.updated_at)
        from public.recommended_books r
       where r.profile_id = v_uid),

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
               'name', public.weekend_name(w.title, w.volume),
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, public.weekend_name(w.title, w.volume))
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
                          'reply_to', m.reply_to,
                          -- A book card (G7): its payload as it was sent, null for any other kind.
                          'book', case when m.kind = 'book' then m.book end)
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
        join public.conversations c on c.id = m.conversation_id and c.kind <> 'group'
       where r.account_id = v_uid), '[]'::jsonb),

    -- Her groups, those she left too: when she came in and went, her role, and in each only what she herself wrote and
    -- reacted to (what the others said is theirs). A message of hers stays in the group after she left.
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', g.conversation_id,
               'title', g.title,
               'history', g.history,
               'created_by_me', g.created_by is not distinct from v_uid,
               'created_at', g.created_at,
               'role', gm.role,
               'joined_at', gm.joined_at,
               'left_at', gm.left_at,
               'left_reason', gm.left_reason,
               'muted_until', gm.muted_until,
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'kind', m.kind,
                          'body', m.body,
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height,
                                     'duration_ms', m.media_duration_ms, 'peaks', m.media_peaks) end,
                          'created_at', m.created_at,
                          'reply_to', m.reply_to,
                          -- A book card (G7): its payload as it was sent, null for any other kind.
                          'book', case when m.kind = 'book' then m.book end)
                        order by m.created_at, m.id)
                   from public.messages m
                  where m.conversation_id = g.conversation_id and m.sender_id = v_uid), '[]'::jsonb),
               'reactions', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'message_created_at', m.created_at,
                          'message_from_me', m.sender_id is not distinct from v_uid,
                          'emoji', r.emoji,
                          'created_at', r.created_at)
                        order by r.created_at, r.message_id)
                   from public.message_reactions r
                   join public.messages m on m.id = r.message_id
                  where m.conversation_id = g.conversation_id and r.account_id = v_uid), '[]'::jsonb))
             order by gm.joined_at, g.conversation_id)
        from public.chat_group_members gm
        join public.chat_groups g on g.conversation_id = gm.conversation_id
       where gm.member_id = v_uid), '[]'::jsonb),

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
                                'feed_pinned', n.feed_pinned, 'feed_friend_posts', n.feed_friend_posts, 'orga_mail', n.orga_mail,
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
               'images', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'position', i.position, 'kind', i.media_kind, 'path', i.path,
                          'width', i.width, 'height', i.height)
                        order by i.position)
                   from public.feed_post_images i
                  where i.post_id = p.id), '[]'::jsonb),
               'created_at', p.created_at,
               'edited_at', p.edited_at,
               'pinned', p.pinned_at is not null,
               'hidden_by_orga', p.hidden_at is not null,
               'book', case when p.kind = 'book' then (
                 select jsonb_build_object(
                          'status', b.status, 'title', b.book_title, 'author', b.book_author, 'cover', b.book_cover,
                          'isbn', b.book_isbn, 'blurb', b.book_blurb,
                          'progress_page', b.progress_page, 'page_count', b.page_count,
                          'rating', b.rating, 'verdict', b.verdict, 'starts_on', b.starts_on,
                          'quote', b.quote, 'quote_page', b.quote_page,
                          'joiners', (select count(*)::int from public.feed_book_joins j where j.post_id = b.post_id))
                   from public.feed_book_posts b
                  where b.post_id = p.id) end,
               'poll', case when p.kind = 'poll' then (
                 select jsonb_build_object(
                          'question', f.question, 'multi', f.multi, 'ends_at', f.ends_at, 'closed_at', f.closed_at,
                          'options', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'label', o.label, 'book_title', o.book_title, 'book_author', o.book_author,
                                     'book_cover', o.book_cover,
                                     'votes', (select count(*)::int from public.feed_poll_votes v where v.option_id = o.id))
                                   order by o.position)
                              from public.feed_poll_options o
                             where o.post_id = f.post_id), '[]'::jsonb))
                   from public.feed_polls f
                  where f.post_id = p.id) end)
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
               'gif_url', case when c.deleted_at is null then c.media_url end,
               'created_at', c.created_at,
               'edited_at', c.edited_at,
               'deleted', c.deleted_at is not null,
               'hidden_by_orga', c.hidden_at is not null)
             order by c.created_at, c.id)
        from public.feed_comments c
        join public.feed_posts p on p.id = c.post_id
        left join public.profiles pa on pa.id = p.author_id
       where c.author_id = v_uid), '[]'::jsonb),

    'feed_poll_votes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'question', f.question,
               'option', coalesce(o.label, o.book_title),
               'option_author', o.book_author,
               'created_at', v.created_at)
             order by v.created_at, v.option_id)
        from public.feed_poll_votes v
        join public.feed_poll_options o on o.id = v.option_id
        join public.feed_polls f on f.post_id = v.post_id
        join public.feed_posts p on p.id = v.post_id
        left join public.profiles pa on pa.id = p.author_id
       where v.voter_id = v_uid), '[]'::jsonb),

    'feed_book_joins', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'book_title', b.book_title,
               'book_author', b.book_author,
               'created_at', j.created_at)
             order by j.created_at, j.post_id)
        from public.feed_book_joins j
        join public.feed_book_posts b on b.post_id = j.post_id
        join public.feed_posts p on p.id = j.post_id
        left join public.profiles pa on pa.id = p.author_id
       where j.account_id = v_uid), '[]'::jsonb)
  );
end;
$$;

do $comment$
begin
  execute format('comment on function public.export_my_data() is %L',
    obj_description('public.export_my_data()'::regprocedure, 'pg_proc')
    || ' A message that is a book card (G7) lists its payload as "book" (status, title, author, cover path, ISBN, page, stars, verdict, passage), null on any other message.');
end;
$comment$;
