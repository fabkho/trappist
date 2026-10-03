-- The host and the ban (spec 4.6, §5, §9; M5, #25).
--
-- Two facts about an account join `accounts`, both set by nobody a member could
-- be:
--
--   * is_host — the Gastgeberin. At most one, and she is an admin. Set
--     server-side only, like the first admin (README "Making an admin / the
--     host"): no grant covers the column, and a guard refuses any change made
--     with a member's or admin's token. A public fact: wherever members see a
--     person (map, profile sheet, inbox, chat head) the row says is_host, so the
--     app can show a small "Gastgeberin". Her one power: she may open a
--     conversation with any member she can see, without a connection
--     (host_open_conversation); from then on it is a conversation like any
--     other, under the same rules (visible both ways, rate limit, client ids).
--     A member may block her like anybody else.
--
--   * banned_at / banned_by — the account is locked: data kept, reversible
--     (ban_member / unban_member arrive with the Orga migration). From the
--     moment of the ban:
--       - visible_between() is false for her, both ways, so she is off every
--         map, sheet, request, inbox and conversation, and nothing reaches her;
--       - is_admin() is false for her;
--       - every request she makes with a token she still holds (an access token
--         lives up to an hour) is refused before it runs: PostgREST calls
--         api_request_guard() first (db_pre_request), which raises
--         account_banned; Realtime and Storage ask the same through restrictive
--         policies;
--       - GoTrue refuses her: ban_member sets auth.users.banned_until, so a
--         refresh answers user_banned and a new six-digit code is refused at
--         verify (a far-future time, not 'infinity': GoTrue v2.195 cannot scan
--         infinity and then fails for every user);
--       - her address is in banned_emails, and the signup gate refuses it, also
--         for a new account (email_banned).
--
-- Conversations learn a second kind for the host: `kind = 'host'`, opened
-- without a connection. "Departed" (the other member deleted her account) is
-- now asked of conversation_departed() instead of read off `connection_id is
-- null`, which a host conversation always is.

-- ------------------------------------------------------------- the account

alter table public.accounts
  add column is_host    boolean not null default false,
  add column banned_at  timestamptz,
  add column banned_by  uuid references auth.users on delete set null,
  add column ban_reason text,
  add constraint accounts_host_is_admin check (not is_host or role = 'admin'),
  add constraint accounts_host_not_banned check (not (is_host and banned_at is not null)),
  add constraint accounts_banned_by_with_ban check (banned_by is null or banned_at is not null),
  add constraint accounts_ban_reason_len
    check (ban_reason is null or (banned_at is not null and char_length(ban_reason) between 1 and 500));

comment on column public.accounts.is_host is
  'The Gastgeberin (spec 4.6): at most one (accounts_one_host), always an admin (accounts_host_is_admin). '
  'Set server-side only (SQL editor, service_role; README), never through the app. Public: members see it.';
comment on column public.accounts.banned_at is
  'When an admin banned her (ban_member): locked, invisible, signed out at the next refresh, her address '
  'blocked. Null when not banned. Reversible (unban_member); nothing of her data is removed.';
comment on column public.accounts.banned_by is 'The admin who banned her.';
comment on column public.accounts.ban_reason is 'An optional note of the admin''s, ≤ 500 characters. Admins only.';

create unique index accounts_one_host on public.accounts (is_host) where is_host;

-- The role guard's trust rule (#33), for the host flag, and stricter: nobody
-- holding a request token sets it, admins included. A migration, psql, the SQL
-- editor and a service_role call may.
create or replace function public.forbid_host_change()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  trusted boolean := claims is null or coalesce(claims ->> 'role' = 'service_role', false);
begin
  if new.is_host is distinct from old.is_host and not trusted then
    raise exception 'host_change_forbidden' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

comment on function public.forbid_host_change() is
  'Refuses a change of accounts.is_host from any request with a member''s or admin''s token. Server-side '
  'contexts (no JWT, service_role) may: that is how the host is made (README).';

create trigger accounts_forbid_host_change
  before update on public.accounts
  for each row execute function public.forbid_host_change();

-- --------------------------------------------------------- banned addresses

create table public.banned_emails (
  email     citext primary key,
  banned_at timestamptz not null default now(),
  banned_by uuid references auth.users on delete set null,
  -- The account it was banned with; null once that account is deleted, and the
  -- address stays blocked.
  member_id uuid references auth.users on delete set null
);

comment on table public.banned_emails is
  'Addresses that may not sign up (spec 4.6): written by ban_member, removed by unban_member. The signup '
  'gate refuses them (email_banned), also for a new account. Nobody reads it through the API.';

create index banned_emails_member_idx on public.banned_emails (member_id);

alter table public.banned_emails enable row level security;
revoke all on public.banned_emails from anon, authenticated;

-- ---------------------------------------------------------------- questions

create or replace function public.is_banned(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.accounts where id = p_id and banned_at is not null);
$$;

comment on function public.is_banned(uuid) is
  'Whether member p_id is banned. The database''s own question (visible_between, the guards); not callable '
  'by members: asked about somebody else it would tell them.';

revoke all on function public.is_banned(uuid) from public, anon, authenticated;

-- The caller-side form, for policies outside `public` (Realtime, Storage).
create or replace function public.caller_banned()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.is_banned(auth.uid());
$$;

comment on function public.caller_banned() is
  'Whether the caller''s own account is banned. For the restrictive policies on realtime.messages and '
  'storage.objects; asks about nobody else.';

revoke all on function public.caller_banned() from public, anon;
grant execute on function public.caller_banned() to authenticated;

create or replace function public.email_banned(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p_email is not null and exists (select 1 from public.banned_emails where email = p_email::citext);
$$;

revoke all on function public.email_banned(text) from public, anon, authenticated;

-- An admin who is banned is no admin: she reads no reports and makes no codes.
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and a.role = 'admin' and a.banned_at is null
  );
$$;

-- The one rule, once more: a banned member is seen by nobody and sees nobody.
create or replace function public.visible_between(p_viewer uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.profile_is_complete(p_viewer)
     and public.profile_is_complete(p_member)
     and not public.blocked_between(p_viewer, p_member)
     and not public.is_banned(p_viewer)
     and not public.is_banned(p_member);
$$;

comment on function public.visible_between(uuid, uuid) is
  'Whether p_viewer may see p_member as a member: both profiles complete (spec 4.1 U5), no block between '
  'them either way (#19), neither banned (M5). The one place the rule is decided. Not callable by members '
  '(nobody may ask about a pair she is not part of): they ask member_visible(id), its caller-side form.';

-- ---------------------------------------------------------- the request guard

-- Every PostgREST request runs this first (db_pre_request), as the request's
-- role with its claims. A banned member's token is refused here, whatever it
-- asks for: a table, a view, any function. Members never call it themselves;
-- PostgREST does, so the API roles need execute.
create or replace function public.api_request_guard()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is not null and public.is_banned(auth.uid()) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

comment on function public.api_request_guard() is
  'PostgREST''s db_pre_request (authenticator role setting): refuses every request of a banned member with '
  'account_banned (42501, HTTP 403) before it runs. Her token stays valid up to an hour; this is what makes '
  'the ban immediate.';

revoke all on function public.api_request_guard() from public;
grant execute on function public.api_request_guard() to anon, authenticated;

-- In this database only: a per-database setting goes with the database, so a
-- stack reset from a branch without this function never points PostgREST at a
-- function that is not there.
alter role authenticator in database postgres set pgrst.db_pre_request = 'public.api_request_guard';
notify pgrst, 'reload config';

-- Realtime and Storage do not go through PostgREST. Restrictive: whatever else
-- a policy allows, a banned member joins no channel and writes no photo.
create policy realtime_not_banned on realtime.messages
  as restrictive for all to authenticated
  using (not public.caller_banned())
  with check (not public.caller_banned());

create policy objects_not_banned on storage.objects
  as restrictive for all to authenticated
  using (not public.caller_banned())
  with check (not public.caller_banned());

-- ------------------------------------------------------------- the signup gate

-- A banned address is refused before the invite is even looked at, and again
-- when it is proved (the ban may fall in between). GoTrue answers the client
-- with a wording of its own ("Database error saving new user").
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if public.email_banned(new.email) then
    raise exception 'email_banned' using errcode = 'check_violation';
  end if;

  perform public.signup_invite(new.raw_user_meta_data, false);

  -- Unless the address arrives proved: a user created by an admin, or a stack
  -- running with email confirmations off. Then there is no second chance.
  if new.email_confirmed_at is not null then
    perform public.admit_user(new.id, new.raw_user_meta_data);
  end if;

  return new;
end;
$$;

create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if public.email_banned(new.email) then
    raise exception 'email_banned' using errcode = 'check_violation';
  end if;
  perform public.admit_user(new.id, new.raw_user_meta_data);
  return new;
end;
$$;

-- ------------------------------------------------------- the last admin

-- A banned admin cannot act for the circle, so she does not count as the one
-- who is left.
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
    if not exists (select 1 from public.accounts
                    where role = 'admin' and banned_at is null and id <> v_uid) then
      raise exception 'account_last_admin' using errcode = 'check_violation';
    end if;
  end if;

  delete from auth.users where id = v_uid;
end;
$$;

-- ------------------------------------------------------- host conversations

alter table public.conversations
  add column kind text not null default 'connection',
  add constraint conversations_kind_known check (kind in ('connection', 'host'));

comment on column public.conversations.kind is
  'connection: opened when a connection was accepted. host: opened by the host without a connection '
  '(host_open_conversation); if the two connect later, the connection joins this conversation.';

-- One host conversation per pair (a departed member's null never collides).
create unique index conversations_host_pair_idx on public.conversations (member_a, member_b) where kind = 'host';

-- A conversation is departed when one of its two members deleted her account.
-- For a connection conversation the connection went with her; a host
-- conversation never had one, so its members are what count.
create or replace function public.conversation_departed(v public.conversations)
returns boolean
language sql
immutable
set search_path = public, pg_catalog
as $$
  select v.member_a is null or v.member_b is null or (v.kind = 'connection' and v.connection_id is null);
$$;

revoke all on function public.conversation_departed(public.conversations) from public, anon, authenticated;

alter table public.messages
  drop constraint messages_system_key,
  add constraint messages_system_key
    check (kind <> 'system' or (body in ('connected', 'host_opened') and sender_id is null));

comment on column public.messages.body is
  'text: the message (1–2000 characters, trimmed). phone_share: the shared number, E.164, a snapshot. '
  'system: a key the app words; connected → "Ihr seid jetzt verbunden.", host_opened → the host began it.';

-- The other member of a conversation the caller may write into: not departed,
-- an accepted connection or a host conversation, and the two visible to each
-- other both ways (blocks and bans end it there).
create or replace function public.conversation_partner(p_conversation uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case when v.member_a = auth.uid() then v.member_b else v.member_a end
    from public.conversations v
    left join public.connections c on c.id = v.connection_id
   where v.id = p_conversation
     and auth.uid() in (v.member_a, v.member_b)
     and not public.conversation_departed(v)
     and (v.kind = 'host' or c.status = 'accepted')
     and public.visible_between(v.member_a, v.member_b)
     and public.visible_between(v.member_b, v.member_a);
$$;

comment on function public.conversation_partner(uuid) is
  'The other member of conversation p_conversation if the caller may write into it (an accepted connection '
  'or a host conversation, she is a party, nobody departed, visible both ways), else null.';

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
                    and auth.uid() in (v.member_a, v.member_b)
                    and public.conversation_departed(v)
                    and not public.is_banned(auth.uid()));
$$;

comment on function public.conversation_party(uuid) is
  'Whether the caller may read conversation p_conversation: she may write into it (conversation_partner), '
  'or the other member deleted her account (read-only) and she is not banned. The only rule the policies '
  'on conversations and messages ask.';

-- Accepting a connection between the host and a member she already writes with
-- joins that conversation instead of opening a second one.
create or replace function public.connections_open_conversation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_id uuid;
begin
  update public.conversations
     set connection_id = new.id
   where kind = 'host' and connection_id is null
     and member_a = least(new.requester_id, new.addressee_id)
     and member_b = greatest(new.requester_id, new.addressee_id)
  returning id into v_id;

  if v_id is null then
    insert into public.conversations (connection_id, member_a, member_b, created_at, last_message_at)
    values (new.id, least(new.requester_id, new.addressee_id), greatest(new.requester_id, new.addressee_id),
            coalesce(new.responded_at, now()), coalesce(new.responded_at, now()))
    on conflict (connection_id) do nothing
    returning id into v_id;
  end if;

  if v_id is not null then
    insert into public.messages (conversation_id, sender_id, kind, body, created_at)
    values (v_id, null, 'system', 'connected',
            greatest(coalesce(new.responded_at, now()),
                     (select max(m.created_at) + interval '1 microsecond'
                        from public.messages m where m.conversation_id = v_id)));
  end if;
  return null;
end;
$$;

revoke all on function public.connections_open_conversation() from public, anon, authenticated;

-- As before, with "departed" asked properly: a host conversation has no
-- connection to lose.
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
         body = case when kind = 'phone_share' then '' else body end
   where sender_id = old.id;
  return old;
end;
$$;

revoke all on function public.profiles_before_delete() from public, anon, authenticated;

-- ------------------------------------------------------- opening one, as host

create or replace function public.host_open_conversation(p_member uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.accounts where id = v_uid and is_host and banned_at is null) then
    raise exception 'host_only' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) then
    raise exception 'host_profile_incomplete' using errcode = 'check_violation';
  end if;
  -- Herself, unfinished, gone, banned, or a block either way: all the same.
  if p_member is null or p_member = v_uid
     or not public.visible_between(v_uid, p_member)
     or not public.visible_between(p_member, v_uid) then
    raise exception 'host_member_unavailable' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'host_conversation:' || least(v_uid, p_member)::text || greatest(v_uid, p_member)::text, 0));

  -- Idempotent: the conversation the two already have, connected or not.
  select v.id into v_id
    from public.conversations v
   where v.member_a = least(v_uid, p_member) and v.member_b = greatest(v_uid, p_member)
     and public.conversation_partner(v.id) is not null
   order by (v.kind = 'connection') desc, v.created_at
   limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.conversations (kind, member_a, member_b)
  values ('host', least(v_uid, p_member), greatest(v_uid, p_member))
  returning id into v_id;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_id, null, 'system', 'host_opened');

  return v_id;
end;
$$;

comment on function public.host_open_conversation(uuid) is
  'The host (accounts.is_host) opens a conversation with p_member without a connection, and returns its id; '
  'idempotent: the conversation the two already have (connected or opened before) comes back. Opened with '
  'a system line, host_opened. Both write into it under the usual rules (send_message). Raises host_only '
  '(not the host, admins included), host_profile_incomplete, host_member_unavailable (herself, not visible '
  'either way: unfinished, blocked, banned, gone), not_signed_in.';

revoke all on function public.host_open_conversation(uuid) from public, anon;
grant execute on function public.host_open_conversation(uuid) to authenticated;

-- ---------------------------------------------------------- the read paths

create or replace function public.conversation_with(p_member uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select v.id
    from public.conversations v
   where v.member_a = least(auth.uid(), p_member)
     and v.member_b = greatest(auth.uid(), p_member)
     and public.conversation_party(v.id)
   order by (v.kind = 'connection') desc, v.created_at
   limit 1;
$$;

comment on function public.conversation_with(uuid) is
  'The id of the caller''s conversation with p_member ("Nachricht" in the profile sheet), connected or opened '
  'by the host, or null when there is none she may use.';

drop function public.conversation_info(uuid);

create function public.conversation_info(p_conversation uuid)
returns table (
  conversation_id uuid,
  member_id       uuid,
  name            text,
  avatar_path     text,
  updated_at      timestamptz,
  is_host         boolean
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select v.id, p.id, p.name, p.avatar_path, p.updated_at, coalesce(a.is_host, false)
    from public.conversations v
    left join public.profiles p on p.id = public.conversation_partner(v.id)
    left join public.accounts a on a.id = p.id
   where v.id = p_conversation
     and public.conversation_party(v.id);
$$;

comment on function public.conversation_info(uuid) is
  'Who the caller''s conversation p_conversation is with: member_id, name, avatar_path (+ updated_at as its '
  'version), is_host (she is the Gastgeberin). member_id and the rest null (is_host false) when the other '
  'member deleted her account (read-only). No row when it is not hers to read.';

revoke all on function public.conversation_info(uuid) from public, anon;
grant execute on function public.conversation_info(uuid) to authenticated;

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
          select m.kind, m.body, m.created_at, m.sender_id from public.messages m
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
  'characters; system: its key; phone_share: null), last_at, last_mine, unread}] by last activity, the '
  'host''s conversations included (departed: the other member deleted her account; member_id, name, '
  'avatar_path, updated_at are null and it is read-only; a conversation across a block or with a banned '
  'member is not listed); incoming and outgoing pending requests [{connection_id, member_id, name, '
  'avatar_path, updated_at, city, is_host, requested_at}], newest first (a decline is never revealed: '
  'outgoing keeps it, incoming drops it); unread_total.';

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
     where auth.uid() in (v.member_a, v.member_b)
       and public.conversation_party(v.id)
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

-- ------------------------------------------------------------- reporting

-- The conversation attached to a report is the one between the two, whatever
-- its kind (a member may report the host from their conversation).
create or replace function public.report_member(
  p_member uuid,
  p_reason text,
  p_note text default null,
  p_conversation uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_member is null or p_member = v_uid then
    raise exception 'report_self' using errcode = 'check_violation';
  end if;
  if p_reason is null
     or p_reason not in ('belaestigung', 'spam', 'unangemessen', 'fake', 'sonstiges') then
    raise exception 'report_reason_invalid' using errcode = 'check_violation';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'report_note_too_long' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'report_member_unavailable' using errcode = 'check_violation';
  end if;
  if p_conversation is not null and not exists (
       select 1 from public.conversations v
        where v.id = p_conversation
          and v.member_a = least(v_uid, p_member)
          and v.member_b = greatest(v_uid, p_member)) then
    raise exception 'report_conversation_invalid' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.reports (reporter_id, reported_id, reason, note, conversation_id)
  values (v_uid, p_member, p_reason, v_note, p_conversation);
end;
$$;
