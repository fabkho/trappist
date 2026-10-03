-- Web Push (spec 4.5, §5; #18).
--
-- A member is told about a new message, a connect request for her and her
-- request accepted, also with the app closed: Web Push (RFC 8030, encrypted
-- per RFC 8291, signed with VAPID per RFC 8292), sent by the Edge Function
-- `push` (supabase/functions/push).
--
--   push_subscriptions  one row per device she allowed it on: the address at
--                       her browser's push service (Apple, Google, Mozilla) and
--                       the two keys her device encrypts with. Private: only
--                       save_/delete_push_subscription() as her, the export,
--                       and the function (service role) read it.
--   push_events         one row per notification the rules allow, written only
--                       by the triggers below, which apply every rule at the
--                       moment of the write (so pgTAP checks them in SQL):
--                         message  → the other member of the conversation;
--                         request  → the member asked;
--                         accept   → the member who asked;
--                       never for a decline or a withdrawal, never across a
--                       block (either way) or a ban (either side), never when
--                       she has no device or turned that switch off
--                       (notification_prefs; no row = on). Each new row is
--                       handed to the function with pg_net; the function
--                       checks the rules once more when it sends (things may
--                       have changed in between) and marks the row sent_at /
--                       error. Rows older than 7 days are swept daily.
--
-- Nothing here may stop the write it follows: a message is sent even if push
-- fails. The triggers catch every error and only leave a warning in the log.
--
-- The function's address and the shared secret it checks come from Vault
-- (`push_function_url`, `push_webhook_secret`; README, "Production: enabling
-- push"). Without either, events are written and nothing is posted.

create extension if not exists pg_net with schema extensions;

-- --------------------------------------------------------- subscriptions

create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles on delete cascade,
  endpoint     text not null unique
               constraint push_subscriptions_endpoint_url
               check (endpoint ~ '^https?://[^[:space:]]+$' and char_length(endpoint) <= 2000),
  p256dh       text not null
               constraint push_subscriptions_p256dh_b64 check (p256dh ~ '^[A-Za-z0-9_=-]{40,200}$'),
  auth         text not null
               constraint push_subscriptions_auth_b64 check (auth ~ '^[A-Za-z0-9_=-]{16,64}$'),
  user_agent   text constraint push_subscriptions_user_agent_len check (char_length(user_agent) <= 500),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);

comment on table public.push_subscriptions is
  'One row per device a member allowed push notifications on (#18): the endpoint at her browser''s push '
  'service and the keys (p256dh, auth) the message is encrypted for. Written only by save_/'
  'delete_push_subscription() as her; read by the Edge Function (service role) and her export. Goes with '
  'her account (cascade), when she signs out on that device, turns it off, or the push service says the '
  'address is gone (404/410).';
comment on column public.push_subscriptions.last_used_at is
  'The last time the app on that device confirmed the subscription (it does on every start).';

create index push_subscriptions_profile_idx on public.push_subscriptions (profile_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- How many devices a member keeps at most; the longest unused go first.
create or replace function public.push_devices_max()
returns integer
language sql
immutable
as $$ select 10 $$;

revoke all on function public.push_devices_max() from public, anon, authenticated;

-- ---------------------------------------------------------------- events

create table public.push_events (
  id              uuid primary key default gen_random_uuid(),
  recipient       uuid not null references public.profiles on delete cascade,
  kind            text not null constraint push_events_kind check (kind in ('message', 'request', 'accept')),
  actor           uuid references public.profiles on delete cascade,
  conversation_id uuid references public.conversations on delete cascade,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz,
  error           text
);

comment on table public.push_events is
  'Notifications the rules allowed (#18), written only by triggers (messages_push, connections_push) and '
  'handed to the Edge Function `push` by pg_net. sent_at / error are set by the function. Swept after 7 '
  'days (pg_cron sweep-push-events). Nobody reads it through the API.';

create index push_events_created_idx on public.push_events (created_at);
create index push_events_recipient_idx on public.push_events (recipient);

alter table public.push_events enable row level security;
revoke all on public.push_events from anon, authenticated;

-- ----------------------------------------------------------------- rules

-- Whether p_recipient is to hear of p_kind from p_actor: the one place the
-- rules are written. Asked by the triggers when an event is written and by the
-- function when it is sent.
create or replace function public.push_wanted(p_recipient uuid, p_actor uuid, p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p_recipient is not null
     and p_actor is not null
     and p_recipient <> p_actor
     and not public.blocked_between(p_recipient, p_actor)
     and not public.is_banned(p_recipient)
     and not public.is_banned(p_actor)
     and exists (select 1 from public.push_subscriptions s where s.profile_id = p_recipient)
     and coalesce((select case p_kind
                            when 'message' then n.messages
                            when 'request' then n.requests
                            when 'accept'  then n.accepts
                          end
                     from public.notification_prefs n
                    where n.profile_id = p_recipient), true)
     and p_kind in ('message', 'request', 'accept');
$$;

comment on function public.push_wanted(uuid, uuid, text) is
  'Whether p_recipient gets a push of p_kind (message | request | accept) caused by p_actor: two different '
  'members, no block between them either way, neither banned, she has a device, and her switch for that '
  'kind is on (no row = on). The database''s and the push function''s question, never a member''s.';

revoke all on function public.push_wanted(uuid, uuid, text) from public, anon, authenticated;

-- Writes the event if the rules allow it. Never raises: whatever goes wrong is
-- a warning, and the write it follows goes on.
create or replace function public.push_enqueue(p_recipient uuid, p_kind text, p_actor uuid, p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if public.push_wanted(p_recipient, p_actor, p_kind) then
    insert into public.push_events (recipient, kind, actor, conversation_id)
    values (p_recipient, p_kind, p_actor, p_conversation);
  end if;
exception when others then
  raise warning 'push: % for % not queued: %', p_kind, p_recipient, sqlerrm;
end;
$$;

revoke all on function public.push_enqueue(uuid, text, uuid, uuid) from public, anon, authenticated;

-- -------------------------------------------------------------- triggers

-- A member's message (text or a shared number) → the other member. System
-- lines ("Ihr seid jetzt verbunden.") are no news of their own: the accept
-- already told her.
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
      'message', new.sender_id, new.conversation_id);
  exception when others then
    raise warning 'push: message % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.messages_push() from public, anon, authenticated;

create trigger messages_push
  after insert on public.messages
  for each row execute function public.messages_push();

-- A request that is new to the member asked (a fresh row, or a declined row
-- turned into a fresh request in her direction) → her. A request accepted →
-- the member who asked, with the conversation the accept opened (the trigger
-- connections_open_conversation runs before this one: triggers of a kind run
-- in name order). A decline, a withdrawal, a declined request asked again
-- (which reaches nobody) and a row written accepted are no news.
create or replace function public.connections_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  begin
    if new.status = 'pending'
       and (tg_op = 'INSERT' or old.status <> 'pending' or old.id is distinct from new.id
            or old.addressee_id is distinct from new.addressee_id) then
      perform public.push_enqueue(new.addressee_id, 'request', new.requester_id, null);
    elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
      perform public.push_enqueue(new.requester_id, 'accept', new.addressee_id,
        (select v.id from public.conversations v where v.connection_id = new.id));
    end if;
  exception when others then
    raise warning 'push: connection % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.connections_push() from public, anon, authenticated;

create trigger connections_push
  after insert or update on public.connections
  for each row execute function public.connections_push();

-- --------------------------------------------------------- the hand-over

-- Each event goes to the function as {"event_id": …}, with the shared secret in
-- `x-push-secret`. pg_net sends it after the transaction commits (and never if
-- it rolls back). Both values in Vault, or nothing is sent.
create or replace function public.push_events_dispatch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_url text;
  v_secret text;
begin
  begin
    select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_function_url';
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
    if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
      return null;
    end if;
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('event_id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
      timeout_milliseconds := 10000);
  exception when others then
    raise warning 'push: event % not handed over: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.push_events_dispatch() from public, anon, authenticated;

create trigger push_events_dispatch
  after insert on public.push_events
  for each row execute function public.push_events_dispatch();

-- ------------------------------------------------- for the function only

-- What the function needs to send one event, read once more at send time: the
-- event, whether the rules still allow it, the actor's first name (nothing
-- else of her), and the recipient's devices. Null for an unknown event or one
-- already handled.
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
  'conversation_id, wanted (push_wanted asked again), the actor''s first name, the recipient''s '
  'subscriptions. Null when the event is unknown or already handled.';

revoke all on function public.push_delivery(uuid) from public, anon, authenticated;
grant execute on function public.push_delivery(uuid) to service_role;

-- The function reports back: the event is done (sent_at, or the error), and
-- the devices the push service no longer knows (404/410) are forgotten.
create or replace function public.push_delivered(p_event uuid, p_error text default null, p_gone uuid[] default '{}')
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  update public.push_events
     set sent_at = case when p_error is null then now() end,
         error = left(p_error, 500)
   where id = p_event;
  delete from public.push_subscriptions where id = any(coalesce(p_gone, '{}'));
end;
$$;

comment on function public.push_delivered(uuid, text, uuid[]) is
  'For the Edge Function `push` (service role only): marks the event sent (or its error) and deletes the '
  'subscriptions the push service answered 404/410 for.';

revoke all on function public.push_delivered(uuid, text, uuid[]) from public, anon, authenticated;
grant execute on function public.push_delivered(uuid, text, uuid[]) to service_role;

-- ---------------------------------------------------------- her devices

create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- The request guard refuses her before this runs; this says it once more for
  -- any path around PostgREST.
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https?://[^[:space:]]+$' or char_length(p_endpoint) > 2000
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_=-]{40,200}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_=-]{16,64}$' then
    raise exception 'push_subscription_invalid' using errcode = 'check_violation';
  end if;

  -- One device, one address: if the member before her on this device left it
  -- behind, it is hers now (and new to her). Only for the device itself: it
  -- presents the same keys, as the browser's subscription is the same one.
  -- Somebody else's endpoint with other keys is left alone without a word,
  -- so knowing an address is not enough to take it over.
  insert into public.push_subscriptions as s (profile_id, endpoint, p256dh, auth, user_agent)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(nullif(btrim(p_user_agent), ''), 500))
  on conflict (endpoint) do update
    set profile_id   = excluded.profile_id,
        p256dh       = excluded.p256dh,
        auth         = excluded.auth,
        user_agent   = excluded.user_agent,
        created_at   = case when s.profile_id = excluded.profile_id then s.created_at else now() end,
        last_used_at = now()
    where s.profile_id = excluded.profile_id
       or (s.p256dh = excluded.p256dh and s.auth = excluded.auth);

  -- At most push_devices_max() devices; the longest unused go.
  delete from public.push_subscriptions
   where id in (select id from public.push_subscriptions
                 where profile_id = v_uid
                 order by last_used_at desc, created_at desc
                 offset public.push_devices_max());
end;
$$;

comment on function public.save_push_subscription(text, text, text, text) is
  'Stores (or confirms) the caller''s push subscription on this device: endpoint, keys, the browser''s user '
  'agent. Upsert by endpoint; an endpoint another account on the same device left behind becomes hers (same '
  'keys: the same browser subscription; with other keys it is left alone). '
  'At most 10 per member (the longest unused go). Raises not_signed_in, account_banned, '
  'push_subscription_invalid.';

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

create or replace function public.delete_push_subscription(p_endpoint text)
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
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  -- Only her own; anybody else's endpoint is as good as not there.
  delete from public.push_subscriptions where endpoint = p_endpoint and profile_id = v_uid;
end;
$$;

comment on function public.delete_push_subscription(text) is
  'Forgets the caller''s subscription with this endpoint (sign-out, turned off on this device). Somebody '
  'else''s endpoint is left alone without a word. Raises not_signed_in, account_banned.';

revoke all on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.delete_push_subscription(text) to authenticated;

-- --------------------------------------------------------------- sweeping

create extension if not exists pg_cron;

create or replace function public.purge_push_events()
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  delete from public.push_events where created_at < now() - interval '7 days';
$$;

revoke all on function public.purge_push_events() from public, anon, authenticated;

select cron.schedule('sweep-push-events', '17 3 * * *', $$ select public.purge_push_events() $$);

-- ------------------------------------------------------------- the export

-- export_my_data() as before (20261215130000_birth_date.sql), plus her devices:
-- when each was added and last confirmed, and its browser; never the keys or
-- the address at the push service.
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
  'account (email, role, is_host, consent, invite used), profile (her birth_date included), books, weekends, '
  'connections (with the other member''s name; a request of hers that was declined reads requested), '
  'conversations with all their messages (a number another member shared is left out), her phone, her '
  'blocks, notification settings, the devices she gets push notifications on (added, last confirmed, '
  'browser; never the address or keys). Never another member''s private data (no date of birth, no '
  'number), never reports. Raises not_signed_in.';
