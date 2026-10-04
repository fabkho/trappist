-- An admin can hide her profile from members (spec 3, 4.5, 4.6).
--
-- The owner's admin account completes a profile to try the app with somebody,
-- and is hidden again once the app is public: kept, not removed. One flag,
-- accounts.hidden, on the account rather than the profile, because it is a
-- fact about what the account may do (like is_host and banned_at), only an
-- admin may hold it, and accounts is never readable by other members (a
-- profiles column would be granted to every member who can see the row).
-- Default false: visible.
--
-- Hidden means: invisible to members exactly as an unfinished profile is.
--
--   * member_visible(id), the caller-side rule every discovery path asks (the
--     gate policies on profiles, books and profile_weekends, the connections
--     select policy, map_members(), member_profile(), request_connection()),
--     learns `not hidden` for anybody but the caller herself. So she is not on
--     the map, her sheet does not open, nobody can ask her to connect and her
--     rows are not readable, for every member and every other admin (an admin's
--     map is a member's map). She still sees everybody: the rule is
--     asymmetric, it asks only about the member looked at.
--   * visible_between(viewer, member) stays as it is. It is the rule of what
--     already exists between two members (conversations, their messages,
--     inbox rows, answering a pending request, Realtime, the host's
--     conversations), so a connection or a conversation she has keeps working
--     on both sides: both still read and write the chat, the inbox shows her
--     name and photo there. Opening her sheet from such a chat reads like any
--     member who cannot be seen ("nicht mehr verfügbar"). Pending requests
--     between her and a member stay and may be answered or withdrawn.
--   * She cannot ask anybody to connect while hidden
--     (connection_requester_hidden): a request would put somebody in a
--     member's inbox whose profile cannot be opened.
--   * Push is untouched: push_wanted() asks blocks and bans, never this rule,
--     so nothing she or anybody else is told changes.
--
-- Set only through set_profile_hidden(hidden): an admin (not banned) about her
-- own account, never the host (she must stay reachable: host_cannot_hide), and
-- logged in the Protokoll (profile_hidden / profile_shown). Server-side the
-- flag needs the admin role (accounts_hidden_is_admin) and excludes the host
-- (accounts_host_not_hidden), so demoting a hidden admin or making her the host
-- means showing her first (README "Hiding an admin").
--
-- The Orga sees her as before (admin_members, admin_member carry `hidden`);
-- her export carries the flag.

-- ------------------------------------------------------------- the account

alter table public.accounts
  add column hidden boolean not null default false,
  add constraint accounts_hidden_is_admin check (not hidden or role = 'admin'),
  add constraint accounts_host_not_hidden check (not (hidden and is_host));

comment on column public.accounts.hidden is
  'The admin hid her profile from members (spec 4.5): off the map, no sheet, no requests, like an unfinished '
  'profile (member_visible). Only for an admin (accounts_hidden_is_admin), never the host '
  '(accounts_host_not_hidden). Written only by set_profile_hidden(); readable by her and admins.';

-- No grant covers the column: `grant update (role)` stays the only one, so a
-- member's or admin's request cannot write it except through the function.

-- -------------------------------------------------------------- the question

create or replace function public.profile_hidden(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.accounts a where a.id = p_id and a.hidden);
$$;

comment on function public.profile_hidden(uuid) is
  'Whether p_id hid her profile from members (accounts.hidden). The database''s own question '
  '(member_visible); not callable by members: asked about somebody else it would tell them.';

revoke all on function public.profile_hidden(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------ member_visible

-- As in 20261110120000_conversations.sql, plus the flag of the member looked
-- at. Never her own: she always sees herself once complete (is_me on the map,
-- her own sheet).
create or replace function public.member_visible(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.visible_between(auth.uid(), p_id)
     and (p_id = auth.uid() or not public.profile_hidden(p_id));
$$;

comment on function public.member_visible(uuid) is
  'Whether the caller may see member p_id as a member: visible_between(caller, p_id) (both profiles complete, '
  'no block either way, neither banned) and p_id has not hidden her profile (accounts.hidden), unless p_id is '
  'the caller. The rule the gate policies, the map, the sheet and connect requests ask; what already exists '
  'between two members (chats, inbox, pending requests) asks visible_between alone. Takes no viewer argument '
  'on purpose: nobody can ask it about a pair she is not part of.';

-- -------------------------------------------------------- request_connection

-- As in 20261101130000_connections.sql, with one refusal more: a hidden admin
-- asks nobody.
create or replace function public.request_connection(p_addressee uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_addressee is null or p_addressee = v_uid then
    raise exception 'connection_self' using errcode = 'check_violation';
  end if;
  if not public.profile_is_complete(v_uid) then
    raise exception 'connection_profile_incomplete' using errcode = 'check_violation';
  end if;
  -- Her request would land in an inbox whose sender cannot be opened.
  if public.profile_hidden(v_uid) then
    raise exception 'connection_requester_hidden' using errcode = 'check_violation';
  end if;
  -- Unfinished, gone, blocked and hidden all read the same: she is not
  -- somebody the caller can see, so not somebody she can ask.
  if not public.member_visible(p_addressee) then
    raise exception 'connection_member_unavailable' using errcode = 'check_violation';
  end if;

  -- One request at a time per member (the limit cannot be raced past) and per
  -- pair (two members asking each other at once meet one row, not a unique
  -- violation). Requester lock first; the pair lock is shared, so no cycle.
  perform pg_advisory_xact_lock(hashtextextended('connection_requester:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(
    'connection_pair:' || least(v_uid, p_addressee)::text || greatest(v_uid, p_addressee)::text, 0));

  select * into v_row from public.connections c
   where least(c.requester_id, c.addressee_id) = least(v_uid, p_addressee)
     and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_addressee)
   for update;

  if found then
    if v_row.status = 'accepted' then
      raise exception 'connection_already_connected' using errcode = 'unique_violation';
    end if;
    if v_row.requester_id = v_uid and (v_row.status = 'pending' or v_row.withdrawn_at is null) then
      -- Pending, or declined while she still sees it as pending: the same refusal.
      raise exception 'connection_already_requested' using errcode = 'unique_violation';
    end if;
    if v_row.addressee_id = v_uid and v_row.status = 'pending' then
      raise exception 'connection_incoming_pending' using errcode = 'unique_violation';
    end if;
  end if;

  -- Counted after the pair rules, so a refusal for another reason costs nothing.
  delete from public.connection_request_log
   where requester_id = v_uid and requested_at <= now() - interval '24 hours';
  if (select count(*) from public.connection_request_log where requester_id = v_uid) >= 20 then
    raise exception 'connection_rate_limited' using errcode = 'check_violation';
  end if;
  insert into public.connection_request_log (requester_id) values (v_uid);

  if v_row.id is null then
    insert into public.connections (requester_id, addressee_id)
    values (v_uid, p_addressee)
    returning id into v_id;
  elsif v_row.requester_id = v_uid then
    -- Her own declined request, which she had withdrawn: asking again lands
    -- back on it. The decline stands and reaches nobody; she sees `requested`,
    -- with a new id and dated now like any fresh request, so nothing she can
    -- read tells this row from one that never was declined.
    update public.connections
       set id = gen_random_uuid(), withdrawn_at = null, created_at = now()
     where id = v_row.id
    returning id into v_id;
  else
    -- She once declined the other member, who now hears from her: the old row
    -- becomes a fresh pending request in her direction (new id, new date).
    update public.connections
       set id = gen_random_uuid(), requester_id = v_uid, addressee_id = p_addressee, status = 'pending',
           created_at = now(), responded_at = null, withdrawn_at = null
     where id = v_row.id
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

comment on function public.request_connection(uuid) is
  'The caller asks p_addressee to connect; returns the connection id. Raises connection_self, '
  'connection_profile_incomplete, connection_requester_hidden (she hid her profile), '
  'connection_member_unavailable (also: p_addressee hid hers), connection_already_connected, '
  'connection_already_requested (also after a hidden decline), connection_incoming_pending, '
  'connection_rate_limited (20 per requester per 24 h).';

revoke all on function public.request_connection(uuid) from public, anon;
grant execute on function public.request_connection(uuid) to authenticated;

-- ------------------------------------------------------------------ the log

alter table public.admin_log drop constraint admin_log_action_known;
alter table public.admin_log add constraint admin_log_action_known check (action in (
  'weekend_created', 'weekend_updated', 'weekend_retired', 'weekend_restored',
  'invite_created', 'invite_revoked',
  'member_banned', 'member_unbanned',
  'report_resolved',
  'profile_hidden', 'profile_shown'));

-- ------------------------------------------------------- set_profile_hidden

create or replace function public.set_profile_hidden(p_hidden boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid;
  v_was boolean;
begin
  if p_hidden is null then
    raise exception 'profile_hidden_required' using errcode = 'check_violation';
  end if;
  -- admin_only for a member, a banned admin and nobody signed in.
  v_uid := public.require_admin();

  select a.hidden into v_was from public.accounts a where a.id = v_uid for update;
  if p_hidden and public.is_host_account(v_uid) then
    raise exception 'host_cannot_hide' using errcode = 'check_violation';
  end if;

  if v_was is distinct from p_hidden then
    update public.accounts set hidden = p_hidden where id = v_uid;
    perform public.admin_log_write(case when p_hidden then 'profile_hidden' else 'profile_shown' end,
                                   v_uid, public.account_label(v_uid));
  end if;
  return p_hidden;
end;
$$;

comment on function public.set_profile_hidden(boolean) is
  'An admin hides (true) or shows (false) her own profile to members; returns the flag as stored. Idempotent; '
  'a change is logged (profile_hidden / profile_shown). Raises profile_hidden_required, admin_only (members, '
  'a banned admin), host_cannot_hide (the host must stay reachable; showing is always allowed).';

revoke all on function public.set_profile_hidden(boolean) from public, anon;
grant execute on function public.set_profile_hidden(boolean) to authenticated;

-- ----------------------------------------------------------------- the Orga

-- As in 20261215140000_orga.sql, plus `hidden`.
drop function public.admin_members(text, text);

create function public.admin_members(p_search text default null, p_filter text default 'all')
returns table (
  id          uuid,
  name        text,
  email       text,
  avatar_path text,
  updated_at  timestamptz,
  city        text,
  role        text,
  is_host     boolean,
  completed   boolean,
  banned      boolean,
  joined_at   timestamptz,
  hidden      boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_filter text := coalesce(p_filter, 'all');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_admin();
  if v_filter not in ('all', 'incomplete', 'admin', 'banned') then
    raise exception 'admin_filter_invalid' using errcode = 'check_violation';
  end if;

  return query
    select a.id, p.name, u.email::text, p.avatar_path, p.updated_at, p.city, a.role::text, a.is_host,
           p.completed_at is not null, a.banned_at is not null, a.created_at, a.hidden
      from public.accounts a
      join auth.users u on u.id = a.id
      left join public.profiles p on p.id = a.id
     where case v_filter
             when 'all' then a.banned_at is null
             -- Members still in the wizard; an admin who never fills in a
             -- profile (the owner's account) is not one of them.
             when 'incomplete' then a.banned_at is null and p.completed_at is null and a.role = 'member'
             when 'admin' then a.banned_at is null and a.role = 'admin'
             else a.banned_at is not null
           end
       and (v_search is null
            or p.name ilike '%' || v_search || '%'
            or u.email ilike '%' || v_search || '%'
            or p.city ilike '%' || v_search || '%')
     order by p.name nulls last, u.email, a.id;
end;
$$;

comment on function public.admin_members(text, text) is
  'The member list: p_filter all (not banned) | incomplete (members, not admins, still in the wizard) | '
  'admin | banned, p_search matched in name, address and city. id, name, email, avatar_path (+ updated_at), '
  'city, role, is_host, completed, banned, joined_at, hidden (an admin who hid her profile from members); by '
  'name. Raises admin_filter_invalid, admin_only.';

revoke all on function public.admin_members(text, text) from public, anon;
grant execute on function public.admin_members(text, text) to authenticated;

create or replace function public.admin_member(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
           'id', a.id, 'email', u.email, 'role', a.role, 'is_host', a.is_host, 'hidden', a.hidden,
           'joined_at', a.created_at, 'terms_accepted_at', a.terms_accepted_at,
           'invite', case when i.id is null then null
                          else jsonb_build_object('id', i.id, 'code', i.code, 'label', i.label) end,
           'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at, 'city', p.city,
           'birth_date', p.birth_date, 'age', public.age_from(p.birth_date),
           'completed', p.completed_at is not null, 'completed_at', p.completed_at,
           'missing', coalesce(to_jsonb(public.profile_missing(a.id)), '[]'::jsonb),
           'weekend_titles', coalesce((select jsonb_agg(w.title order by w.starts_on desc, w.title)
                                         from public.profile_weekends pw
                                         join public.weekends w on w.id = pw.weekend_id
                                        where pw.profile_id = a.id), '[]'::jsonb),
           'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
           'top_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                   order by b.position)
                                    from public.books b where b.profile_id = a.id and b.kind = 'top'), '[]'::jsonb),
           'hate_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                    order by b.position)
                                     from public.books b where b.profile_id = a.id and b.kind = 'hate'), '[]'::jsonb),
           'bio', p.bio,
           'banned', a.banned_at is not null, 'banned_at', a.banned_at, 'banned_by', a.banned_by,
           'banned_by_name', public.account_label(a.banned_by), 'ban_reason', a.ban_reason,
           'reports', (select count(*)::int from public.reports r where r.reported_id = a.id),
           'open_reports', (select count(*)::int from public.reports r
                             where r.reported_id = a.id and r.resolved_at is null))
    into v_result
    from public.accounts a
    join auth.users u on u.id = a.id
    left join public.profiles p on p.id = a.id
    left join public.invite_codes i on i.id = a.invite_code_id
   where a.id = p_id;

  if v_result is null then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_member(uuid) is
  'One member for the organizer: account (email, role, is_host, hidden, joined_at, consent, invite {id, code, '
  'label}), profile (name, photo, city, birth_date, age, weekends, genres, books, bio; completed, missing keys), '
  'ban (banned, banned_at, banned_by + name, ban_reason), reports about her (all, open). Never her chats, never '
  'her phone. Raises admin_member_unavailable, admin_only.';

-- ---------------------------------------------------------------- the export

-- As in 20261220120000_web_push.sql, plus account.hidden.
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
  'account (email, role, is_host, hidden, consent, invite used), profile (her birth_date included), books, '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out), her '
  'phone, her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
