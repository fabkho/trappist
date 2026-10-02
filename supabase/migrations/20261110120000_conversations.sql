-- Conversations and messages (spec 4.4, §5; #15, #16).
--
-- One conversation per connected pair, created by the database the moment a
-- connection becomes `accepted` (the trigger below; never for pending, declined
-- or withdrawn requests), opened by a `system` message. Members never write
-- either table: everything goes through security-definer functions, which hold
-- the rules, and the two members of the pair read through one rule,
-- conversation_party().
--
--   send_message(conversation, body, client_id)   a text, ≤ 2000 characters,
--                                   idempotent on (sender, client_id), 30 a minute.
--   mark_read(conversation, up_to)  her side has read the other's messages up to then.
--   conversation_messages(conversation, before, limit, after)
--                                   a page, newest first (50 by default).
--   inbox()                         her conversations by last activity, her pending
--                                   requests both ways, her unread total.
--   inbox_summary()                 just the counts, for the tab dot.
--   conversation_with(member)       the conversation id with a member, or null.
--   conversation_info(conversation) who the conversation is with (the chat's head).
--
-- Every refusal is an exception whose message is a key (message_*), turned into
-- German by web/app/data/chat.ts like the connection keys are.
--
-- Who may see whom stays one rule. member_visible(id) asked only from the
-- caller's side; a conversation needs it both ways (a block, #19, by either of
-- the two ends it), so the rule moves into visible_between(viewer, member),
-- which only the database may call, and member_visible() becomes its
-- caller-side form. Blocks join visible_between() and every read path follows.

-- ------------------------------------------------------------ visible_between

create or replace function public.visible_between(p_viewer uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  -- The one rule. Blocked/blocking pairs (#19) are added to this expression.
  select public.profile_is_complete(p_viewer) and public.profile_is_complete(p_member);
$$;

comment on function public.visible_between(uuid, uuid) is
  'Whether p_viewer may see p_member as a member: both profiles complete (spec 4.1 U5). The one place the '
  'gate is decided; blocks (#19) join here. Not callable by members (nobody may ask about a pair she is '
  'not part of): they ask member_visible(id), its caller-side form.';

revoke all on function public.visible_between(uuid, uuid) from public, anon, authenticated;

create or replace function public.member_visible(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.visible_between(auth.uid(), p_id);
$$;

comment on function public.member_visible(uuid) is
  'Whether the caller may see member p_id as a member: visible_between(caller, p_id), i.e. both profiles '
  'complete (spec 4.1 U5); blocks (#19) join visible_between. True for herself once she is complete. '
  'Takes no viewer argument on purpose: nobody can ask it about a pair she is not part of.';

-- ------------------------------------------------------------------ tables

create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  -- An accepted connection keeps its id (no function changes an accepted row);
  -- the cascade on update is there for anything that ever does.
  connection_id   uuid not null unique references public.connections on delete cascade on update cascade,
  created_at      timestamptz not null default now(),
  -- The newest message's time, kept by a trigger on messages: the inbox's order.
  last_message_at timestamptz not null default now()
);

comment on table public.conversations is
  'One per accepted connection (spec 5), created by the database when the connection is accepted, opened '
  'by a system message. Read by the two members of the pair only (conversation_party); written only by '
  'the database.';

create index conversations_last_message_idx on public.conversations (last_message_at desc);

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations on delete cascade,
  -- Null for a system message; (M4) a deleted account leaves her messages anonymous.
  sender_id       uuid references public.profiles on delete set null,
  kind            text not null default 'text',
  -- text: what she wrote (trimmed, 1–2000 characters); phone_share: the number
  -- as it was stored when she shared it (E.164, a snapshot); system: a key the
  -- app words ('connected' → "Ihr seid jetzt verbunden.").
  body            text not null,
  -- Made by the device before it sends, so a retried send is the same message.
  client_id       uuid,
  created_at      timestamptz not null default now(),
  -- When the other member read it (mark_read). Never set on her own messages.
  read_at         timestamptz,
  constraint messages_kind_known check (kind in ('text', 'phone_share', 'system')),
  constraint messages_text_length check (kind <> 'text' or char_length(body) between 1 and 2000),
  constraint messages_phone_e164 check (kind <> 'phone_share' or body ~ '^\+[1-9][0-9]{6,14}$'),
  constraint messages_system_key check (kind <> 'system' or (body in ('connected') and sender_id is null)),
  constraint messages_client_id check (kind = 'system' or client_id is not null),
  constraint messages_client_once unique (sender_id, client_id)
);

comment on table public.messages is
  'A conversation''s messages (spec 5): text | phone_share (body = the number at the moment she shared it) '
  '| system (body = a key: connected). client_id is the device''s, unique per sender, so a retried send never '
  'doubles. Read by the two members of the pair only; written only through send_message / share_phone / '
  'mark_read and the database''s own triggers.';
comment on column public.messages.body is
  'text: the message (1–2000 characters, trimmed). phone_share: the shared number, E.164, a snapshot. '
  'system: a key the app words; connected → "Ihr seid jetzt verbunden."';
comment on column public.messages.read_at is
  'When the other member marked it read (mark_read). Null while unread; never set on system messages.';

create index messages_conversation_idx on public.messages (conversation_id, created_at desc);
-- The rate limit counts her messages of the last minute.
create index messages_sender_idx on public.messages (sender_id, created_at desc);

-- ------------------------------------------------------- conversation_party

-- The other end of a connection, from one of its two members.
create or replace function public.connection_other(c public.connections, p_member uuid)
returns uuid
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case when c.requester_id = p_member then c.addressee_id
              when c.addressee_id = p_member then c.requester_id end;
$$;

revoke all on function public.connection_other(public.connections, uuid) from public, anon, authenticated;

-- The other member of a conversation the caller may use, or null: the
-- connection is accepted, she is one of its two, and the two may see each
-- other both ways. Everything about conversations asks this.
create or replace function public.conversation_partner(p_conversation uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.connection_other(c, auth.uid())
    from public.conversations v
    join public.connections c on c.id = v.connection_id
   where v.id = p_conversation
     and c.status = 'accepted'
     and auth.uid() in (c.requester_id, c.addressee_id)
     and public.visible_between(auth.uid(), public.connection_other(c, auth.uid()))
     and public.visible_between(public.connection_other(c, auth.uid()), auth.uid());
$$;

comment on function public.conversation_partner(uuid) is
  'The other member of conversation p_conversation if the caller may use it (accepted connection, she is a '
  'party, visible both ways), else null.';

revoke all on function public.conversation_partner(uuid) from public, anon, authenticated;

create or replace function public.conversation_party(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.conversation_partner(p_conversation) is not null;
$$;

comment on function public.conversation_party(uuid) is
  'Whether the caller may read and write conversation p_conversation: one of the two members of its '
  'accepted connection, the two visible to each other both ways (blocks, #19, end it there). The only rule '
  'the policies on conversations and messages ask.';

revoke all on function public.conversation_party(uuid) from public, anon;
grant execute on function public.conversation_party(uuid) to authenticated;

-- ------------------------------------------------------------------------ RLS

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Supabase's defaults hand a new table to everyone. Reading is the two
-- members' only; nobody writes except through the functions.
revoke all on public.conversations, public.messages from anon, authenticated;
grant select on public.conversations, public.messages to authenticated;

create policy conversations_select_parties on public.conversations
  for select to authenticated using (public.conversation_party(id));

create policy messages_select_parties on public.messages
  for select to authenticated using (public.conversation_party(conversation_id));

-- ------------------------------------------------- created on accept, ordered

create or replace function public.connections_open_conversation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_id uuid;
begin
  insert into public.conversations (connection_id, created_at, last_message_at)
  values (new.id, coalesce(new.responded_at, now()), coalesce(new.responded_at, now()))
  on conflict (connection_id) do nothing
  returning id into v_id;

  -- Only a new conversation is opened; one that already exists (the pair was
  -- put back to pending by hand and accepted again) keeps its history.
  if v_id is not null then
    insert into public.messages (conversation_id, sender_id, kind, body, created_at)
    values (v_id, null, 'system', 'connected', coalesce(new.responded_at, now()));
  end if;
  return null;
end;
$$;

revoke all on function public.connections_open_conversation() from public, anon, authenticated;

-- Insert too: a connection written accepted straight away (the seed) gets its
-- conversation like an accepted request does.
create trigger connections_open_conversation
  after insert or update of status on public.connections
  for each row
  when (new.status = 'accepted')
  execute function public.connections_open_conversation();

create or replace function public.messages_touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  update public.conversations
     set last_message_at = greatest(last_message_at, new.created_at)
   where id = new.conversation_id;
  return null;
end;
$$;

revoke all on function public.messages_touch_conversation() from public, anon, authenticated;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.messages_touch_conversation();

-- Pairs that were connected before conversations existed get theirs now.
insert into public.conversations (connection_id, created_at, last_message_at)
select c.id, coalesce(c.responded_at, c.created_at), coalesce(c.responded_at, c.created_at)
  from public.connections c
 where c.status = 'accepted'
on conflict (connection_id) do nothing;

insert into public.messages (conversation_id, sender_id, kind, body, created_at)
select v.id, null, 'system', 'connected', v.created_at
  from public.conversations v
 where not exists (select 1 from public.messages m where m.conversation_id = v.id and m.kind = 'system');

-- ------------------------------------------------------------ post_message

-- What send_message() and share_phone() share: the party, the idempotency, the
-- rate limit, the row. Only the database calls it.
create or replace function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid)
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

  -- One send at a time per member: the limit cannot be raced past, and two
  -- tries of the same message meet one row rather than a unique violation.
  perform pg_advisory_xact_lock(hashtextextended('message_sender:' || v_uid::text, 0));

  -- Sent already (a retry after a lost answer): the same row, whatever has
  -- happened since. Before any other rule, so a retry never turns into a refusal.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> p_kind then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  -- No such conversation, not hers, not (or no longer) connected, or the two
  -- cannot see each other: all the same refusal.
  if public.conversation_partner(p_conversation) is null then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.messages
       where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'message_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body, client_id)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id)
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.post_message(uuid, text, text, uuid) from public, anon, authenticated;

-- ------------------------------------------------------------ send_message

create or replace function public.send_message(p_conversation uuid, p_body text, p_client_id uuid)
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
  return public.post_message(p_conversation, 'text', v_body, p_client_id);
end;
$$;

comment on function public.send_message(uuid, text, uuid) is
  'The caller writes into a conversation she is a party of; returns the message row. Body trimmed, '
  '1–2000 characters. Idempotent on p_client_id: sending the same client_id again returns the first row. '
  'Raises message_empty, message_too_long, message_conversation_unavailable (none, not hers, not connected, '
  'not visible both ways), message_rate_limited (30 per sender per minute), message_client_id_required, '
  'message_client_id_reused (the id belongs to another conversation), not_signed_in.';

revoke all on function public.send_message(uuid, text, uuid) from public, anon;
grant execute on function public.send_message(uuid, text, uuid) to authenticated;

-- --------------------------------------------------------------- mark_read

create or replace function public.mark_read(p_conversation uuid, p_up_to timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.conversation_partner(p_conversation) is null then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The other member's messages only: never her own, never a system line.
  update public.messages
     set read_at = now()
   where conversation_id = p_conversation
     and sender_id <> v_uid
     and read_at is null
     and created_at <= coalesce(p_up_to, now());
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.mark_read(uuid, timestamptz) is
  'The caller has read the other member''s messages in p_conversation up to p_up_to (default: now); sets '
  'their read_at, never on her own messages. Returns how many were newly read. Raises '
  'message_conversation_unavailable, not_signed_in.';

revoke all on function public.mark_read(uuid, timestamptz) from public, anon;
grant execute on function public.mark_read(uuid, timestamptz) to authenticated;

-- --------------------------------------------------- conversation_messages

create or replace function public.conversation_messages(
  p_conversation uuid,
  p_before timestamptz default null,
  p_limit integer default 50,
  p_after timestamptz default null)
returns setof public.messages
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.conversation_partner(p_conversation) is null then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  return query
    select * from public.messages m
     where m.conversation_id = p_conversation
       and (p_before is null or m.created_at < p_before)
       and (p_after is null or m.created_at > p_after)
     order by m.created_at desc, m.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

comment on function public.conversation_messages(uuid, timestamptz, integer, timestamptz) is
  'A page of p_conversation, newest first: messages older than p_before (null: the newest) and newer than '
  'p_after (null: no bound; the catch-up after a reconnect), at most p_limit (default 50, 1–200). Raises '
  'message_conversation_unavailable, not_signed_in.';

revoke all on function public.conversation_messages(uuid, timestamptz, integer, timestamptz) from public, anon;
grant execute on function public.conversation_messages(uuid, timestamptz, integer, timestamptz) to authenticated;

-- ------------------------------------------------------- conversation_with

create or replace function public.conversation_with(p_member uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select v.id
    from public.connections c
    join public.conversations v on v.connection_id = c.id
   where least(c.requester_id, c.addressee_id) = least(auth.uid(), p_member)
     and greatest(c.requester_id, c.addressee_id) = greatest(auth.uid(), p_member)
     and public.conversation_party(v.id);
$$;

comment on function public.conversation_with(uuid) is
  'The id of the caller''s conversation with p_member ("Nachricht" in the profile sheet), or null when they '
  'are not connected (or cannot see each other).';

revoke all on function public.conversation_with(uuid) from public, anon;
grant execute on function public.conversation_with(uuid) to authenticated;

-- ------------------------------------------------------- conversation_info

create or replace function public.conversation_info(p_conversation uuid)
returns table (
  conversation_id uuid,
  member_id       uuid,
  name            text,
  avatar_path     text,
  updated_at      timestamptz
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p_conversation, p.id, p.name, p.avatar_path, p.updated_at
    from public.profiles p
   where p.id = public.conversation_partner(p_conversation);
$$;

comment on function public.conversation_info(uuid) is
  'Who the caller''s conversation p_conversation is with: member_id, name, avatar_path (+ updated_at as its '
  'version). No row when it is not hers to use.';

revoke all on function public.conversation_info(uuid) from public, anon;
grant execute on function public.conversation_info(uuid) to authenticated;

-- ------------------------------------------------------------------- inbox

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
             v.last_message_at,
             l.kind as last_kind,
             -- A text's first 200 characters; a shared number never goes into
             -- the list (the preview says "Telefonnummer geteilt"); a system
             -- line is its key.
             case when l.kind = 'text' then left(l.body, 200)
                  when l.kind = 'system' then l.body end as last_body,
             l.created_at as last_at,
             coalesce(l.sender_id = v_uid, false) as last_mine,
             (select count(*)::int from public.messages u
               where u.conversation_id = v.id and u.sender_id <> v_uid and u.read_at is null) as unread
        from public.conversations v
        join public.connections c on c.id = v.connection_id
        join public.profiles p on p.id = public.connection_other(c, v_uid)
        left join lateral (
          select m.kind, m.body, m.created_at, m.sender_id from public.messages m
           where m.conversation_id = v.id
           order by m.created_at desc, m.id desc limit 1) l on true
       where c.status = 'accepted'
         and v_uid in (c.requester_id, c.addressee_id)
         and public.visible_between(v_uid, p.id)
         and public.visible_between(p.id, v_uid)
    ) r;

  -- Requests as connection_view() tells them to her: a decline stays
  -- `requested` for the member who asked and is gone for the one who declined.
  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_incoming
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.requester_id
       where c.addressee_id = v_uid
         and public.connection_view(c, v_uid) = 'incoming'
         and public.visible_between(v_uid, p.id)
    ) r;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_outgoing
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.addressee_id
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
  'avatar_path, updated_at, last_message_at, last_kind, last_body (text: first 200 characters; system: its '
  'key; phone_share: null), last_at, last_mine, unread}] by last activity; incoming and outgoing pending '
  'requests [{connection_id, member_id, name, avatar_path, updated_at, city, requested_at}], newest first '
  '(a decline is never revealed: outgoing keeps it, incoming drops it); unread_total.';

revoke all on function public.inbox() from public, anon;
grant execute on function public.inbox() to authenticated;

create or replace function public.inbox_summary()
returns table (unread_total integer, unread_conversations integer, incoming_requests integer)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with mine as (
    select v.id, public.connection_other(c, auth.uid()) as other
      from public.conversations v
      join public.connections c on c.id = v.connection_id
     where c.status = 'accepted' and auth.uid() in (c.requester_id, c.addressee_id)
  ), visible as (
    select id from mine
     where public.visible_between(auth.uid(), other) and public.visible_between(other, auth.uid())
  ), unread as (
    select m.conversation_id, count(*)::int as n
      from public.messages m
     where m.conversation_id in (select id from visible)
       and m.sender_id <> auth.uid() and m.read_at is null
     group by m.conversation_id
  )
  select coalesce((select sum(n)::int from unread), 0),
         (select count(*)::int from unread),
         (select count(*)::int from public.connections c
           where c.addressee_id = auth.uid()
             and public.connection_view(c, auth.uid()) = 'incoming'
             and public.visible_between(auth.uid(), c.requester_id));
$$;

comment on function public.inbox_summary() is
  'The tab dot''s counts for the caller: unread_total (messages from the other member not yet read), '
  'unread_conversations, incoming_requests (pending, addressed to her). Always one row.';

revoke all on function public.inbox_summary() from public, anon;
grant execute on function public.inbox_summary() to authenticated;
