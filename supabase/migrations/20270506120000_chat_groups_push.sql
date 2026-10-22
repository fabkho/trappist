-- Push and mute for groups (docs/plans/groups.md, G5, D12, D24):
--   push_events.kind          group_message, group_added, group_invite
--   notification_prefs.groups „Nachrichten in Gruppen“ (on), in get_/set_notification_prefs and the export
--   push_wanted(…, conversation) the three kinds: an active member (an invited joiner: not yet), not the actor, no block, nobody
--                             banned or hidden, the switch on and, for a message, the group not muted
--   push_delivery()           also the group's name (`group_title`)
--   push_enqueue_many()       the set-based enqueue: one insert for all recipients of an event
--   messages_push()           a group's message goes to its active members in ONE insert
--   chat_group_members        a member added by hand (insert) or back (update) hears „hinzugefügt“
--   group_invite_enqueue()    what G6's call-group creation calls: one group_invite per invited joiner, one insert
--   set_group_mute()          her mute: 8 hours, 1 week, always (infinity), sound on (null)
--   push_events_dispatch()    a statement trigger: ONE call per statement, {event_ids: […]} (the function takes both shapes);
--                             push_events_resend(), every minute: events the old function (release window) left unsent go again
-- A hot table (push_events, messages' trigger): lock_timeout, and the constraint goes in NOT VALID and is validated afterwards.

set lock_timeout = '3s';

-- ------------------------------------------------------------------ the queue

alter table public.push_events drop constraint push_events_kind;
alter table public.push_events add constraint push_events_kind check (kind in (
  'message', 'request', 'accept',
  'feed_comment', 'feed_reply', 'feed_reaction', 'feed_poll_ended', 'feed_pinned', 'feed_friend_post',
  'orga_mail_cap', 'orga_mail_fallback', 'orga_mail_failed',
  'group_message', 'group_added', 'group_invite')) not valid;
alter table public.push_events validate constraint push_events_kind;

-- ------------------------------------------------------------------ the switch

alter table public.notification_prefs add column groups boolean not null default true;

comment on column public.notification_prefs.groups is
  '„Nachrichten in Gruppen“: pushes of group chats (a message, being added, an invitation to a call''s group). On unless she '
  'turned it off; a single group is muted on her membership row (chat_group_members.muted_until).';

drop function public.get_notification_prefs();

create function public.get_notification_prefs()
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean, groups boolean,
  updated_at timestamptz)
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
  return query
    select coalesce(n.requests, true), coalesce(n.messages, true), coalesce(n.accepts, true),
           coalesce(n.feed_comments, true), coalesce(n.feed_replies, true), coalesce(n.feed_reactions, false),
           coalesce(n.feed_poll_ended, true), coalesce(n.feed_pinned, true), coalesce(n.feed_friend_posts, false),
           coalesce(n.orga_mail, true), coalesce(n.groups, true),
           n.updated_at
      from (select 1) as one
      left join public.notification_prefs n on n.profile_id = v_uid;
end;
$$;

comment on function public.get_notification_prefs() is
  'The caller''s notification settings: requests, messages, accepts, the Feed''s feed_comments, feed_replies, '
  'feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts (true unless she turned it off; reactions and '
  'friends'' posts are off until she turns them on), orga_mail (an admin''s push for trouble with the sign-in mail; on) '
  'and groups („Nachrichten in Gruppen“; on), updated_at (null while she never changed anything). Always one row. '
  'Raises not_signed_in.';

revoke all on function public.get_notification_prefs() from public, anon;
grant execute on function public.get_notification_prefs() to authenticated;

drop function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);

create function public.set_notification_prefs(
  p_requests boolean default null,
  p_messages boolean default null,
  p_accepts  boolean default null,
  p_feed_comments boolean default null,
  p_feed_replies boolean default null,
  p_feed_reactions boolean default null,
  p_feed_poll_ended boolean default null,
  p_feed_pinned boolean default null,
  p_feed_friend_posts boolean default null,
  p_orga_mail boolean default null,
  p_groups boolean default null)
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean, groups boolean,
  updated_at timestamptz)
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
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Null leaves a switch as it is, so one toggle sends one value.
  insert into public.notification_prefs as n
    (profile_id, requests, messages, accepts,
     feed_comments, feed_replies, feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts, orga_mail, groups)
  values (v_uid, coalesce(p_requests, true), coalesce(p_messages, true), coalesce(p_accepts, true),
          coalesce(p_feed_comments, true), coalesce(p_feed_replies, true), coalesce(p_feed_reactions, false),
          coalesce(p_feed_poll_ended, true), coalesce(p_feed_pinned, true), coalesce(p_feed_friend_posts, false),
          coalesce(p_orga_mail, true), coalesce(p_groups, true))
  on conflict (profile_id) do update
    set requests          = coalesce(p_requests, n.requests),
        messages          = coalesce(p_messages, n.messages),
        accepts           = coalesce(p_accepts, n.accepts),
        feed_comments     = coalesce(p_feed_comments, n.feed_comments),
        feed_replies      = coalesce(p_feed_replies, n.feed_replies),
        feed_reactions    = coalesce(p_feed_reactions, n.feed_reactions),
        feed_poll_ended   = coalesce(p_feed_poll_ended, n.feed_poll_ended),
        feed_pinned       = coalesce(p_feed_pinned, n.feed_pinned),
        feed_friend_posts = coalesce(p_feed_friend_posts, n.feed_friend_posts),
        orga_mail         = coalesce(p_orga_mail, n.orga_mail),
        groups            = coalesce(p_groups, n.groups),
        updated_at        = now();

  return query select * from public.get_notification_prefs();
end;
$$;

comment on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'Changes the caller''s notification settings; a null argument leaves that switch as it is. Returns the '
  'settings as they are now (like get_notification_prefs). Raises not_signed_in.';

revoke all on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- Her export lists her settings; the new one is among them.
do $$
declare
  v_def text := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, '''orga_mail'', n.orga_mail,', '''orga_mail'', n.orga_mail, ''groups'', n.groups,');
  if v_new = v_def then
    raise exception 'export_my_data: the notification settings were not found';
  end if;
  execute v_new;
end;
$$;

-- --------------------------------------------------------------- who is to hear

-- As in 20270331120000_feed_polls.sql, plus the group kinds and the conversation they are about (the fifth argument).
drop function public.push_wanted(uuid, uuid, text, uuid);

create function public.push_wanted(
  p_recipient uuid, p_actor uuid, p_kind text, p_post uuid default null, p_conversation uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p_recipient is not null
     and not public.is_banned(p_recipient)
     and exists (select 1 from public.push_subscriptions s where s.profile_id = p_recipient)
     and case
           when p_kind in ('orga_mail_cap', 'orga_mail_fallback', 'orga_mail_failed') then
             exists (select 1 from public.accounts a
                      where a.id = p_recipient and a.role = 'admin' and a.banned_at is null)
             and coalesce((select n.orga_mail from public.notification_prefs n where n.profile_id = p_recipient), true)
           when p_kind in ('group_message', 'group_added', 'group_invite') then
             p_actor is not null
             and p_conversation is not null
             and p_recipient <> p_actor
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and not public.profile_hidden(p_actor)
             and exists (select 1 from public.chat_groups g where g.conversation_id = p_conversation)
             and coalesce((select n.groups from public.notification_prefs n where n.profile_id = p_recipient), true)
             and case
                   -- Invited, not yet a member (D24); who is in already has no use for the invitation.
                   when p_kind = 'group_invite' then not public.group_member_active(p_conversation, p_recipient)
                   else public.group_member_active(p_conversation, p_recipient)
                        -- A mute silences the messages, not „you were added“.
                        and (p_kind <> 'group_message'
                             or not coalesce((select m.muted_until > now()
                                                from public.chat_group_members m
                                               where m.conversation_id = p_conversation and m.member_id = p_recipient), false))
                 end
           else
             p_actor is not null
             and (p_recipient <> p_actor or p_kind = 'feed_poll_ended')
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and p_kind in ('message', 'request', 'accept',
                            'feed_comment', 'feed_reply', 'feed_reaction', 'feed_poll_ended', 'feed_pinned', 'feed_friend_post')
             and coalesce((select case p_kind
                                    when 'message' then n.messages
                                    when 'request' then n.requests
                                    when 'accept'  then n.accepts
                                    when 'feed_comment' then n.feed_comments
                                    when 'feed_reply' then n.feed_replies
                                    when 'feed_reaction' then n.feed_reactions
                                    when 'feed_poll_ended' then n.feed_poll_ended
                                    when 'feed_pinned' then n.feed_pinned
                                    when 'feed_friend_post' then n.feed_friend_posts
                                  end
                             from public.notification_prefs n
                            where n.profile_id = p_recipient),
                          p_kind not in ('feed_reaction', 'feed_friend_post'))
             and (p_kind in ('message', 'request', 'accept')
                  or (p_post is not null and public.feed_visible_to(p_post, p_recipient)))
         end;
$$;

comment on function public.push_wanted(uuid, uuid, text, uuid, uuid) is
  'Whether p_recipient is to hear of p_kind from p_actor (about post p_post for the feed_* kinds, about group '
  'p_conversation for the group_* kinds): not herself, no block, nobody banned, a device, the switch on (no row: the '
  'defaults) and, for a Feed kind, the post still readable for her. A group kind needs „Nachrichten in Gruppen“ on, an '
  'actor who is not hidden and the recipient an active member (a group_invite: not yet one); a group_message also '
  'not muted. The Orga''s orga_mail_* kinds have no actor: they go to an admin (not banned) with a device and orga_mail '
  'on. „Umfrage beendet“ also goes to the poll''s creator. Asked when an event is written and again when it is sent.';

revoke all on function public.push_wanted(uuid, uuid, text, uuid, uuid) from public, anon, authenticated;

-- As in 20270326120000_feed_comments_push.sql; the conversation goes to push_wanted too.
create or replace function public.push_enqueue(
  p_recipient uuid, p_kind text, p_actor uuid, p_conversation uuid, p_media text default null,
  p_post uuid default null, p_comment uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if public.push_wanted(p_recipient, p_actor, p_kind, p_post, p_conversation) then
    insert into public.push_events (recipient, kind, actor, conversation_id, media, post_id, comment_id)
    values (p_recipient, p_kind, p_actor, p_conversation, p_media, p_post, p_comment);
  end if;
exception when others then
  raise warning 'push: % for % not queued: %', p_kind, p_recipient, sqlerrm;
end;
$$;

-- The set-based enqueue: one insert for every recipient the rules allow, so one statement and one call to the function
-- (push_events_dispatch). Returns how many it wrote.
create function public.push_enqueue_many(
  p_recipients uuid[], p_kind text, p_actor uuid, p_conversation uuid, p_media text default null,
  p_post uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_n integer;
begin
  insert into public.push_events (recipient, kind, actor, conversation_id, media, post_id)
  select r, p_kind, p_actor, p_conversation, p_media, p_post
    from unnest(p_recipients) as t(r)
   where public.push_wanted(r, p_actor, p_kind, p_post, p_conversation);
  get diagnostics v_n = row_count;
  return v_n;
exception when others then
  raise warning 'push: % for % recipients not queued: %', p_kind, cardinality(p_recipients), sqlerrm;
  return 0;
end;
$$;

comment on function public.push_enqueue_many(uuid[], text, uuid, uuid, text, uuid) is
  'push_enqueue for many recipients in one insert (and so one call to the Edge Function). Internal; never raises.';

revoke all on function public.push_enqueue_many(uuid[], text, uuid, uuid, text, uuid) from public, anon, authenticated;

-- As in 20270331120000_feed_polls.sql, plus group_title (the group's name: the push's title) and the conversation for push_wanted.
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
           'post_id', e.post_id,
           'media', e.media,
           'wanted', public.push_wanted(e.recipient, e.actor, e.kind, e.post_id, e.conversation_id),
           'own', e.recipient = e.actor,
           'group_title', (select g.title from public.chat_groups g
                            where g.conversation_id = e.conversation_id and e.kind like 'group\_%'),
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
  'For the Edge Function `push` (service role only): one event as it is to be sent now: kind, conversation_id, post_id '
  '(a Feed notification, or the call a group_invite is about), media (image | gif | voice | book_* for a message with a '
  'picture, a recording or a book card), wanted (push_wanted asked again), own (the recipient is the actor: the creator of '
  'the poll that ended), group_title (a group_* kind: the group''s name), the actor''s first name, the recipient''s '
  'subscriptions. Null when the event is unknown or already handled.';

-- ------------------------------------------------------------ a group's message

-- As in 20270504120000_message_book.sql; a group's message now goes to its active members in one insert.
create or replace function public.messages_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.conversations;
  v_media text := case when new.kind = 'media' then new.media_kind
                       when new.kind = 'book' then 'book_' || (new.book ->> 'status') end;
begin
  if new.sender_id is null or new.kind = 'system' then
    return null;
  end if;
  begin
    select * into v from public.conversations where id = new.conversation_id;
    if v.kind = 'group' then
      perform public.push_enqueue_many(
        array(select m.member_id from public.chat_group_members m
               where m.conversation_id = new.conversation_id and m.left_at is null and m.member_id <> new.sender_id),
        'group_message', new.sender_id, new.conversation_id, v_media);
      return null;
    end if;
    perform public.push_enqueue(
      case when v.member_a = new.sender_id then v.member_b
           when v.member_b = new.sender_id then v.member_a end,
      'message', new.sender_id, new.conversation_id, v_media);
  exception when others then
    raise warning 'push: message % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- ------------------------------------------------------ added by hand, invited

-- A member put in by somebody (added_by set; a call's joiner has none): one insert for all of a statement's rows, as
-- create_group makes them.
create or replace function public.chat_group_members_added_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.push_events (recipient, kind, actor, conversation_id)
  select n.member_id, 'group_added', n.added_by, n.conversation_id
    from new_rows n
   where n.added_by is not null
     and n.left_at is null
     and public.push_wanted(n.member_id, n.added_by, 'group_added', null, n.conversation_id);
  return null;
exception when others then
  raise warning 'push: group_added not queued: %', sqlerrm;
  return null;
end;
$$;

revoke all on function public.chat_group_members_added_push() from public, anon, authenticated;

create trigger chat_group_members_added_push
  after insert on public.chat_group_members
  referencing new table as new_rows
  for each statement execute function public.chat_group_members_added_push();

-- A member who left or was removed and is added back (add_group_members updates her row). A row trigger on the one column:
-- it cannot run on every mark_read; adding a few back at once is rare, each a call of its own.
create or replace function public.chat_group_members_back_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.push_enqueue(new.member_id, 'group_added', new.added_by, new.conversation_id);
  return null;
end;
$$;

revoke all on function public.chat_group_members_back_push() from public, anon, authenticated;

create trigger chat_group_members_back_push
  after update of left_at on public.chat_group_members
  for each row
  when (old.left_at is not null and new.left_at is null and new.added_by is not null)
  execute function public.chat_group_members_back_push();

-- What G6's creation of a call's group calls once the group and the author's row exist: p_recipients are the joiners it
-- invites (the author's „Ich bin dabei“ list minus the blocked, removed, banned and hidden), p_post the call. One
-- group_invite each, one insert, one call to the function. A later joiner is not in the list, so she gets none.
create function public.group_invite_enqueue(p_conversation uuid, p_author uuid, p_recipients uuid[], p_post uuid default null)
returns integer
language sql
security definer
set search_path = public, pg_catalog
as $$
  select public.push_enqueue_many(p_recipients, 'group_invite', p_author, p_conversation, null, p_post);
$$;

comment on function public.group_invite_enqueue(uuid, uuid, uuid[], uuid) is
  'One group_invite push per recipient the rules allow (switch, block, device, not already in), in one insert. Called by the '
  'creation of a call''s group (G6) for the joiners it invites, never for a later joiner. Internal; returns how many.';

revoke all on function public.group_invite_enqueue(uuid, uuid, uuid[], uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------------ mute

-- Her mute of a group: null = sound on, 'infinity' = always, else until then (a time in the past is no mute: refused).
create function public.set_group_mute(p_conversation uuid, p_until timestamptz)
returns timestamptz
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
  if p_until is not null and p_until <= now() then
    raise exception 'group_mute_invalid' using errcode = 'check_violation';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  update public.chat_group_members
     set muted_until = p_until
   where conversation_id = p_conversation and member_id = v_uid;
  return p_until;
end;
$$;

comment on function public.set_group_mute(uuid, timestamptz) is
  'Mutes group p_conversation for the caller until p_until (''infinity'' = always; null = sound on). A muted group sends '
  'no push and is not in the Friends dot; its unread count shows in the list. Raises not_signed_in, group_mute_invalid '
  '(a time in the past), group_unavailable (not an active member).';

revoke all on function public.set_group_mute(uuid, timestamptz) from public, anon;
grant execute on function public.set_group_mute(uuid, timestamptz) to authenticated;

-- ------------------------------------------------------------------ the hand-over

-- Posts events to the function as {"event_ids": […]} (a hundred at most per call) with the shared secret in `x-push-secret`.
-- pg_net sends after the transaction commits (never if it rolls back). Both Vault values, or nothing is sent. Internal.
create function public.push_post_events(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_url text;
  v_secret text;
  v_from integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  for v_from in select generate_series(1, cardinality(p_ids), 100) loop
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('event_ids', to_jsonb(p_ids[v_from:v_from + 99])),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
      timeout_milliseconds := 20000);
  end loop;
end;
$$;

revoke all on function public.push_post_events(uuid[]) from public, anon, authenticated;

-- Each statement's events go to the function once: a group's message to twenty members is one call, not twenty.
drop trigger push_events_dispatch on public.push_events;

create or replace function public.push_events_dispatch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  begin
    perform public.push_post_events((select array_agg(e.id) from new_events e));
  exception when others then
    raise warning 'push: events not handed over: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.push_events_dispatch() from public, anon, authenticated;

create trigger push_events_dispatch
  after insert on public.push_events
  referencing new table as new_events
  for each statement execute function public.push_events_dispatch();

-- The release runs the migrations and then deploys the Edge Functions, so for a minute the new trigger posts {event_ids} to
-- the OLD function, which answers 400 and marks nothing (an event stays unsent, no error). Nothing else ever posts an event
-- again, so a sweep every minute hands the unsent ones of the last hour over once more (older than 90 s: a call in flight
-- has long been answered). The function marks each sent or failed, so an event goes out once; a database without the
-- function deployed simply tries again next minute.
create index push_events_unsent_idx on public.push_events (created_at) where sent_at is null and error is null;

create function public.push_events_resend()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.push_post_events(array(
    select e.id from public.push_events e
     where e.sent_at is null and e.error is null
       and e.created_at < now() - interval '90 seconds'
       and e.created_at > now() - interval '1 hour'
     order by e.created_at
     limit 200));
end;
$$;

revoke all on function public.push_events_resend() from public, anon, authenticated;

select cron.schedule('resend-push-events', '* * * * *', $$ select public.push_events_resend() $$);
