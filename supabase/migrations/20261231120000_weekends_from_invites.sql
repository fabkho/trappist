-- Weekends come from invite codes, not from the member (spec 4.1, 4.2, 4.6).
--
-- Each invite code can belong to a weekend (invite_codes.weekend_id, from the
-- orga migration, until now informational). From here on that link is what
-- gives a member her weekends:
--
--   * Signing up with a weekend's code links her to that weekend, at the moment
--     the code is paid for (admit_user, on confirmation).
--   * redeem_invite(code): a member who was at another weekend enters that
--     weekend's code in Profil bearbeiten ("Einladungscode einlösen"). It costs
--     one use like a signup and is refused when the code is unknown, revoked,
--     expired, used up, has no weekend, or the weekend is already hers. Each
--     redemption is recorded (invite_redemptions), so the Orga's code page can
--     say who redeemed it next to who joined with it.
--   * The Orga adds and removes weekends on a member
--     (admin_add_member_weekend, admin_remove_member_weekend), logged in the
--     Protokoll (member_weekend_added / member_weekend_removed).
--
-- A member no longer picks or removes weekends herself: set_weekends() is
-- gone, and so are the profile_weekends insert/delete policies and grants that
-- let her write the table directly.
--
-- A code without a weekend stays possible, for the Orga (onboarding another
-- admin, say). Whoever joins with one simply has no weekend until a weekend's
-- code or the Orga gives her one, so a weekend is no longer required for a
-- complete profile: profile_missing() stops naming it and the deferred trigger
-- that kept the last link (profile_weekends_keep_minimum) is dropped. Nothing
-- raises weekends_required any more. Existing profile_weekends rows stay.
--
-- The host is unchanged: "bei allen Wochenenden dabei" (is_host_account()).

-- ------------------------------------------------------------------ the log

alter table public.admin_log drop constraint admin_log_action_known;
alter table public.admin_log add constraint admin_log_action_known check (action in (
  'weekend_created', 'weekend_updated', 'weekend_retired', 'weekend_restored',
  'invite_created', 'invite_revoked',
  'member_banned', 'member_unbanned',
  'report_resolved',
  'profile_hidden', 'profile_shown',
  'member_weekend_added', 'member_weekend_removed'));

comment on column public.invite_codes.weekend_id is
  'The weekend the code belongs to: signing up with it (admit_user) or redeeming it (redeem_invite) links '
  'the member to this weekend. Null for a code without a weekend, for the Orga''s own purposes (onboarding '
  'another admin): it admits, but gives no weekend and cannot be redeemed.';

-- ----------------------------------------------------- what members may write

-- The weekends migration let a member link and unlink herself; the code does
-- that now, and the Orga. Reading stays as it is (profile_weekends_select_gated).
drop policy profile_weekends_insert_own on public.profile_weekends;
drop policy profile_weekends_delete_own on public.profile_weekends;
revoke insert, delete on public.profile_weekends from authenticated;

drop function public.set_weekends(uuid[]);

-- ---------------------------------------------------- no weekend is required

drop trigger profile_weekends_keep_minimum on public.profile_weekends;
drop function public.profile_weekends_keep_minimum();

-- As in 20261222120000_host_without_weekends.sql, without the weekends.
create or replace function public.profile_missing(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select array_remove(array[
    case when p.name is null then 'name' end,
    case when p.birth_date is null then 'birth_date' end,
    case when p.city is null or p.lat is null or p.lng is null then 'city' end,
    case when p.genres is null or cardinality(p.genres) = 0 then 'genres' end,
    case when 'andere' = any(p.genres) and p.genre_other is null then 'genre_other' end,
    case when not exists (select 1 from public.books b where b.profile_id = p.id and b.kind = 'top')
         then 'top_books' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$$;

comment on function public.profile_missing(uuid) is
  'Keys of the required fields a profile still lacks: name, birth_date, city, genres, genre_other, top_books. '
  'Weekends are not among them: they come from invite codes and the Orga. Empty when complete enough to be '
  'completed; null when there is no such profile.';

revoke all on function public.profile_missing(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------- redemptions

create table public.invite_redemptions (
  invite_code_id uuid not null references public.invite_codes on delete cascade,
  account_id     uuid not null references public.accounts on delete cascade,
  weekend_id     uuid references public.weekends on delete set null,
  redeemed_at    timestamptz not null default now(),
  primary key (invite_code_id, account_id)
);

comment on table public.invite_redemptions is
  'Who redeemed which invite code from her profile (redeem_invite), and for which weekend. Next to '
  'accounts.invite_code_id (who joined with it), so every use of a code has a name. Written only by '
  'redeem_invite(); read by admins through admin_invite().';

create index invite_redemptions_account_idx on public.invite_redemptions (account_id);

alter table public.invite_redemptions enable row level security;
revoke all on public.invite_redemptions from anon, authenticated;

-- ------------------------------------------------------------------ signup

-- As in 20261002130000_consume_invite_on_confirmation.sql, plus the code's
-- weekend: paid for and linked in the same moment.
create or replace function public.admit_user(p_id uuid, p_meta jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_invite public.invite_codes%rowtype;
begin
  -- An address can be confirmed more than once (an email change, a row fixed by
  -- hand). The invite was already paid for the first time.
  if exists (select 1 from public.accounts where id = p_id) then
    return;
  end if;

  v_invite := public.signup_invite(p_meta, true);

  update public.invite_codes set uses = uses + 1 where id = v_invite.id;

  insert into public.accounts (id, invite_code_id, terms_accepted_at)
  values (p_id, v_invite.id, now());

  -- The name is collected by the profile wizard (M1), not at signup: the
  -- address and the invite are all an account needs to exist.
  insert into public.profiles (id, name)
  values (p_id, nullif(trim(p_meta ->> 'name'), ''));

  -- The weekend the code belongs to is hers from the start. A code without one
  -- (the Orga's) gives none.
  if v_invite.weekend_id is not null then
    insert into public.profile_weekends (profile_id, weekend_id)
    values (p_id, v_invite.weekend_id)
    on conflict do nothing;
  end if;
end;
$$;

revoke all on function public.admit_user(uuid, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------ redeem_invite

create or replace function public.redeem_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := nullif(upper(btrim(coalesce(p_code, ''))), '');
  v_invite public.invite_codes%rowtype;
  v_weekend public.weekends%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- The request guard already refuses a banned member's token; asked again here
  -- so the rule holds for any caller.
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'profile_missing' using errcode = 'no_data_found';
  end if;
  if v_code is null then
    raise exception 'invite_code_required' using errcode = 'check_violation';
  end if;

  -- Locked like a signup's, so two redemptions cannot both take the last use.
  select * into v_invite from public.invite_codes where code = v_code::citext for update;
  if not found then
    raise exception 'invite_code_invalid' using errcode = 'check_violation';
  end if;
  if v_invite.weekend_id is null then
    raise exception 'invite_code_no_weekend' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.profile_weekends
              where profile_id = v_uid and weekend_id = v_invite.weekend_id) then
    raise exception 'invite_weekend_already_yours' using errcode = 'unique_violation';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'invite_code_revoked' using errcode = 'check_violation';
  end if;
  if v_invite.expires_at is not null and v_invite.expires_at <= now() then
    raise exception 'invite_code_expired' using errcode = 'check_violation';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'invite_code_exhausted' using errcode = 'check_violation';
  end if;

  select * into v_weekend from public.weekends where id = v_invite.weekend_id;

  update public.invite_codes set uses = uses + 1 where id = v_invite.id;
  insert into public.profile_weekends (profile_id, weekend_id) values (v_uid, v_weekend.id);
  insert into public.invite_redemptions (invite_code_id, account_id, weekend_id)
  values (v_invite.id, v_uid, v_weekend.id)
  on conflict (invite_code_id, account_id) do update set weekend_id = excluded.weekend_id,
                                                         redeemed_at = excluded.redeemed_at;

  return jsonb_build_object('id', v_weekend.id, 'title', v_weekend.title, 'starts_on', v_weekend.starts_on,
                            'ends_on', v_weekend.ends_on, 'location', v_weekend.location);
end;
$$;

comment on function public.redeem_invite(text) is
  'A signed-in member (not banned) enters another weekend''s invite code ("Einladungscode einlösen"): the '
  'code''s weekend becomes hers, the code loses one use like at a signup, and the redemption is recorded. '
  'Returns the weekend {id, title, starts_on, ends_on, location}. Case and surrounding blanks do not matter. '
  'Raises not_signed_in, account_banned, profile_missing, invite_code_required, invite_code_invalid (unknown), '
  'invite_code_no_weekend (an Orga code), invite_weekend_already_yours, invite_code_revoked, '
  'invite_code_expired, invite_code_exhausted.';

revoke all on function public.redeem_invite(text) from public, anon;
grant execute on function public.redeem_invite(text) to authenticated;

-- ------------------------------------------------------ the Orga's weekends

create or replace function public.admin_add_member_weekend(p_member uuid, p_weekend uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_title text;
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  -- From the weekends the Orga still offers; a retired one is restored first.
  select title into v_title from public.weekends where id = p_weekend and is_active;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  insert into public.profile_weekends (profile_id, weekend_id) values (p_member, p_weekend)
  on conflict do nothing;
  if not found then
    return false;
  end if;

  perform public.admin_log_write('member_weekend_added', p_member, public.account_label(p_member),
    jsonb_build_object('weekend_id', p_weekend, 'weekend_title', v_title));
  return true;
end;
$$;

comment on function public.admin_add_member_weekend(uuid, uuid) is
  'The Orga links member p_member to active weekend p_weekend. Returns whether it changed anything '
  '(false when she already had it; then nothing is logged). Logged as member_weekend_added with the '
  'weekend''s id and title. Raises admin_member_unavailable, admin_weekend_unavailable (unknown or retired), '
  'admin_only.';

revoke all on function public.admin_add_member_weekend(uuid, uuid) from public, anon;
grant execute on function public.admin_add_member_weekend(uuid, uuid) to authenticated;

create or replace function public.admin_remove_member_weekend(p_member uuid, p_weekend uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_title text;
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;

  select w.title into v_title from public.weekends w where w.id = p_weekend;
  delete from public.profile_weekends where profile_id = p_member and weekend_id = p_weekend;
  if not found then
    return false;
  end if;

  perform public.admin_log_write('member_weekend_removed', p_member, public.account_label(p_member),
    jsonb_build_object('weekend_id', p_weekend, 'weekend_title', v_title));
  return true;
end;
$$;

comment on function public.admin_remove_member_weekend(uuid, uuid) is
  'The Orga unlinks member p_member from weekend p_weekend (retired ones too). Her last weekend may go: a '
  'weekend is not required. Returns whether it changed anything (false when she did not have it; then '
  'nothing is logged). Logged as member_weekend_removed. Raises admin_member_unavailable, admin_only.';

revoke all on function public.admin_remove_member_weekend(uuid, uuid) from public, anon;
grant execute on function public.admin_remove_member_weekend(uuid, uuid) to authenticated;

-- ------------------------------------------------------------- admin_member

-- As in 20261229120000_hidden_admin.sql, plus `weekends`: her links with ids,
-- dates and whether the weekend is still active, for the Orga's add and remove.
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
           'weekends', coalesce((select jsonb_agg(jsonb_build_object(
                                          'id', w.id, 'title', w.title, 'starts_on', w.starts_on,
                                          'ends_on', w.ends_on, 'is_active', w.is_active)
                                        order by w.starts_on desc, w.title)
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
  'label}), profile (name, photo, city, birth_date, age, weekend_titles, weekends [{id, title, starts_on, '
  'ends_on, is_active}], genres, books, bio; completed, missing keys), ban (banned, banned_at, banned_by + '
  'name, ban_reason), reports about her (all, open). Never her chats, never her phone. Raises '
  'admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------- admin_invite

-- As in 20261215140000_orga.sql, plus `redeemed`: who redeemed the code from
-- her profile, so every use has a name.
create or replace function public.admin_invite(p_id uuid)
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
           'id', c.id, 'code', c.code, 'label', c.label, 'max_uses', c.max_uses, 'uses', c.uses,
           'remaining', greatest(c.max_uses - c.uses, 0), 'expires_at', c.expires_at,
           'weekend_id', c.weekend_id, 'weekend_title', w.title, 'revoked_at', c.revoked_at,
           'state', public.invite_state(c), 'created_at', c.created_at, 'created_by', c.created_by,
           'created_by_name', public.account_label(c.created_by),
           'joined', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'member_id', a.id, 'name', p.name, 'email', u.email,
                      'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
                      'joined_at', a.created_at, 'completed', p.completed_at is not null,
                      'banned', a.banned_at is not null)
                    order by a.created_at desc, a.id)
               from public.accounts a
               join auth.users u on u.id = a.id
               left join public.profiles p on p.id = a.id
              where a.invite_code_id = c.id), '[]'::jsonb),
           'redeemed', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'member_id', a.id, 'name', p.name, 'email', u.email,
                      'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
                      'joined_at', r.redeemed_at, 'completed', p.completed_at is not null,
                      'banned', a.banned_at is not null)
                    order by r.redeemed_at desc, a.id)
               from public.invite_redemptions r
               join public.accounts a on a.id = r.account_id
               join auth.users u on u.id = a.id
               left join public.profiles p on p.id = a.id
              where r.invite_code_id = c.id), '[]'::jsonb))
    into v_result
    from public.invite_codes c
    left join public.weekends w on w.id = c.weekend_id
   where c.id = p_id;

  if v_result is null then
    raise exception 'admin_invite_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_invite(uuid) is
  'One invite code as admin_invites() reads it, plus joined: the accounts that came in on it [{member_id, '
  'name (null before the wizard), email, avatar_path, updated_at, joined_at, completed, banned}], newest '
  'first, and redeemed: the members who redeemed it from their profile, the same shape with joined_at '
  'being when they redeemed it. Raises admin_invite_unavailable, admin_only.';
