-- A morning push to the Orga about today's birthdays (member request of an admin).
--
--   push kind `birthday`            one event per admin and day: no actor, no post. WHO has her birthday is not stored on the
--                                   event: push_delivery() asks the database again when the push is sent, so a member banned,
--                                   hidden or deleted in between is not named (and a day without anybody left is not sent)
--   notification_prefs.birthdays    the admins' switch „Geburtstage der Mitglieder“ (on); only an admin is ever asked
--   birthday_members(day, except)   who counts: a complete profile with a birth date, not banned, not hidden, not the
--                                   recipient herself (she knows). The same people as the Orga's Geburtstage, minus the hidden
--   birthday_push_enqueue()         one event per admin (role admin, not banned) who has a device and the switch on, when
--                                   somebody has her birthday today (Europe/Berlin). The host is an admin by constraint (accounts_host_is_admin), so she hears it too; a plain member never does:
--                                   the Orga tab and admin_birthdays() are the admins' (require_admin)
--   birthday_push_run()             what pg_cron calls at 06:00 and 07:00 UTC: it acts only when it is 08:xx in Berlin (winter
--                                   and summer time), so the push comes at 08:00 Europe/Berlin all year
--   push_events_birthday_day_idx    one `birthday` event per recipient and Berlin day: a rerun of the cron is a no-op
--
-- Functions changed in place from their live definition, so a migration written in parallel is not undone: push_wanted,
-- push_delivery, export_my_data. get_/set_notification_prefs are re-created from their newest body
-- (20270509120000_buddy_reads.sql) plus the one column.

set lock_timeout = '3s';
set statement_timeout = '60s';

-- ------------------------------------------------------------------ the kind, the switch, once a day

alter table public.push_events drop constraint push_events_kind;
alter table public.push_events add constraint push_events_kind check (kind in (
  'message', 'request', 'accept',
  'feed_comment', 'feed_reply', 'feed_reaction', 'feed_poll_ended', 'feed_pinned', 'feed_friend_post',
  'orga_mail_cap', 'orga_mail_fallback', 'orga_mail_failed',
  'group_message', 'group_added', 'group_invite',
  'chapter_reply',
  'birthday')) not valid;
alter table public.push_events validate constraint push_events_kind;

alter table public.notification_prefs add column birthdays boolean not null default true;

comment on column public.notification_prefs.birthdays is
  'Admins only (anybody else''s is never asked): a push in the morning when members have their birthday. On unless she turned it off.';

-- At most one birthday event per recipient and day (Berlin): a second run of the cron, or two at once, writes nothing.
create unique index push_events_birthday_day_idx
  on public.push_events (recipient, ((created_at at time zone 'Europe/Berlin')::date))
  where kind = 'birthday';

-- ------------------------------------------------------------------ who has her birthday

-- The members with a birthday on p_day, soonest name first: complete profile, a birth date, not banned, not hidden (the Orga's
-- push does not name a member who asked not to be seen), and not p_except (the one who is told). age: the age she turns.
create function public.birthday_members(p_day date, p_except uuid default null)
returns table (id uuid, name text, first_name text, age integer)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, (regexp_split_to_array(btrim(p.name), '\s+'))[1],
         (extract(year from p_day) - extract(year from p.birth_date))::integer
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.birth_date is not null
     and p.completed_at is not null
     and a.banned_at is null
     and not a.hidden
     and p.id is distinct from p_except
     and public.birthday_in(p.birth_date, extract(year from p_day)::integer) = p_day
   order by p.name, p.id;
$$;

comment on function public.birthday_members(date, uuid) is
  'Who has her birthday on p_day (29 February on the 28th in a common year, as birthday_in): complete profile with a birth date, '
  'not banned, not hidden, not p_except. First name and the age she turns. Internal: the Orga''s morning push.';

revoke all on function public.birthday_members(date, uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ the switch in get_/set_notification_prefs

drop function public.get_notification_prefs();

create function public.get_notification_prefs()
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean, groups boolean, buddy_replies boolean, birthdays boolean,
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
           coalesce(n.orga_mail, true), coalesce(n.groups, true), coalesce(n.buddy_replies, true),
           coalesce(n.birthdays, true),
           n.updated_at
      from (select 1) as one
      left join public.notification_prefs n on n.profile_id = v_uid;
end;
$$;

comment on function public.get_notification_prefs() is
  'The caller''s notification settings: requests, messages, accepts, the Feed''s feed_comments, feed_replies, '
  'feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts (true unless she turned it off; reactions and '
  'friends'' posts are off until she turns them on), orga_mail (an admin''s push for trouble with the sign-in mail; on), '
  'groups („Nachrichten in Gruppen“; on), buddy_replies („Antworten in Buddy-Reads“; on) and birthdays („Geburtstage der '
  'Mitglieder“, an admin''s morning push; on), updated_at (null while she never changed anything). Always one row. '
  'Raises not_signed_in.';

revoke all on function public.get_notification_prefs() from public, anon;
grant execute on function public.get_notification_prefs() to authenticated;

drop function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);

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
  p_groups boolean default null,
  p_buddy_replies boolean default null,
  p_birthdays boolean default null)
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean, groups boolean, buddy_replies boolean, birthdays boolean,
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
     feed_comments, feed_replies, feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts, orga_mail, groups,
     buddy_replies, birthdays)
  values (v_uid, coalesce(p_requests, true), coalesce(p_messages, true), coalesce(p_accepts, true),
          coalesce(p_feed_comments, true), coalesce(p_feed_replies, true), coalesce(p_feed_reactions, false),
          coalesce(p_feed_poll_ended, true), coalesce(p_feed_pinned, true), coalesce(p_feed_friend_posts, false),
          coalesce(p_orga_mail, true), coalesce(p_groups, true), coalesce(p_buddy_replies, true),
          coalesce(p_birthdays, true))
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
        buddy_replies     = coalesce(p_buddy_replies, n.buddy_replies),
        birthdays         = coalesce(p_birthdays, n.birthdays),
        updated_at        = now();

  return query select * from public.get_notification_prefs();
end;
$$;

comment on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'Changes the caller''s notification settings; a null argument leaves that switch as it is. Returns the '
  'settings as they are now (like get_notification_prefs). Raises not_signed_in.';

revoke all on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- Her export lists her settings; the new one is among them.
do $$
declare
  v_def text := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, '''buddy_replies'', n.buddy_replies,', '''buddy_replies'', n.buddy_replies, ''birthdays'', n.birthdays,');
  if v_new = v_def then
    raise exception 'export_my_data: the notification settings were not found';
  end if;
  execute v_new;
end;
$$;

-- ------------------------------------------------------------------ the rules

-- A birthday is wanted by an admin (role admin, not banned: the Orga's) with a device and the switch on. Whether anybody has
-- her birthday is asked by the enqueue and, when the push is sent, by push_delivery().
do $$
declare
  v_def text := pg_get_functiondef('public.push_wanted(uuid, uuid, text, uuid, uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, $a$when p_kind = 'chapter_reply' then$a$,
    $b$when p_kind = 'birthday' then
             exists (select 1 from public.accounts a
                      where a.id = p_recipient and a.role = 'admin' and a.banned_at is null)
             and coalesce((select n.birthdays from public.notification_prefs n where n.profile_id = p_recipient), true)
           when p_kind = 'chapter_reply' then$b$);
  if v_new = v_def then
    raise exception 'push_wanted: the chapter_reply branch was not found';
  end if;
  execute v_new;
end;
$$;

-- What the Edge Function needs for the words: the first names and ages of the day's birthdays, as they are NOW (the day is the
-- event's, in Berlin). A birthday event with nobody left is not wanted.
do $$
declare
  v_def text := pg_get_functiondef('public.push_delivery(uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def,
    $a$'wanted', public.push_wanted(e.recipient, e.actor, e.kind, e.post_id, e.conversation_id),$a$,
    $b$'wanted', public.push_wanted(e.recipient, e.actor, e.kind, e.post_id, e.conversation_id)
                      and (e.kind <> 'birthday'
                           or exists (select 1 from public.birthday_members((e.created_at at time zone 'Europe/Berlin')::date, e.recipient))),
           'birthdays', case when e.kind = 'birthday' then (
                          select coalesce(jsonb_agg(jsonb_build_object('first_name', b.first_name, 'age', b.age) order by b.name, b.id), '[]'::jsonb)
                            from public.birthday_members((e.created_at at time zone 'Europe/Berlin')::date, e.recipient) b) end,$b$);
  if v_new = v_def then
    raise exception 'push_delivery: the wanted line was not found';
  end if;
  execute v_new;
end;
$$;

-- ------------------------------------------------------------------ the morning run

-- One event per admin who is to hear of today's birthdays (Berlin). One insert, so one call to the Edge Function
-- (push_events_dispatch). Rerun the same day: the unique index leaves it as it is. Returns how many it wrote. Internal.
create function public.birthday_push_enqueue()
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  v_n integer;
begin
  if not exists (select 1 from public.birthday_members(v_today)) then
    return 0;
  end if;
  insert into public.push_events (recipient, kind)
  select a.id, 'birthday'
    from public.accounts a
   where a.role = 'admin' and a.banned_at is null
     and public.push_wanted(a.id, null, 'birthday')
     and exists (select 1 from public.birthday_members(v_today, a.id))
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
exception when others then
  raise warning 'push: birthdays not queued: %', sqlerrm;
  return 0;
end;
$$;

comment on function public.birthday_push_enqueue() is
  'A birthday event for each admin (not banned, a device, the switch on) when somebody other than she has her birthday today '
  '(Europe/Berlin); once per admin and day. Returns how many it wrote. Internal; never raises.';

revoke all on function public.birthday_push_enqueue() from public, anon, authenticated;

-- pg_cron runs in UTC: it calls at 06:00 and 07:00, and only the call that falls in Berlin's eight o'clock does anything.
create function public.birthday_push_run()
returns integer
language sql
security definer
set search_path = public, pg_catalog
as $$
  select case when extract(hour from now() at time zone 'Europe/Berlin') = 8
              then public.birthday_push_enqueue() else 0 end;
$$;

comment on function public.birthday_push_run() is
  'The cron job: birthday_push_enqueue() when it is 08:xx in Berlin, else nothing. Internal.';

revoke all on function public.birthday_push_run() from public, anon, authenticated;

select cron.schedule('birthday-push', '0 6,7 * * *', $$ select public.birthday_push_run() $$);
