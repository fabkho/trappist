-- Deleting an account (spec 4.5, §5; #21).
--
-- delete_my_account() removes the member entirely: her auth user, and with it
-- (cascades) her profile, account, books, weekend links, connections, request
-- log, blocks both ways, reports about her, phone and notification settings.
-- Her photo is not the database's to remove: storage objects may only be
-- deleted through the Storage API (storage.protect_delete refuses a direct
-- delete, and a deleted row would leave the file behind), so the data layer
-- removes her `avatars/{id}/` folder first, then calls this (web/app/data/account.ts).
--
-- What she wrote stays with the members she wrote it to, without her:
--
--   * Conversations outlive a member. They now name their two members
--     themselves (member_a, member_b; set null when one is deleted) and their
--     connection is set null when it goes, instead of taking the conversation
--     with it. A conversation without a connection is "departed": the member
--     who is left still reads it (conversation_party), it stays in her inbox
--     (member_id null, departed: true; the app says "Gelöschtes Mitglied"),
--     and nobody writes into it any more (conversation_partner is null, so
--     send_message and share_phone refuse it as message_conversation_unavailable).
--     When the second member goes too, the conversation goes with her.
--   * Her messages are anonymised the moment her profile is deleted, by a
--     trigger, so any way of deleting a member (this function, the dashboard,
--     the sweep of the test suites) does the same: sender_id becomes null and
--     a shared number's body is cleared (''). Texts keep their words.
--   * A conversation hidden by a block (either way) when she leaves is deleted
--     with her: it was invisible to both and could never be shown again.
--
-- Unread now means "a message that is not a system line and not hers", which
-- counts an anonymised message like any from the other member (it used to be
-- `sender_id <> her`, which a null sender drops out of).
--
-- The last admin cannot delete her account (account_last_admin): nobody could
-- read reports or make invite codes after her. She makes somebody else admin
-- first (or the owner does it in SQL, README).

-- ------------------------------------------------- conversations outlive her

alter table public.conversations
  add column member_a uuid references public.profiles on delete set null,
  add column member_b uuid references public.profiles on delete set null;

comment on column public.conversations.member_a is
  'One of the two members (the smaller id), null once she deleted her account. With member_b: who the '
  'conversation is between, also after the connection is gone.';
comment on column public.conversations.member_b is
  'The other of the two members (the greater id), null once she deleted her account.';

update public.conversations v
   set member_a = least(c.requester_id, c.addressee_id),
       member_b = greatest(c.requester_id, c.addressee_id)
  from public.connections c
 where c.id = v.connection_id;

create index conversations_member_a_idx on public.conversations (member_a);
create index conversations_member_b_idx on public.conversations (member_b);

-- The connection may go (a member deleted her account) and the conversation stay.
alter table public.conversations
  alter column connection_id drop not null,
  drop constraint conversations_connection_id_fkey,
  add constraint conversations_connection_id_fkey foreign key (connection_id)
    references public.connections on delete set null on update cascade;

comment on column public.conversations.connection_id is
  'The accepted connection the conversation belongs to. Null once one of the two deleted her account: the '
  'conversation is then read-only for the member who is left (departed).';

comment on table public.conversations is
  'One per accepted connection (spec 5), created by the database when the connection is accepted, opened '
  'by a system message. Read by the two members of the pair only (conversation_party); written only by '
  'the database. Outlives a member who deletes her account (connection_id null): read-only for the other.';

create or replace function public.connections_open_conversation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_id uuid;
begin
  insert into public.conversations (connection_id, member_a, member_b, created_at, last_message_at)
  values (new.id, least(new.requester_id, new.addressee_id), greatest(new.requester_id, new.addressee_id),
          coalesce(new.responded_at, now()), coalesce(new.responded_at, now()))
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

-- ------------------------------------------------------------ anonymised

-- A shared number whose sender is gone is cleared; nothing else may be empty.
alter table public.messages
  drop constraint messages_phone_e164,
  add constraint messages_phone_e164
    check (kind <> 'phone_share' or body ~ '^\+[1-9][0-9]{6,14}$' or (sender_id is null and body = ''));

comment on column public.messages.sender_id is
  'Who wrote it. Null for a system message, and for every message of a member who deleted her account '
  '(anonymised; the app shows "Gelöschtes Mitglied").';

create or replace function public.profiles_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  -- Hidden by a block when she leaves: nobody can ever see it again. And one
  -- she was the last member of: nobody is left to read it.
  delete from public.conversations v
   where old.id in (v.member_a, v.member_b)
     and (v.connection_id is null or public.blocked_between(v.member_a, v.member_b));

  -- Everything else she wrote stays for the other member, without her.
  update public.messages
     set sender_id = null,
         body = case when kind = 'phone_share' then '' else body end
   where sender_id = old.id;
  return old;
end;
$$;

revoke all on function public.profiles_before_delete() from public, anon, authenticated;

create trigger profiles_before_delete
  before delete on public.profiles
  for each row execute function public.profiles_before_delete();

-- --------------------------------------------- who may read, who may write

-- Unchanged: the other member of a conversation the caller may write into
-- (accepted connection, visible both ways). A departed conversation has no
-- connection, so no partner: nobody writes into it.

create or replace function public.conversation_party(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.conversation_partner(p_conversation) is not null
      or exists (select 1 from public.conversations v
                  where v.id = p_conversation
                    and v.connection_id is null
                    and auth.uid() in (v.member_a, v.member_b));
$$;

comment on function public.conversation_party(uuid) is
  'Whether the caller may read conversation p_conversation: one of the two members of its accepted '
  'connection, the two visible to each other both ways (blocks, #19, hide it), or the member who is left '
  'after the other deleted her account (read-only: writing asks conversation_partner). The only rule the '
  'policies on conversations and messages ask.';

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
  if not public.conversation_party(p_conversation) then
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
  'p_after (null: no bound; the catch-up after a reconnect), at most p_limit (default 50, 1–200). Also for '
  'a departed conversation (read-only). Raises message_conversation_unavailable, not_signed_in.';

create or replace function public.mark_read(p_conversation uuid, p_up_to timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- Reading, not writing: also in a departed conversation.
  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The other member's messages only (anonymised ones included): never her
  -- own, never a system line.
  update public.messages
     set read_at = v_now
   where conversation_id = p_conversation
     and kind <> 'system'
     and sender_id is distinct from v_uid
     and read_at is null
     and created_at <= coalesce(p_up_to, v_now);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.mark_read(uuid, timestamptz) is
  'The caller has read the other member''s messages in p_conversation up to p_up_to (default: now, by the '
  'clock); sets their read_at, never on her own messages or a system line. Also in a departed conversation. '
  'Returns how many were newly read. Raises message_conversation_unavailable, not_signed_in.';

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
  -- A departed conversation is hers to read, with nobody on the other end:
  -- one row, member_id and the rest null.
  select v.id, p.id, p.name, p.avatar_path, p.updated_at
    from public.conversations v
    left join public.profiles p on p.id = public.conversation_partner(v.id)
   where v.id = p_conversation
     and public.conversation_party(v.id);
$$;

comment on function public.conversation_info(uuid) is
  'Who the caller''s conversation p_conversation is with: member_id, name, avatar_path (+ updated_at as its '
  'version). member_id and the rest null when the other member deleted her account (read-only). No row '
  'when it is not hers to read.';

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
             v.connection_id is null as departed,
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
               where u.conversation_id = v.id and u.kind <> 'system'
                 and u.sender_id is distinct from v_uid and u.read_at is null) as unread
        from public.conversations v
        left join public.connections c on c.id = v.connection_id
        left join public.profiles p on p.id = public.connection_other(c, v_uid)
        left join lateral (
          select m.kind, m.body, m.created_at, m.sender_id from public.messages m
           where m.conversation_id = v.id
           order by m.created_at desc, m.id desc limit 1) l on true
       where v_uid in (v.member_a, v.member_b)
         and (
           -- Connected, and the two can see each other (no block either way).
           (c.status = 'accepted'
            and v_uid in (c.requester_id, c.addressee_id)
            and public.visible_between(v_uid, p.id)
            and public.visible_between(p.id, v_uid))
           -- Or the other member deleted her account: read-only, still hers.
           or v.connection_id is null)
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
  'avatar_path, updated_at, departed, last_message_at, last_kind, last_body (text: first 200 characters; '
  'system: its key; phone_share: null), last_at, last_mine, unread}] by last activity (departed: the other '
  'member deleted her account; member_id, name, avatar_path, updated_at are null and it is read-only; a '
  'conversation across a block is not listed); incoming and outgoing pending requests [{connection_id, '
  'member_id, name, avatar_path, updated_at, city, requested_at}], newest first (a decline is never '
  'revealed: outgoing keeps it, incoming drops it); unread_total.';

create or replace function public.inbox_summary()
returns table (unread_total integer, unread_conversations integer, incoming_requests integer)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with visible as (
    select v.id
      from public.conversations v
      join public.connections c on c.id = v.connection_id
     where c.status = 'accepted' and auth.uid() in (c.requester_id, c.addressee_id)
       and public.visible_between(auth.uid(), public.connection_other(c, auth.uid()))
       and public.visible_between(public.connection_other(c, auth.uid()), auth.uid())
    union all
    select v.id
      from public.conversations v
     where v.connection_id is null and auth.uid() in (v.member_a, v.member_b)
  ), unread as (
    select m.conversation_id, count(*)::int as n
      from public.messages m
     where m.conversation_id in (select id from visible)
       and m.kind <> 'system' and m.sender_id is distinct from auth.uid() and m.read_at is null
     group by m.conversation_id
  )
  select coalesce((select sum(n)::int from unread), 0),
         (select count(*)::int from unread),
         (select count(*)::int from public.connections c
           where c.addressee_id = auth.uid()
             and public.connection_view(c, auth.uid()) = 'incoming'
             and public.visible_between(auth.uid(), c.requester_id));
$$;

-- ------------------------------------------------------------- realtime

-- message.new to the members of the conversation (both, or the one who is
-- left), never across a block. Sending is refused across a block anyway; this
-- keeps any other writer (the database's own lines) from crossing it.
create or replace function public.messages_broadcast_new()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.conversations;
begin
  select * into v from public.conversations where id = new.conversation_id;
  if v.id is null then
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  if v.member_a is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$$;

revoke all on function public.messages_broadcast_new() from public, anon, authenticated;

-- message.read likewise, now also in a departed conversation (to the member
-- who is left: her other devices).
create or replace function public.messages_broadcast_read()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  r record;
  v_payload jsonb;
begin
  -- One event per conversation and statement, however many rows mark_read() touched.
  for r in
    select n.conversation_id, max(n.created_at) as up_to, max(n.read_at) as read_at,
           v.member_a, v.member_b,
           -- Whoever did not write them read them; in a departed conversation
           -- (anonymised sender) the member who is left.
           (array_agg(case when n.sender_id is not null and n.sender_id = v.member_a then v.member_b
                           when n.sender_id is not null and n.sender_id = v.member_b then v.member_a
                           else coalesce(v.member_a, v.member_b) end))[1] as reader_id
      from new_rows n
      join old_rows o on o.id = n.id
      join public.conversations v on v.id = n.conversation_id
     where o.read_at is null and n.read_at is not null
     group by n.conversation_id, v.member_a, v.member_b
  loop
    if r.member_a is not null and r.member_b is not null and public.blocked_between(r.member_a, r.member_b) then
      continue;
    end if;
    v_payload := jsonb_build_object('conversation_id', r.conversation_id, 'reader_id', r.reader_id,
                                    'up_to', r.up_to, 'read_at', r.read_at);
    if r.member_a is not null then
      perform realtime.send(v_payload, 'message.read', public.member_topic(r.member_a), true);
    end if;
    if r.member_b is not null then
      perform realtime.send(v_payload, 'message.read', public.member_topic(r.member_b), true);
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.messages_broadcast_read() from public, anon, authenticated;

-- -------------------------------------------------------- delete_my_account

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.accounts where id = v_uid and role = 'admin') then
    -- Two admins leaving at once must not both pass the check below.
    perform pg_advisory_xact_lock(hashtextextended('last_admin', 0));
    if not exists (select 1 from public.accounts where role = 'admin' and id <> v_uid) then
      raise exception 'account_last_admin' using errcode = 'check_violation';
    end if;
  end if;

  -- Everything else follows from the auth user: sessions and identities (auth),
  -- account, profile and all that hangs off it (cascades), her messages
  -- anonymised (profiles_before_delete).
  delete from auth.users where id = v_uid;
end;
$$;

comment on function public.delete_my_account() is
  'Deletes the caller''s account entirely (#21): auth user, sessions, account, profile, books, weekends, '
  'connections, blocks, reports about her, phone, notification settings. Her messages stay for the other '
  'member, anonymised (sender_id null, shared numbers cleared), in a conversation that is read-only from then '
  'on. Her photo is removed through the Storage API before this is called (data layer). Raises '
  'account_last_admin (the only admin left), not_signed_in.';

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
