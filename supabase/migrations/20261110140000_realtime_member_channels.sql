-- Realtime for the inbox and the chat (spec 4.4; #15, #16).
--
-- Broadcast from the database, one private channel per member: topic
-- `member:<her id>`. Triggers decide what each event says and who gets it, so a
-- payload never carries more than its member may know (a decline is never
-- revealed: the member who asked hears nothing of it). Realtime Authorization
-- (RLS on realtime.messages) lets a member join her own topic only, and nobody
-- may send on it but the database: there is no insert policy.
--
-- Events (payloads are JSON):
--   message.new    the message row: {id, conversation_id, sender_id, kind, body,
--                  client_id, created_at, read_at}; to both members of the
--                  conversation (the sender's other devices too).
--   message.read   {conversation_id, reader_id, up_to, read_at}: reader_id has
--                  read the other member's messages up to up_to (the newest one
--                  just read); to both members.
--   inbox.changed  {member_id, state}: her connection with member_id now reads
--                  `state` (none | requested | incoming | connected, as
--                  connection_state() says); sent only to a member whose view
--                  of the pair changed. An accept opens the conversation in the
--                  same transaction, so a refetch of inbox() after `connected`
--                  finds it.
--
-- Broadcast delivers while the app is connected. After a reconnect the client
-- reads what it missed (conversation_messages(…, p_after), inbox()); the tables
-- stay the source of truth.

-- ------------------------------------------------------------- the topic

create or replace function public.member_topic(p_member uuid)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select 'member:' || p_member::text;
$$;

comment on function public.member_topic(uuid) is
  'The private Realtime topic of a member: member:<id>. Only she may join it (policy on realtime.messages).';

revoke all on function public.member_topic(uuid) from public, anon;
grant execute on function public.member_topic(uuid) to authenticated;

-- ------------------------------------------------------- the authorization

-- Joining a private channel asks this policy, with realtime.topic() set to the
-- channel's topic and the member's JWT as the role's claims. Only her own.
create policy realtime_member_topic_select on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) = public.member_topic((select auth.uid()))
  );

-- No insert policy: members cannot broadcast on any private topic; only the
-- database (the triggers below, as the table owner) sends.

-- ------------------------------------------------------------ message.new

create or replace function public.messages_broadcast_new()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_c public.connections;
begin
  select c.* into v_c
    from public.conversations v join public.connections c on c.id = v.connection_id
   where v.id = new.conversation_id;
  if v_c.id is null then
    return null;
  end if;
  perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v_c.requester_id), true);
  perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v_c.addressee_id), true);
  return null;
end;
$$;

revoke all on function public.messages_broadcast_new() from public, anon, authenticated;

create trigger messages_broadcast_new
  after insert on public.messages
  for each row execute function public.messages_broadcast_new();

-- ----------------------------------------------------------- message.read

create or replace function public.messages_broadcast_read()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  r record;
begin
  -- One event per conversation and statement, however many rows mark_read() touched.
  for r in
    select n.conversation_id, max(n.created_at) as up_to, max(n.read_at) as read_at,
           c.requester_id, c.addressee_id,
           -- Whoever did not write them read them.
           (array_agg(public.connection_other(c, n.sender_id)))[1] as reader_id
      from new_rows n
      join old_rows o on o.id = n.id
      join public.conversations v on v.id = n.conversation_id
      join public.connections c on c.id = v.connection_id
     where o.read_at is null and n.read_at is not null
     group by n.conversation_id, c.requester_id, c.addressee_id
  loop
    perform realtime.send(
      jsonb_build_object('conversation_id', r.conversation_id, 'reader_id', r.reader_id,
                         'up_to', r.up_to, 'read_at', r.read_at),
      'message.read', public.member_topic(r.requester_id), true);
    perform realtime.send(
      jsonb_build_object('conversation_id', r.conversation_id, 'reader_id', r.reader_id,
                         'up_to', r.up_to, 'read_at', r.read_at),
      'message.read', public.member_topic(r.addressee_id), true);
  end loop;
  return null;
end;
$$;

revoke all on function public.messages_broadcast_read() from public, anon, authenticated;

create trigger messages_broadcast_read
  after update on public.messages
  referencing old table as old_rows new table as new_rows
  for each statement execute function public.messages_broadcast_read();

-- ---------------------------------------------------------- inbox.changed

-- For each of the (up to four) members of the old and the new row: what she
-- saw before and sees now, through connection_view(), the one place the
-- decline is hidden. Only a member for whom that changed hears of it, so the
-- member who asked never learns of a decline, not even by an event arriving.
create or replace function public.connections_broadcast_inbox()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_old public.connections;
  v_new public.connections;
  v_member uuid;
  v_before text;
  v_after text;
begin
  if tg_op <> 'INSERT' then v_old := old; end if;
  if tg_op <> 'DELETE' then v_new := new; end if;

  for v_member in
    select distinct m from unnest(array[v_old.requester_id, v_old.addressee_id,
                                        v_new.requester_id, v_new.addressee_id]) as m
     where m is not null
  loop
    v_before := public.connection_view(v_old, v_member);
    v_after := public.connection_view(v_new, v_member);
    -- A new id for the same state (a declined request asked again) is news too:
    -- the id is what she acts on.
    if v_before is distinct from v_after
       or (v_after <> 'none' and v_old.id is distinct from v_new.id) then
      perform realtime.send(
        jsonb_build_object(
          'member_id', coalesce(public.connection_other(v_new, v_member), public.connection_other(v_old, v_member)),
          'state', v_after),
        'inbox.changed', public.member_topic(v_member), true);
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.connections_broadcast_inbox() from public, anon, authenticated;

create trigger connections_broadcast_inbox
  after insert or update or delete on public.connections
  for each row execute function public.connections_broadcast_inbox();
