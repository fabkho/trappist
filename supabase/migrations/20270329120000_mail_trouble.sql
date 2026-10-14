-- The Orga hears when the sign-in mail has trouble (docs/plans/mail-fallback.md, "Telling the Orga"):
--
--   mail_trouble_report(kind, attempts, account)   called by the Edge Function `send-auth-email` (service role)
--       when the hook fell back to Brevo (`mail_fallback`) or neither provider could send (`mail_failed`):
--       one Protokoll line (admin_log, no actor) and a push to the admins, at most one per kind and hour
--   admin_mail_status()                            today's counts for the Orga's home line „Mail: Fallback heute 3×“
--   push kinds orga_mail_cap | orga_mail_fallback | orga_mail_failed, one switch `orga_mail` (admins, on by default)
--
-- Nothing is written about the mail itself: never the code, never the address. The line carries the account id of
-- the recipient when the event named one, and for each provider its name, the HTTP status and the word it gave
-- (`daily_quota_exceeded`, `unauthorized`, `timeout` …).
--
-- Three of Supabase's functions are changed in place from their live definition rather than rewritten, so a migration
-- written in parallel that also touches them is not undone: the Protokoll's and the push queue's list of known kinds,
-- and export_my_data (which gains the new switch).

-- ---------------------------------------------------------------- the Protokoll

do $$
declare
  v_list text;
begin
  select substring(pg_get_constraintdef(c.oid) from 'ARRAY\[(.*)\]')
    into v_list
    from pg_constraint c
   where c.conrelid = 'public.admin_log'::regclass and c.conname = 'admin_log_action_known';
  if v_list is null then
    raise exception 'admin_log_action_known not found';
  end if;
  alter table public.admin_log drop constraint admin_log_action_known;
  execute format(
    'alter table public.admin_log add constraint admin_log_action_known check (action in (%s, %L, %L))',
    regexp_replace(v_list, '::text', '', 'g'), 'mail_fallback', 'mail_failed');
end;
$$;

-- ------------------------------------------------------------------ the queue

do $$
declare
  v_list text;
begin
  select substring(pg_get_constraintdef(c.oid) from 'ARRAY\[(.*)\]')
    into v_list
    from pg_constraint c
   where c.conrelid = 'public.push_events'::regclass and c.conname = 'push_events_kind';
  if v_list is null then
    raise exception 'push_events_kind not found';
  end if;
  alter table public.push_events drop constraint push_events_kind;
  execute format(
    'alter table public.push_events add constraint push_events_kind check (kind in (%s, %L, %L, %L))',
    regexp_replace(v_list, '::text', '', 'g'), 'orga_mail_cap', 'orga_mail_fallback', 'orga_mail_failed');
end;
$$;

-- On for every admin until she turns it off. Kept for everyone (a member's stays unused: the rule below asks for an admin).
alter table public.notification_prefs
  add column orga_mail boolean not null default true;

comment on column public.notification_prefs.orga_mail is
  'Admins only (anybody else''s is never asked): a push when the sign-in mail has trouble (Resend''s day is over and Brevo '
  'took over, or neither could send). On unless she turned it off.';

-- As in 20270326120000_feed_comments_push.sql, plus the Orga's mail kinds: they go to an admin who is not banned, have
-- no actor and no post, and follow the one switch.
create or replace function public.push_wanted(p_recipient uuid, p_actor uuid, p_kind text, p_post uuid default null)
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
           else
             p_actor is not null
             and p_recipient <> p_actor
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

comment on function public.push_wanted(uuid, uuid, text, uuid) is
  'Whether p_recipient is to hear of p_kind from p_actor (about post p_post for the feed_* kinds): not herself, '
  'no block, nobody banned, a device, the switch on (no row: the defaults) and, for a Feed kind, the post still '
  'readable for her. The Orga''s orga_mail_* kinds have no actor: they go to an admin (not banned) with a device and '
  'orga_mail on. Asked when an event is written and again when it is sent.';

-- Her settings: the three of the chat, the six of the Feed, and the admins' one.
drop function public.get_notification_prefs();

create function public.get_notification_prefs()
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean,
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
           coalesce(n.orga_mail, true),
           n.updated_at
      from (select 1) as one
      left join public.notification_prefs n on n.profile_id = v_uid;
end;
$$;

comment on function public.get_notification_prefs() is
  'The caller''s notification settings: requests, messages, accepts, the Feed''s feed_comments, feed_replies, '
  'feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts (true unless she turned it off; reactions and '
  'friends'' posts are off until she turns them on) and orga_mail (an admin''s push for trouble with the sign-in mail; '
  'on), updated_at (null while she never changed anything). Always one row. Raises not_signed_in.';

revoke all on function public.get_notification_prefs() from public, anon;
grant execute on function public.get_notification_prefs() to authenticated;

drop function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);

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
  p_orga_mail boolean default null)
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean,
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
     feed_comments, feed_replies, feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts, orga_mail)
  values (v_uid, coalesce(p_requests, true), coalesce(p_messages, true), coalesce(p_accepts, true),
          coalesce(p_feed_comments, true), coalesce(p_feed_replies, true), coalesce(p_feed_reactions, false),
          coalesce(p_feed_poll_ended, true), coalesce(p_feed_pinned, true), coalesce(p_feed_friend_posts, false),
          coalesce(p_orga_mail, true))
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
        updated_at        = now();

  return query select * from public.get_notification_prefs();
end;
$$;

comment on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'Changes the caller''s notification settings; a null argument leaves that switch as it is. Returns the '
  'settings as they are now (like get_notification_prefs). Raises not_signed_in.';

revoke all on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- Her export lists her settings; the new one is among them (the function is read from the database and changed by one line).
do $$
declare
  v_def text := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, '''feed_friend_posts'', n.feed_friend_posts,', '''feed_friend_posts'', n.feed_friend_posts, ''orga_mail'', n.orga_mail,');
  if v_new = v_def then
    raise exception 'export_my_data: the notification settings were not found';
  end if;
  execute v_new;
end;
$$;

-- ------------------------------------------------------------------ the report

-- Called by the Edge Function `send-auth-email` after it answered Supabase (service role only: no member and no admin
-- can write a line). p_attempts is what each provider answered, [{provider, status, reason}], cleaned here to exactly
-- that (a provider we know, a three-digit status or null, a word of letters, digits and underscores): nothing else
-- the function might hand over is kept. p_account is the recipient's account id when the event named one and it exists.
create or replace function public.mail_trouble_report(p_kind text, p_attempts jsonb, p_account uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_attempts jsonb;
  v_account uuid;
  v_push text;
  v_admin uuid;
begin
  if p_kind not in ('mail_fallback', 'mail_failed') then
    raise exception 'mail_trouble_kind' using errcode = 'invalid_parameter_value';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
                    'provider', a.value ->> 'provider',
                    'status', case when a.value ->> 'status' ~ '^[1-5][0-9]{2}$' then (a.value ->> 'status')::integer end,
                    'reason', a.value ->> 'reason')
                  order by a.ordinality), '[]'::jsonb)
    into v_attempts
    from jsonb_array_elements(case when jsonb_typeof(p_attempts) = 'array' then p_attempts else '[]'::jsonb end)
         with ordinality as a(value, ordinality)
   where a.value ->> 'provider' in ('resend', 'brevo')
     and coalesce(a.value ->> 'reason', '') ~ '^[a-z0-9_]{1,60}$';

  select ac.id into v_account from public.accounts ac where ac.id = p_account;

  insert into public.admin_log (actor_id, actor_label, action, target_id, target_label, detail)
  values (null, null, p_kind, v_account, null, jsonb_build_object('attempts', v_attempts));

  -- The push: Resend's day is over (its first answer), Brevo took over for another reason, or nobody could send.
  v_push := case
              when p_kind = 'mail_failed' then 'orga_mail_failed'
              when exists (select 1 from jsonb_array_elements(v_attempts) x
                            where x ->> 'provider' = 'resend' and x ->> 'reason' = 'daily_quota_exceeded')
                then 'orga_mail_cap'
              else 'orga_mail_fallback'
            end;

  -- At most one per kind and hour, whoever asks first (two reports at once take turns).
  perform pg_advisory_xact_lock(hashtext('mail_trouble_report'));
  if exists (select 1 from public.push_events e
              where e.kind = v_push and e.created_at > now() - interval '1 hour') then
    return;
  end if;
  for v_admin in select ac.id from public.accounts ac where ac.role = 'admin' and ac.banned_at is null loop
    perform public.push_enqueue(v_admin, v_push, null, null);
  end loop;
end;
$$;

comment on function public.mail_trouble_report(text, jsonb, uuid) is
  'For the Edge Function send-auth-email (service role only): the hook fell back to Brevo (p_kind mail_fallback) or '
  'neither provider sent (mail_failed). Writes a Protokoll line without actor (target: the recipient''s account id if '
  'known; detail: the providers'' answers, name, status and word, never the code or the address) and queues one push '
  'to every admin per kind and hour (orga_mail_cap when Resend answered daily_quota_exceeded, orga_mail_fallback for '
  'another reason, orga_mail_failed), if she wants it. Raises mail_trouble_kind.';

revoke all on function public.mail_trouble_report(text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.mail_trouble_report(text, jsonb, uuid) to service_role;

-- ----------------------------------------------------------------- the status

-- The Orga's home line: how often the mail has had trouble today (the Orga's day, Europe/Berlin).
create or replace function public.admin_mail_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return (select jsonb_build_object(
                   'fallback_today', count(*) filter (where l.action = 'mail_fallback'),
                   'failed_today', count(*) filter (where l.action = 'mail_failed'))
            from public.admin_log l
           where l.action in ('mail_fallback', 'mail_failed')
             and l.at >= date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin');
end;
$$;

comment on function public.admin_mail_status() is
  'How many sign-in mails went through Brevo (fallback_today) and how many could not be sent at all (failed_today) '
  'since midnight Berlin time, as {fallback_today, failed_today}. Raises admin_only.';

revoke all on function public.admin_mail_status() from public, anon;
grant execute on function public.admin_mail_status() to authenticated;
