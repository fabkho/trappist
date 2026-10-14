-- The Feed, wave F1 (docs/plans/feed.md; owner's decisions of 2026-10-13): a fourth tab where members post.
-- This wave holds text posts only; each later wave widens `kind` and adds its tables.
--
--   feed_posts            a post: text, visibility (all | friends), edited, pinned, hidden by the Orga
--   feed_reactions        the chat's six emoji, one per member and post (exactly message_reactions)
--   reaction_emojis()     the six, in one place (the old chat constraint stays as it is)
--   feed_is_friend(id)    whether she and a member are connected (about herself only)
--   feed_post_visible(id) who sees what: the one rule every policy and function asks
--   feed_page / feed_post / feed_pinned / post_reactions     the reads
--   create_post / edit_post / delete_post                    her own writes
--   pin_post / unpin_post / admin_hide_post / admin_unhide_post / admin_delete_post   the Orga's, logged
--   report_feed_item      a post reported like a member (same reasons, the same 5 per 24 h)
--   feed.new              live to every member who may see a new post (a pill, never an insert under her thumb)
--
-- Who sees what is decided in the database, never in the app (RLS): „Alle“ is every member who passes
-- member_visible (all Volumes, never anon), „Nur Freunde“ the author's accepted connections, read at the time of
-- reading. A block hides both ways at once, a ban takes everything of hers away, the Orga reads „Alle“ posts as
-- a member does and a reported one through admin_report(id). Posts and reactions are written only by the
-- functions below (reactions: straight into the table like the chat's, under policies).

-- ------------------------------------------------------------ the six emoji

create or replace function public.reaction_emojis()
returns text[]
language sql
immutable
as $$
  select array['❤️', '😂', '😮', '😢', '🔥', '📚']::text[];
$$;

comment on function public.reaction_emojis() is
  'The six reaction emoji, in one place. feed_reactions checks against it; message_reactions keeps its own '
  'constraint (a pgTAP case asserts the two sets are equal).';

grant execute on function public.reaction_emojis() to authenticated;

-- ----------------------------------------------------------------- the posts

create table public.feed_posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references public.profiles on delete cascade,
  kind          text not null default 'text',
  visibility    text not null,
  body          text,
  client_id     uuid not null,
  created_at    timestamptz not null default now(),
  edited_at     timestamptz,
  pinned_at     timestamptz,
  pinned_by     uuid references auth.users on delete set null,
  hidden_at     timestamptz,
  hidden_by     uuid references auth.users on delete set null,
  hidden_reason text,
  constraint feed_posts_kind_known check (kind in ('text')),
  constraint feed_posts_visibility_known check (visibility in ('all', 'friends')),
  constraint feed_posts_body_len check (body is null or char_length(body) <= 2000),
  constraint feed_posts_text_body check (kind <> 'text' or coalesce(char_length(body), 0) >= 1),
  constraint feed_posts_pin_all check (pinned_at is null or visibility = 'all'),
  constraint feed_posts_reason_len check (hidden_reason is null or char_length(hidden_reason) <= 500),
  constraint feed_posts_client_unique unique (author_id, client_id)
);

comment on table public.feed_posts is
  'A post in the Feed (F1: kind text). visibility all = every member who passes member_visible, friends = the '
  'author''s accepted connections; edited_at is set when the body changes („bearbeitet“); pinned_at at most one '
  'row, only visibility all; hidden_at = hidden by the Orga (only the author still reads it). Written only by '
  'create_post / edit_post / delete_post and the Orga''s functions; read through RLS (feed_posts_select).';

-- The feed's order (keyset), her own posts, and the one pinned row.
create index feed_posts_created_idx on public.feed_posts (created_at desc, id desc);
create index feed_posts_author_idx on public.feed_posts (author_id, created_at desc);
create unique index feed_posts_one_pin on public.feed_posts ((true)) where pinned_at is not null;

create or replace function public.feed_posts_edited()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.edited_at := now();
  return new;
end;
$$;

revoke all on function public.feed_posts_edited() from public, anon, authenticated;

create trigger feed_posts_edited
  before update of body on public.feed_posts
  for each row when (old.body is distinct from new.body)
  execute function public.feed_posts_edited();

-- ------------------------------------------------------------ who sees what

-- Whether she and p_other are connected. About herself only: nobody can ask about a pair she is not part of.
create or replace function public.feed_is_friend(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.connections c
                  where c.status = 'accepted'
                    and ((c.requester_id = auth.uid() and c.addressee_id = p_other)
                      or (c.requester_id = p_other and c.addressee_id = auth.uid())));
$$;

comment on function public.feed_is_friend(uuid) is
  'Whether the caller and p_other have an accepted connection (the unordered pair). Asked at reading time: a later '
  'friend sees older friends-only posts.';

revoke all on function public.feed_is_friend(uuid) from public, anon;
grant execute on function public.feed_is_friend(uuid) to authenticated;

-- The one rule: her own post (a hidden one too), or one the Orga has not hidden by an author she may see, for all or
-- for her friends. member_visible: both profiles complete, no block either way, nobody banned, the author not a
-- hidden admin. The policy of feed_posts reads the same sentence on the row.
create or replace function public.feed_post_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.feed_posts p
     where p.id = p_post
       and (p.author_id = auth.uid()
            or (p.hidden_at is null
                and public.member_visible(p.author_id)
                and (p.visibility = 'all' or public.feed_is_friend(p.author_id)))));
$$;

comment on function public.feed_post_visible(uuid) is
  'Whether the caller may read post p_post: her own, or not hidden by the Orga, the author visible to her '
  '(member_visible) and visibility all or the author a friend of hers.';

revoke all on function public.feed_post_visible(uuid) from public, anon;
grant execute on function public.feed_post_visible(uuid) to authenticated;

alter table public.feed_posts enable row level security;
revoke all on public.feed_posts from anon, authenticated;
grant select on public.feed_posts to authenticated;

create policy feed_posts_select on public.feed_posts
  for select to authenticated
  using (
    author_id = (select auth.uid())
    or (hidden_at is null
        and public.member_visible(author_id)
        and (visibility = 'all' or public.feed_is_friend(author_id)))
  );

-- ---------------------------------------------------------------- reactions

create table public.feed_reactions (
  post_id    uuid not null references public.feed_posts on delete cascade,
  account_id uuid not null references public.accounts on delete cascade,
  emoji      text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, account_id),
  constraint feed_reactions_emoji_known check (emoji = any (public.reaction_emojis()))
);

comment on table public.feed_reactions is
  'One reaction per member and post (the chat''s six). Read by whoever sees the post and the reactor '
  '(feed_post_visible + member_visible), written by the member herself while she may (feed_may_react).';

create index feed_reactions_account_idx on public.feed_reactions (account_id);

-- She may react where she may read, unless she is an admin who hid her profile.
create or replace function public.feed_may_react(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select not public.profile_hidden(auth.uid()) and public.feed_post_visible(p_post);
$$;

revoke all on function public.feed_may_react(uuid) from public, anon;
grant execute on function public.feed_may_react(uuid) to authenticated;

alter table public.feed_reactions enable row level security;
revoke all on public.feed_reactions from anon, authenticated;
grant select, insert, update, delete on public.feed_reactions to authenticated;
-- created_at is the database's.
revoke insert, update on public.feed_reactions from authenticated;
grant insert (post_id, account_id, emoji), update (post_id, account_id, emoji) on public.feed_reactions to authenticated;

create policy feed_reactions_select on public.feed_reactions
  for select to authenticated
  using (public.feed_post_visible(post_id) and public.member_visible(account_id));

create policy feed_reactions_insert_own on public.feed_reactions
  for insert to authenticated
  with check (account_id = (select auth.uid()) and public.feed_may_react(post_id));

create policy feed_reactions_update_own on public.feed_reactions
  for update to authenticated
  using (account_id = (select auth.uid()) and public.feed_may_react(post_id))
  with check (account_id = (select auth.uid()) and public.feed_may_react(post_id));

create policy feed_reactions_delete_own on public.feed_reactions
  for delete to authenticated
  using (account_id = (select auth.uid()) and public.feed_may_react(post_id));

-- A changed reaction is a new moment.
create or replace function public.feed_reactions_touch()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.created_at := now();
  return new;
end;
$$;

revoke all on function public.feed_reactions_touch() from public, anon, authenticated;

create trigger feed_reactions_touch
  before update on public.feed_reactions
  for each row when (old.emoji is distinct from new.emoji)
  execute function public.feed_reactions_touch();

-- ---------------------------------------------------------------- the reads

-- One post as the app draws it. Security invoker: RLS decides what she sees, her reaction and the counts of the
-- reactors she may see (a blocked member's reaction is not in them). feed_post_unavailable reads the same for a
-- post that is gone and one she may not see.
create or replace function public.feed_post(p_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_catalog
as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
           'id', p.id,
           'author_id', p.author_id,
           'author_name', a.name,
           'author_avatar_path', a.avatar_path,
           'author_updated_at', a.updated_at,
           'kind', p.kind,
           'visibility', p.visibility,
           'body', p.body,
           'created_at', p.created_at,
           'edited_at', p.edited_at,
           'pinned', p.pinned_at is not null,
           'hidden', p.hidden_at is not null,
           'mine', p.author_id = auth.uid(),
           'can_edit', p.author_id = auth.uid() and p.hidden_at is null,
           'my_reaction', (select r.emoji from public.feed_reactions r
                            where r.post_id = p.id and r.account_id = auth.uid()),
           'reactions', coalesce((select jsonb_object_agg(x.emoji, x.n)
                                    from (select r.emoji, count(*)::int as n
                                            from public.feed_reactions r
                                           where r.post_id = p.id group by r.emoji) x), '{}'::jsonb))
    into v
    from public.feed_posts p
    left join public.profiles a on a.id = p.author_id
   where p.id = p_id;
  if v is null then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  return v;
end;
$$;

comment on function public.feed_post(uuid) is
  'One post she may read: {id, author_id, author_name, author_avatar_path, author_updated_at, kind, visibility, '
  'body, created_at, edited_at, pinned, hidden, mine, can_edit, my_reaction, reactions {emoji: count}}. '
  'Raises feed_post_unavailable (missing and not visible read the same).';

revoke all on function public.feed_post(uuid) from public, anon;
grant execute on function public.feed_post(uuid) to authenticated;

-- A page of the stream, newest first. The pinned post is not in it (feed_pinned draws it above the list, in both
-- filters), so the stream stays pure newest-first. `friends` = authors who are friends of hers, and herself.
create or replace function public.feed_page(
  p_filter text default 'all',
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_catalog
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_filter is null or p_filter not in ('all', 'friends') then
    raise exception 'feed_filter_invalid' using errcode = 'check_violation';
  end if;
  return coalesce((
    select jsonb_agg(public.feed_post(x.id) order by x.created_at desc, x.id desc)
      from (select p.id, p.created_at
              from public.feed_posts p
             where p.pinned_at is null
               and (p_before is null
                    or (p.created_at, p.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
               and (p_filter = 'all' or p.author_id = auth.uid() or public.feed_is_friend(p.author_id))
             order by p.created_at desc, p.id desc
             limit v_limit) x), '[]'::jsonb);
end;
$$;

comment on function public.feed_page(text, timestamptz, uuid, integer) is
  'A page of the Feed as a jsonb array of feed_post rows, newest first (keyset on created_at, id < p_before, '
  'p_before_id), at most p_limit (default 20, 1–50). p_filter all | friends. The pinned post is left out. '
  'Raises feed_filter_invalid, not_signed_in.';

revoke all on function public.feed_page(text, timestamptz, uuid, integer) from public, anon;
grant execute on function public.feed_page(text, timestamptz, uuid, integer) to authenticated;

-- The pinned announcement, if she may see it.
create or replace function public.feed_pinned()
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_catalog
as $$
  select public.feed_post(p.id) from public.feed_posts p where p.pinned_at is not null;
$$;

comment on function public.feed_pinned() is 'The pinned post as feed_post, or null (none, or not visible to her).';

revoke all on function public.feed_pinned() from public, anon;
grant execute on function public.feed_pinned() to authenticated;

-- Who reacted with what (the faces), newest first, for everyone who sees the post; a blocked member's reaction is not
-- there. Security invoker: the policy of feed_reactions does the filtering.
create or replace function public.post_reactions(p_post uuid)
returns table (
  account_id uuid,
  name text,
  avatar_path text,
  updated_at timestamptz,
  emoji text,
  created_at timestamptz)
language sql
stable
security invoker
set search_path = public, pg_catalog
as $$
  select r.account_id, pr.name, pr.avatar_path, pr.updated_at, r.emoji, r.created_at
    from public.feed_reactions r
    left join public.profiles pr on pr.id = r.account_id
   where r.post_id = p_post
   order by r.created_at desc, r.account_id;
$$;

comment on function public.post_reactions(uuid) is
  'Who reacted to post p_post with what, newest first; only the reactions she may read (post visible, reactor not '
  'blocked either way).';

revoke all on function public.post_reactions(uuid) from public, anon;
grant execute on function public.post_reactions(uuid) to authenticated;

-- ---------------------------------------------------------------- her writes

create or replace function public.create_post(
  p_client_id uuid,
  p_kind text,
  p_visibility text,
  p_body text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.member_visible(v_uid) then
    raise exception 'feed_not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  if p_client_id is null then
    raise exception 'feed_client_id_missing' using errcode = 'check_violation';
  end if;
  if p_kind is null or p_kind <> 'text' then
    raise exception 'feed_kind_invalid' using errcode = 'check_violation';
  end if;
  if p_visibility is null or p_visibility not in ('all', 'friends') then
    raise exception 'feed_visibility_invalid' using errcode = 'check_violation';
  end if;
  if v_body is null then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;

  -- One post at a time per member: a retry finds the first and the limit cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('feed_post:' || v_uid::text, 0));
  select p.id into v_id from public.feed_posts p where p.author_id = v_uid and p.client_id = p_client_id;
  if v_id is not null then
    return v_id;
  end if;
  if (select count(*) from public.feed_posts p
       where p.author_id = v_uid and p.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'feed_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.feed_posts (author_id, kind, visibility, body, client_id)
  values (v_uid, p_kind, p_visibility, v_body, p_client_id)
  returning id into v_id;
  return v_id;
end;
$$;

comment on function public.create_post(uuid, text, text, text) is
  'The caller posts (F1: kind text only) with visibility all | friends and a body of 1–2000 characters (trimmed). '
  'Idempotent on p_client_id (a retry returns the first post). At most 20 per 24 h. Returns the post id. Raises '
  'feed_not_allowed, feed_author_hidden, feed_client_id_missing, feed_kind_invalid, feed_visibility_invalid, '
  'feed_body_empty, feed_body_too_long, feed_rate_limited, not_signed_in.';

revoke all on function public.create_post(uuid, text, text, text) from public, anon;
grant execute on function public.create_post(uuid, text, text, text) to authenticated;

-- Her words, any time; a changed text carries „bearbeitet“ (edited_at). The same text again changes nothing.
-- Returns edited_at (null when nothing changed). Not a post the Orga hid.
create or replace function public.edit_post(p_id uuid, p_body text)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_row public.feed_posts;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.feed_posts p where p.id = p_id and p.author_id = v_uid for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is not null then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;
  if v_body is null then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;
  if v_body = v_row.body then
    return null;
  end if;
  update public.feed_posts set body = v_body where id = p_id returning edited_at into v_row.edited_at;
  return v_row.edited_at;
end;
$$;

comment on function public.edit_post(uuid, text) is
  'The author changes her post''s text (1–2000, trimmed); edited_at is set when it changed. Only her own, not one '
  'the Orga hid. Returns edited_at, or null when the text is the same. Raises feed_post_unavailable, '
  'feed_post_hidden, feed_body_empty, feed_body_too_long, not_signed_in.';

revoke all on function public.edit_post(uuid, text) from public, anon;
grant execute on function public.edit_post(uuid, text) to authenticated;

-- Her own post, hidden by the Orga or not. Reactions go with it.
create or replace function public.delete_post(p_id uuid)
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
  delete from public.feed_posts where id = p_id and author_id = v_uid;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
end;
$$;

comment on function public.delete_post(uuid) is
  'The author deletes her post for good (its reactions with it). Raises feed_post_unavailable (not hers), not_signed_in.';

revoke all on function public.delete_post(uuid) from public, anon;
grant execute on function public.delete_post(uuid) to authenticated;

-- ------------------------------------------------------------- the Orga's

alter table public.admin_log drop constraint admin_log_action_known;
alter table public.admin_log add constraint admin_log_action_known check (action in (
  'weekend_created', 'weekend_updated', 'weekend_retired', 'weekend_restored', 'weekend_deleted',
  'invite_created', 'invite_revoked',
  'member_banned', 'member_unbanned',
  'report_resolved',
  'profile_hidden', 'profile_shown',
  'member_weekend_added', 'member_weekend_removed',
  'option_added', 'option_renamed', 'options_reordered', 'option_retired', 'option_restored',
  'post_pinned', 'post_unpinned', 'post_hidden', 'post_unhidden', 'post_deleted'));

-- What the log keeps of a post: whose it is and its first words, so the line still reads once the post is gone.
create or replace function public.feed_log_detail(p_post public.feed_posts, p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object('post_id', p_post.id, 'author_id', p_post.author_id,
                            'excerpt', left(coalesce(p_post.body, ''), 80)) || coalesce(p_extra, '{}'::jsonb);
$$;

revoke all on function public.feed_log_detail(public.feed_posts, jsonb) from public, anon, authenticated;

-- One pinned post at a time: pinning replaces the one before. Only „Alle“ posts the Orga has not hidden.
create or replace function public.pin_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_row public.feed_posts;
begin
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.visibility <> 'all' or v_row.hidden_at is not null then
    raise exception 'feed_pin_needs_all' using errcode = 'check_violation';
  end if;
  if v_row.pinned_at is not null then
    return;
  end if;
  update public.feed_posts set pinned_at = null, pinned_by = null where pinned_at is not null;
  update public.feed_posts set pinned_at = now(), pinned_by = v_uid where id = p_id;
  perform public.admin_log_write('post_pinned', p_id, public.account_label(v_row.author_id), public.feed_log_detail(v_row));
end;
$$;

comment on function public.pin_post(uuid) is
  'The Orga pins a post (replacing the one pinned before). Only visibility all and not hidden. Logged. Raises '
  'admin_only, feed_post_unavailable, feed_pin_needs_all.';

revoke all on function public.pin_post(uuid) from public, anon;
grant execute on function public.pin_post(uuid) to authenticated;

create or replace function public.unpin_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.feed_posts;
begin
  perform public.require_admin();
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.pinned_at is null then
    return;
  end if;
  update public.feed_posts set pinned_at = null, pinned_by = null where id = p_id;
  perform public.admin_log_write('post_unpinned', p_id, public.account_label(v_row.author_id), public.feed_log_detail(v_row));
end;
$$;

comment on function public.unpin_post(uuid) is 'The Orga unpins a post. Logged. Raises admin_only, feed_post_unavailable.';

revoke all on function public.unpin_post(uuid) from public, anon;
grant execute on function public.unpin_post(uuid) to authenticated;

-- Hidden: only the author still reads it (with the note), nobody else; a pinned post loses its pin.
create or replace function public.admin_hide_post(p_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\n\r'), '');
  v_row public.feed_posts;
begin
  if char_length(v_reason) > 500 then
    raise exception 'feed_reason_too_long' using errcode = 'check_violation';
  end if;
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is not null then
    return;
  end if;
  update public.feed_posts
     set hidden_at = now(), hidden_by = v_uid, hidden_reason = v_reason, pinned_at = null, pinned_by = null
   where id = p_id;
  perform public.admin_log_write('post_hidden', p_id, public.account_label(v_row.author_id),
    public.feed_log_detail(v_row, jsonb_build_object('reason', v_reason)));
end;
$$;

comment on function public.admin_hide_post(uuid, text) is
  'The Orga hides a post (only its author still reads it); a pinned one is unpinned. Idempotent. Logged. Raises '
  'admin_only, feed_post_unavailable, feed_reason_too_long.';

revoke all on function public.admin_hide_post(uuid, text) from public, anon;
grant execute on function public.admin_hide_post(uuid, text) to authenticated;

create or replace function public.admin_unhide_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.feed_posts;
begin
  perform public.require_admin();
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is null then
    return;
  end if;
  update public.feed_posts set hidden_at = null, hidden_by = null, hidden_reason = null where id = p_id;
  perform public.admin_log_write('post_unhidden', p_id, public.account_label(v_row.author_id), public.feed_log_detail(v_row));
end;
$$;

comment on function public.admin_unhide_post(uuid) is
  'The Orga shows a hidden post again. Idempotent. Logged. Raises admin_only, feed_post_unavailable.';

revoke all on function public.admin_unhide_post(uuid) from public, anon;
grant execute on function public.admin_unhide_post(uuid) to authenticated;

create or replace function public.admin_delete_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.feed_posts;
begin
  perform public.require_admin();
  select * into v_row from public.feed_posts p where p.id = p_id for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  delete from public.feed_posts where id = p_id;
  perform public.admin_log_write('post_deleted', p_id, public.account_label(v_row.author_id), public.feed_log_detail(v_row));
end;
$$;

comment on function public.admin_delete_post(uuid) is
  'The Orga deletes any post for good (reactions with it); a report keeps the excerpt. Logged with the author''s '
  'name and the first words. Raises admin_only, feed_post_unavailable.';

revoke all on function public.admin_delete_post(uuid) from public, anon;
grant execute on function public.admin_delete_post(uuid) to authenticated;

-- ------------------------------------------------------------------ reports

alter table public.reports
  add column post_id uuid references public.feed_posts on delete set null,
  add column excerpt text;

alter table public.reports
  add constraint reports_one_target check (conversation_id is null or post_id is null),
  add constraint reports_excerpt_len check (excerpt is null or char_length(excerpt) between 1 and 2000);

comment on column public.reports.post_id is 'The Feed post reported (null once it is deleted; the excerpt stays).';
comment on column public.reports.excerpt is
  'The reported text at report time (≤ 2000), so the Orga can still judge after the author edited or deleted it.';

-- As report_member, about a post she may read: the reported member is its author. Same reasons, the same 5 per 24 h.
create or replace function public.report_feed_item(p_post uuid, p_reason text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  v_post public.feed_posts;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null
     or p_reason not in ('belaestigung', 'spam', 'unangemessen', 'fake', 'sonstiges') then
    raise exception 'report_reason_invalid' using errcode = 'check_violation';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'report_note_too_long' using errcode = 'check_violation';
  end if;
  select * into v_post from public.feed_posts p where p.id = p_post and public.feed_post_visible(p.id);
  if not found then
    raise exception 'report_post_unavailable' using errcode = 'check_violation';
  end if;
  if v_post.author_id = v_uid then
    raise exception 'report_self' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.reports (reporter_id, reported_id, reason, note, post_id, excerpt)
  values (v_uid, v_post.author_id, p_reason, v_note, v_post.id, left(v_post.body, 2000));
end;
$$;

comment on function public.report_feed_item(uuid, text, text) is
  'The caller reports post p_post she may read: the reported member is its author, the text goes along as the '
  'excerpt. Same reasons and limit (5 per 24 h) as report_member; she cannot read it back. Raises '
  'report_post_unavailable, report_self, report_reason_invalid, report_note_too_long, report_rate_limited, '
  'not_signed_in.';

revoke all on function public.report_feed_item(uuid, text, text) from public, anon;
grant execute on function public.report_feed_item(uuid, text, text) to authenticated;

-- The queue says which reports are about a post (from_post).
drop function public.admin_reports(boolean);
create function public.admin_reports(p_include_resolved boolean default false)
returns table (
  id                   uuid,
  reason               text,
  note                 text,
  created_at           timestamptz,
  resolved_at          timestamptz,
  conversation_id      uuid,
  reporter_id          uuid,
  reporter_name        text,
  reported_id          uuid,
  reported_name        text,
  from_chat            boolean,
  resolved_by          uuid,
  resolved_by_name     text,
  reporter_avatar_path text,
  reporter_updated_at  timestamptz,
  reported_avatar_path text,
  reported_updated_at  timestamptz,
  reported_banned      boolean,
  from_post            boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return query
    select r.id, r.reason, r.note, r.created_at, r.resolved_at, r.conversation_id,
           r.reporter_id, rp.name, r.reported_id, dp.name,
           r.conversation_id is not null, r.resolved_by, public.account_label(r.resolved_by),
           rp.avatar_path, rp.updated_at, dp.avatar_path, dp.updated_at, public.is_banned(r.reported_id),
           r.post_id is not null or r.excerpt is not null
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      join public.profiles dp on dp.id = r.reported_id
     where p_include_resolved or r.resolved_at is null
     order by r.created_at desc, r.id;
end;
$$;

comment on function public.admin_reports(boolean) is
  'The organizer''s report queue: open reports newest first (resolved ones too with p_include_resolved), '
  'with both members'' names and photos, from_chat, from_post (a Feed post), who resolved it, whether the '
  'reported member is banned. reporter_* are null once the reporter has deleted her account. Never a message. '
  'Raises admin_only.';

revoke all on function public.admin_reports(boolean) from public, anon;
grant execute on function public.admin_reports(boolean) to authenticated;

-- One report, with the post it is about (its text now, and as it was when she reported it).
create or replace function public.admin_report(p_id uuid)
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
           'id', r.id, 'reason', r.reason, 'note', r.note, 'created_at', r.created_at,
           -- Whether it came from a chat: never the chat. Admins cannot read it.
           'from_chat', r.conversation_id is not null,
           'from_post', r.post_id is not null or r.excerpt is not null,
           'post', case when r.post_id is not null or r.excerpt is not null
                        then jsonb_build_object(
                               'id', r.post_id,
                               'excerpt', r.excerpt,
                               'body', fp.body,
                               'visibility', fp.visibility,
                               'created_at', fp.created_at,
                               'edited_at', fp.edited_at,
                               'hidden', fp.hidden_at is not null,
                               'pinned', fp.pinned_at is not null,
                               'deleted', r.post_id is null)
                   end,
           'resolved_at', r.resolved_at, 'resolved_by', r.resolved_by,
           'resolved_by_name', public.account_label(r.resolved_by),
           'reporter', case when rp.id is null then null
                            else jsonb_build_object('id', rp.id, 'name', rp.name, 'avatar_path', rp.avatar_path,
                                                    'updated_at', rp.updated_at) end,
           'reported', jsonb_build_object('id', dp.id, 'name', dp.name, 'avatar_path', dp.avatar_path,
                                          'updated_at', dp.updated_at, 'banned', public.is_banned(dp.id),
                                          'reports', (select count(*)::int from public.reports x
                                                       where x.reported_id = dp.id)))
    into v_result
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
    join public.profiles dp on dp.id = r.reported_id
    left join public.feed_posts fp on fp.id = r.post_id
   where r.id = p_id;

  if v_result is null then
    raise exception 'admin_report_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_report(uuid) is
  'One report: reason, note, created_at, from_chat (never the chat itself), from_post and post {id, excerpt (the '
  'text when she reported it), body (now; null once deleted), visibility, created_at, edited_at, hidden, pinned, '
  'deleted} (a report about a friends-only post reaches the Orga only like this), resolved_at, resolved_by (+ name), '
  'reporter {id, name, avatar_path, updated_at} or null (she deleted her account), reported {id, name, '
  'avatar_path, updated_at, banned, reports}. Raises admin_report_unavailable, admin_only.';

revoke all on function public.admin_report(uuid) from public, anon;
grant execute on function public.admin_report(uuid) to authenticated;

-- --------------------------------------------------------------------- live

-- feed.new {post_id, author_id, visibility} to the private channel of each member who may read the new post: not the
-- author, nobody across a block, nobody banned or incomplete (visible_between), and for friends only her friends.
-- The app shows a pill; it never inserts under her thumb.
create or replace function public.feed_posts_broadcast()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_member uuid;
  v_payload jsonb := jsonb_build_object('post_id', new.id, 'author_id', new.author_id, 'visibility', new.visibility);
begin
  if public.profile_hidden(new.author_id) then
    return null;
  end if;
  for v_member in
    select pr.id
      from public.profiles pr
     where pr.id <> new.author_id
       and public.visible_between(pr.id, new.author_id)
       and (new.visibility = 'all'
            or exists (select 1 from public.connections c
                        where c.status = 'accepted'
                          and ((c.requester_id = pr.id and c.addressee_id = new.author_id)
                            or (c.requester_id = new.author_id and c.addressee_id = pr.id))))
  loop
    perform realtime.send(v_payload, 'feed.new', public.member_topic(v_member), true);
  end loop;
  return null;
end;
$$;

revoke all on function public.feed_posts_broadcast() from public, anon, authenticated;

create trigger feed_posts_broadcast
  after insert on public.feed_posts
  for each row execute function public.feed_posts_broadcast();

-- ------------------------------------------------------------------ the export

-- As in 20270324120000_book_isbn_blurb.sql (books with isbn and blurb), plus her Feed posts (text, visibility, when) and her
-- reactions on posts (each with the post's time and its author's name, so she can find it).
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
               'in_suggestions', a.in_suggestions,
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
               'name', p.name, 'job', p.job, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce((select to_jsonb(array_agg(s.poster order by s.position))
                                               from public.screens s where s.profile_id = v_uid), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
               'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
               'sub_range', p.sub_range, 'sub_count', p.sub_count,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'screens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', s.position, 'title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id, 'year', s.year,
               'poster', s.poster, 'created_at', s.created_at, 'updated_at', s.updated_at)
             order by s.position)
        from public.screens s
       where s.profile_id = v_uid), '[]'::jsonb),

    'autobuy_authors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', x.position, 'name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work,
               'created_at', x.created_at, 'updated_at', x.updated_at)
             order by x.position)
        from public.autobuy_authors x
       where x.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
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
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height,
                                     'duration_ms', m.media_duration_ms, 'peaks', m.media_peaks) end,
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

    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', m.conversation_id,
               'message_created_at', m.created_at,
               'message_from_me', m.sender_id is not distinct from v_uid,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.message_id)
        from public.message_reactions r
        join public.messages m on m.id = r.message_id
       where r.account_id = v_uid), '[]'::jsonb),

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
                                          'reado', h.reado, 'tiktok', h.tiktok, 'fable', h.fable, 'bookie', h.bookie,
                                          'updated_at', h.updated_at)
                  from public.profile_handles h where h.profile_id = v_uid),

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
       where s.profile_id = v_uid), '[]'::jsonb),

    'feed_posts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'kind', p.kind,
               'visibility', p.visibility,
               'body', p.body,
               'created_at', p.created_at,
               'edited_at', p.edited_at,
               'pinned', p.pinned_at is not null,
               'hidden_by_orga', p.hidden_at is not null)
             order by p.created_at, p.id)
        from public.feed_posts p
       where p.author_id = v_uid), '[]'::jsonb),

    'feed_reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.post_id)
        from public.feed_reactions r
        join public.feed_posts p on p.id = r.post_id
        left join public.profiles pa on pa.id = p.author_id
       where r.account_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited) and her reactions on posts (the emoji, the post''s time and author), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
