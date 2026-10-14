-- The Feed, wave F2 (docs/plans/feed.md; owner's decisions of 2026-10-13): comments, push, settings.
--
--   feed_comments         a comment on any post (a poll too), one reply level, a tombstone when it has replies
--   feed_comments_readable(post)   the one rule for who reads which comment (internal)
--   feed_comments(post) / feed_comment_count(post)     the reads
--   add_comment / edit_comment / delete_comment         her own writes (the post's author deletes any under hers)
--   admin_hide_comment / admin_unhide_comment / admin_delete_comment     the Orga's, logged
--   report_feed_item(post, comment, …)   a comment reported like a post (the excerpt stays)
--   feed.comment          live to the post's author and the members who commented (an open page reads again)
--   push                  six new kinds (comment, reply, reaction, poll ended, pinned, friend's post), switches
--                         in notification_prefs (defaults: on for what is about her, off for the noisy ones)
--
-- Who sees what is the post's rule (feed_post_visible) plus the author's: a comment of somebody across a block,
-- a banned member or a hidden admin is not there for her, and neither is a reply under such a comment. Comments are
-- written and read only through the functions below; the table has no grant at all.
--
-- Rebuilt here from their latest definitions (grep'd across all migrations): feed_post (20270325120000_feed.sql, plus
-- comment_count), pin_post (same, plus the push), report_feed_item / admin_reports / admin_report (same, plus
-- comments), export_my_data (same, plus her comments and the new switches), profiles_before_delete
-- (20270112120000_chat_media.sql, plus her comments), push_enqueue / push_delivery
-- (20270112120000_chat_media.sql), push_wanted (20261220120000_web_push.sql), get_/set_notification_prefs
-- (20261201150000_notification_prefs.sql).

-- ------------------------------------------------------------ the comments

create table public.feed_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.feed_posts on delete cascade,
  -- Null once her account is gone (the comment is then a tombstone or deleted).
  author_id   uuid references public.profiles on delete set null,
  -- Null = top level; else a top-level comment of the same post (feed_comments_one_level).
  parent_id   uuid references public.feed_comments on delete cascade,
  -- The reply this one answers (a reply to a reply, shown as „@Name“), to tell her; same thread.
  reply_to_id uuid references public.feed_comments on delete set null,
  body        text,
  client_id   uuid not null,
  created_at  timestamptz not null default now(),
  edited_at   timestamptz,
  deleted_at  timestamptz,
  hidden_at   timestamptz,
  hidden_by   uuid references auth.users on delete set null,
  constraint feed_comments_body_shape check (
    (deleted_at is null and coalesce(char_length(body), 0) between 1 and 1000)
    or (deleted_at is not null and body is null)),
  constraint feed_comments_client_unique unique (author_id, client_id)
);

comment on table public.feed_comments is
  'A comment on a Feed post of any kind. parent_id = one reply level (a reply to a reply takes the same parent and '
  'starts with „@Name“ in its text; reply_to_id names the reply it answers). A comment with replies is not deleted '
  'but becomes a tombstone (deleted_at, body null: „Kommentar gelöscht“); edited_at → „bearbeitet“; hidden_at = '
  'hidden by the Orga (only its author still reads it). No grant: written and read only by the functions.';

create index feed_comments_post_idx on public.feed_comments (post_id, created_at);
create index feed_comments_parent_idx on public.feed_comments (parent_id) where parent_id is not null;
create index feed_comments_author_idx on public.feed_comments (author_id);

alter table public.feed_comments enable row level security;
revoke all on public.feed_comments from anon, authenticated;

-- One reply level: a parent is a top-level comment of the same post; the reply it answers is in the same thread.
create or replace function public.feed_comments_one_level()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_parent public.feed_comments;
  v_to public.feed_comments;
begin
  if new.parent_id is null then
    if new.reply_to_id is not null then
      raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  select * into v_parent from public.feed_comments where id = new.parent_id;
  if not found or v_parent.parent_id is not null or v_parent.post_id <> new.post_id then
    raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
  end if;
  if new.reply_to_id is not null then
    select * into v_to from public.feed_comments where id = new.reply_to_id;
    if not found or (v_to.id <> new.parent_id and v_to.parent_id is distinct from new.parent_id) then
      raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.feed_comments_one_level() from public, anon, authenticated;

create trigger feed_comments_one_level
  before insert or update of parent_id, post_id, reply_to_id on public.feed_comments
  for each row execute function public.feed_comments_one_level();

-- A changed text carries „bearbeitet“ (a tombstone's empty body is no edit).
create or replace function public.feed_comments_edited()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.edited_at := now();
  return new;
end;
$$;

revoke all on function public.feed_comments_edited() from public, anon, authenticated;

create trigger feed_comments_edited
  before update of body on public.feed_comments
  for each row when (old.body is distinct from new.body and new.body is not null)
  execute function public.feed_comments_edited();

-- ------------------------------------------------------------ who sees what

-- Whether p_viewer may read post p_post: feed_post_visible for a member who is not the caller (push asks it for the
-- recipient). Internal: no grant.
create or replace function public.feed_visible_to(p_post uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p_viewer is not null and exists (
    select 1 from public.feed_posts p
     where p.id = p_post
       and (p.author_id = p_viewer
            or (p.hidden_at is null
                and public.visible_between(p_viewer, p.author_id)
                and not public.profile_hidden(p.author_id)
                and (p.visibility = 'all'
                     or exists (select 1 from public.connections c
                                 where c.status = 'accepted'
                                   and ((c.requester_id = p_viewer and c.addressee_id = p.author_id)
                                     or (c.requester_id = p.author_id and c.addressee_id = p_viewer)))))));
$$;

revoke all on function public.feed_visible_to(uuid, uuid) from public, anon, authenticated;

-- The comments of a post as the caller may read them: the post visible to her; a tombstone always; a comment of
-- hers, or of a member she may see; and a reply only under a parent she reads. Internal: it carries the hidden
-- ones' text, so there is no grant (the functions below shape what leaves).
create or replace function public.feed_comments_readable(p_post uuid)
returns setof public.feed_comments
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select c.*
    from public.feed_comments c
   where c.post_id = p_post
     and public.feed_post_visible(p_post)
     and (c.deleted_at is not null
          or c.author_id = auth.uid()
          or (c.author_id is not null and public.member_visible(c.author_id)))
     and (c.parent_id is null
          or exists (select 1 from public.feed_comments pc
                      where pc.id = c.parent_id
                        and (pc.deleted_at is not null
                             or pc.author_id = auth.uid()
                             or (pc.author_id is not null and public.member_visible(pc.author_id)))));
$$;

revoke all on function public.feed_comments_readable(uuid) from public, anon, authenticated;

-- One comment as the app draws it. A tombstone has no author, no text; a comment the Orga hid keeps its text only
-- for its author. Internal.
create or replace function public.feed_comment_json(c public.feed_comments, p_post_author uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
           'id', c.id,
           'parent_id', c.parent_id,
           'author_id', case when c.deleted_at is null then c.author_id end,
           'author_name', case when c.deleted_at is null then a.name end,
           'author_avatar_path', case when c.deleted_at is null then a.avatar_path end,
           'author_updated_at', case when c.deleted_at is null then a.updated_at end,
           'body', case when c.deleted_at is not null then null
                        when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                        else c.body end,
           'created_at', c.created_at,
           'edited_at', c.edited_at,
           'deleted', c.deleted_at is not null,
           'hidden', c.deleted_at is null and c.hidden_at is not null,
           'mine', c.deleted_at is null and c.author_id = auth.uid(),
           'can_edit', c.deleted_at is null and c.hidden_at is null and c.author_id = auth.uid(),
           'can_delete', c.deleted_at is null and (c.author_id = auth.uid() or p_post_author = auth.uid()))
    from (select 1) one
    left join public.profiles a on a.id = c.author_id;
$$;

revoke all on function public.feed_comment_json(public.feed_comments, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- the reads

-- How many comments she sees under a post (tombstones, others' hidden ones and what is not there for her not
-- counted; replies are).
create or replace function public.feed_comment_count(p_post uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select count(*)::int
    from public.feed_comments_readable(p_post) c
   where c.deleted_at is null
     and (c.hidden_at is null or c.author_id = auth.uid());
$$;

comment on function public.feed_comment_count(uuid) is
  'How many comments the caller sees under post p_post (0 when she may not read it).';

revoke all on function public.feed_comment_count(uuid) from public, anon;
grant execute on function public.feed_comment_count(uuid) to authenticated;

-- The thread: top-level comments oldest first (at most 500), each with its replies oldest first.
create or replace function public.feed_comments(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_author uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;

  return coalesce((
    with c as (select * from public.feed_comments_readable(p_post))
    select jsonb_agg(
             public.feed_comment_json(t, v_author)
             || jsonb_build_object('replies', coalesce((
                  select jsonb_agg(public.feed_comment_json(r, v_author) order by r.created_at, r.id)
                    from c r where r.parent_id = t.id), '[]'::jsonb))
             order by t.created_at, t.id)
      from (select * from c where c.parent_id is null order by c.created_at, c.id limit 500) t), '[]'::jsonb);
end;
$$;

comment on function public.feed_comments(uuid) is
  'The comments of post p_post she may read: a jsonb array of top-level comments, oldest first (at most 500), each '
  '{id, parent_id, author_id, author_name, author_avatar_path, author_updated_at, body, created_at, edited_at, '
  'deleted (a tombstone: no author, no body), hidden (by the Orga; the body only for its author), mine, can_edit, '
  'can_delete, replies: [the same, oldest first]}. Raises feed_post_unavailable, not_signed_in.';

revoke all on function public.feed_comments(uuid) from public, anon;
grant execute on function public.feed_comments(uuid) to authenticated;

-- One post as the app draws it, as in 20270325120000_feed.sql plus comment_count.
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
                                           where r.post_id = p.id group by r.emoji) x), '{}'::jsonb),
           'comment_count', public.feed_comment_count(p.id))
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
  'body, created_at, edited_at, pinned, hidden, mine, can_edit, my_reaction, reactions {emoji: count}, '
  'comment_count}. Raises feed_post_unavailable (missing and not visible read the same).';

-- ---------------------------------------------------------------- her writes

-- She comments on a post she reads (any kind), or replies to a top-level comment of it. A reply to a reply passes the
-- top-level comment as p_parent and the reply as p_reply_to (to tell its author). Idempotent on p_client_id.
create or replace function public.add_comment(
  p_post uuid,
  p_parent uuid,
  p_body text,
  p_client_id uuid,
  p_reply_to uuid default null)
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
  if v_body is null then
    raise exception 'feed_comment_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'feed_comment_too_long' using errcode = 'check_violation';
  end if;
  if not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.feed_posts p where p.id = p_post and p.hidden_at is not null) then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('feed_comment:' || v_uid::text, 0));
  select c.id into v_id from public.feed_comments c where c.author_id = v_uid and c.client_id = p_client_id;
  if v_id is not null then
    return v_id;
  end if;
  if (select count(*) from public.feed_comments c
       where c.author_id = v_uid and c.created_at > now() - interval '24 hours') >= 100 then
    raise exception 'feed_comment_rate_limited' using errcode = 'check_violation';
  end if;

  -- The comment she answers must be there for her, not deleted or hidden, and (the trigger checks) top level.
  if p_parent is not null
     and not exists (select 1 from public.feed_comments_readable(p_post) c
                      where c.id = p_parent and c.deleted_at is null and c.hidden_at is null) then
    raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
  end if;
  if p_reply_to is not null
     and (p_parent is null
          or not exists (select 1 from public.feed_comments_readable(p_post) c
                          where c.id = p_reply_to and c.deleted_at is null and c.hidden_at is null)) then
    raise exception 'feed_comment_parent_invalid' using errcode = 'check_violation';
  end if;

  insert into public.feed_comments (post_id, author_id, parent_id, reply_to_id, body, client_id)
  values (p_post, v_uid, p_parent, p_reply_to, v_body, p_client_id)
  returning id into v_id;
  return v_id;
end;
$$;

comment on function public.add_comment(uuid, uuid, text, uuid, uuid) is
  'The caller comments on post p_post (any kind) she may read, 1–1000 characters (trimmed); p_parent = a top-level '
  'comment of that post to reply to (one level; a reply to a reply passes the top-level comment as p_parent and the '
  'reply as p_reply_to). Idempotent on p_client_id; at most 100 per 24 h. Returns the comment id. Raises '
  'feed_not_allowed, feed_author_hidden, feed_client_id_missing, feed_comment_empty, feed_comment_too_long, '
  'feed_post_unavailable, feed_post_hidden, feed_comment_rate_limited, feed_comment_parent_invalid, not_signed_in.';

revoke all on function public.add_comment(uuid, uuid, text, uuid, uuid) from public, anon;
grant execute on function public.add_comment(uuid, uuid, text, uuid, uuid) to authenticated;

-- Her words, any time; a changed text carries „bearbeitet“. Returns edited_at (null when nothing changed).
create or replace function public.edit_comment(p_id uuid, p_body text)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_row public.feed_comments;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.feed_comments c
   where c.id = p_id and c.author_id = v_uid and c.deleted_at is null for update;
  if not found or not public.feed_post_visible(v_row.post_id) then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  if not public.member_visible(v_uid) or public.profile_hidden(v_uid) then
    raise exception 'feed_not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if v_row.hidden_at is not null then
    raise exception 'feed_comment_hidden' using errcode = 'check_violation';
  end if;
  if v_body is null then
    raise exception 'feed_comment_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'feed_comment_too_long' using errcode = 'check_violation';
  end if;
  if v_body = v_row.body then
    return null;
  end if;
  update public.feed_comments set body = v_body where id = p_id returning edited_at into v_row.edited_at;
  return v_row.edited_at;
end;
$$;

comment on function public.edit_comment(uuid, text) is
  'The author changes her comment''s text (1–1000, trimmed); edited_at is set when it changed. Returns edited_at, or '
  'null when the text is the same. Raises feed_comment_unavailable, feed_not_allowed, feed_comment_hidden, '
  'feed_comment_empty, feed_comment_too_long, not_signed_in.';

revoke all on function public.edit_comment(uuid, text) from public, anon;
grant execute on function public.edit_comment(uuid, text) to authenticated;

-- A comment without replies is deleted; with replies it becomes a tombstone („Kommentar gelöscht“: no text, the
-- replies keep their place). A tombstone whose last reply goes goes with it. p_forget: her account is gone, the
-- tombstone keeps no author. Internal.
create or replace function public.feed_comment_remove(p_id uuid, p_forget boolean default false)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.feed_comments;
begin
  select * into v_row from public.feed_comments where id = p_id for update;
  if not found then
    return;
  end if;
  if exists (select 1 from public.feed_comments x where x.parent_id = p_id) then
    update public.feed_comments
       set deleted_at = coalesce(deleted_at, now()),
           body = null,
           author_id = case when p_forget then null else author_id end
     where id = p_id;
  else
    delete from public.feed_comments where id = p_id;
    if v_row.parent_id is not null then
      delete from public.feed_comments pc
       where pc.id = v_row.parent_id and pc.deleted_at is not null
         and not exists (select 1 from public.feed_comments x where x.parent_id = pc.id);
    end if;
  end if;
end;
$$;

revoke all on function public.feed_comment_remove(uuid, boolean) from public, anon, authenticated;

-- Hers, or any under her own post.
create or replace function public.delete_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.feed_comments;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select c.* into v_row
    from public.feed_comments c
    join public.feed_posts p on p.id = c.post_id
   where c.id = p_id and c.deleted_at is null and (c.author_id = v_uid or p.author_id = v_uid)
     for update of c;
  if not found then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  perform public.feed_comment_remove(p_id);
end;
$$;

comment on function public.delete_comment(uuid) is
  'The author deletes her comment, or the author of the post deletes any comment under it: without replies it goes, '
  'with replies it reads „Kommentar gelöscht“. Raises feed_comment_unavailable, not_signed_in.';

revoke all on function public.delete_comment(uuid) from public, anon;
grant execute on function public.delete_comment(uuid) to authenticated;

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
  'post_pinned', 'post_unpinned', 'post_hidden', 'post_unhidden', 'post_deleted',
  'comment_hidden', 'comment_unhidden', 'comment_deleted'));

create or replace function public.feed_comment_log_detail(p_comment public.feed_comments, p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object('comment_id', p_comment.id, 'post_id', p_comment.post_id,
                            'author_id', p_comment.author_id,
                            'excerpt', left(coalesce(p_comment.body, ''), 80)) || coalesce(p_extra, '{}'::jsonb);
$$;

revoke all on function public.feed_comment_log_detail(public.feed_comments, jsonb) from public, anon, authenticated;

-- Hidden: only its author still reads it (with the note); to the others it is a line „ausgeblendet“.
create or replace function public.admin_hide_comment(p_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\n\r'), '');
  v_row public.feed_comments;
begin
  if char_length(v_reason) > 500 then
    raise exception 'feed_reason_too_long' using errcode = 'check_violation';
  end if;
  select * into v_row from public.feed_comments c where c.id = p_id and c.deleted_at is null for update;
  if not found then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is not null then
    return;
  end if;
  update public.feed_comments set hidden_at = now(), hidden_by = v_uid where id = p_id;
  perform public.admin_log_write('comment_hidden', p_id, public.account_label(v_row.author_id),
    public.feed_comment_log_detail(v_row, jsonb_build_object('reason', v_reason)));
end;
$$;

comment on function public.admin_hide_comment(uuid, text) is
  'The Orga hides a comment (only its author still reads it). Idempotent. Logged. Raises admin_only, '
  'feed_comment_unavailable, feed_reason_too_long.';

revoke all on function public.admin_hide_comment(uuid, text) from public, anon;
grant execute on function public.admin_hide_comment(uuid, text) to authenticated;

create or replace function public.admin_unhide_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.feed_comments;
begin
  perform public.require_admin();
  select * into v_row from public.feed_comments c where c.id = p_id and c.deleted_at is null for update;
  if not found then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is null then
    return;
  end if;
  update public.feed_comments set hidden_at = null, hidden_by = null where id = p_id;
  perform public.admin_log_write('comment_unhidden', p_id, public.account_label(v_row.author_id),
    public.feed_comment_log_detail(v_row));
end;
$$;

comment on function public.admin_unhide_comment(uuid) is
  'The Orga shows a hidden comment again. Idempotent. Logged. Raises admin_only, feed_comment_unavailable.';

revoke all on function public.admin_unhide_comment(uuid) from public, anon;
grant execute on function public.admin_unhide_comment(uuid) to authenticated;

create or replace function public.admin_delete_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.feed_comments;
begin
  perform public.require_admin();
  select * into v_row from public.feed_comments c where c.id = p_id and c.deleted_at is null for update;
  if not found then
    raise exception 'feed_comment_unavailable' using errcode = 'no_data_found';
  end if;
  perform public.feed_comment_remove(p_id);
  perform public.admin_log_write('comment_deleted', p_id, public.account_label(v_row.author_id),
    public.feed_comment_log_detail(v_row));
end;
$$;

comment on function public.admin_delete_comment(uuid) is
  'The Orga deletes any comment: without replies it goes, with replies it reads „Kommentar gelöscht“; a report keeps '
  'the excerpt. Logged with the author''s name and the first words. Raises admin_only, feed_comment_unavailable.';

revoke all on function public.admin_delete_comment(uuid) from public, anon;
grant execute on function public.admin_delete_comment(uuid) to authenticated;

-- ------------------------------------------------------------------ reports

-- The kind of what was reported (post | comment) stays when the item is deleted and only the excerpt is left.
alter table public.reports
  add column comment_id uuid references public.feed_comments on delete set null,
  add column item_kind text;

alter table public.reports
  add constraint reports_item_kind_known check (item_kind is null or item_kind in ('post', 'comment'));

update public.reports set item_kind = 'post' where post_id is not null or excerpt is not null;

alter table public.reports drop constraint reports_one_target;
alter table public.reports
  add constraint reports_one_target check (num_nonnulls(conversation_id, post_id, comment_id) <= 1);

comment on column public.reports.comment_id is 'The Feed comment reported (null once it is deleted; the excerpt stays).';
comment on column public.reports.item_kind is 'post | comment: what a Feed report was about, also once it is deleted.';

-- A post or a comment she may read: the reported member is its author, the text goes along as the excerpt. Same
-- reasons, the same 5 per 24 h as report_member.
drop function public.report_feed_item(uuid, text, text);

create function public.report_feed_item(p_post uuid, p_comment uuid, p_reason text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  v_post public.feed_posts;
  v_comment public.feed_comments;
  v_post_id uuid;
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
  if (p_post is null) = (p_comment is null) then
    raise exception 'report_target_invalid' using errcode = 'check_violation';
  end if;

  if p_post is not null then
    select * into v_post from public.feed_posts p where p.id = p_post and public.feed_post_visible(p.id);
    if not found then
      raise exception 'report_post_unavailable' using errcode = 'check_violation';
    end if;
    if v_post.author_id = v_uid then
      raise exception 'report_self' using errcode = 'check_violation';
    end if;
  else
    select c.post_id into v_post_id from public.feed_comments c where c.id = p_comment;
    select c.* into v_comment from public.feed_comments_readable(v_post_id) c
     where c.id = p_comment and c.deleted_at is null and c.hidden_at is null and c.author_id is not null;
    if not found then
      raise exception 'report_comment_unavailable' using errcode = 'check_violation';
    end if;
    if v_comment.author_id = v_uid then
      raise exception 'report_self' using errcode = 'check_violation';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  if p_post is not null then
    insert into public.reports (reporter_id, reported_id, reason, note, post_id, excerpt, item_kind)
    values (v_uid, v_post.author_id, p_reason, v_note, v_post.id, left(v_post.body, 2000), 'post');
  else
    insert into public.reports (reporter_id, reported_id, reason, note, comment_id, excerpt, item_kind)
    values (v_uid, v_comment.author_id, p_reason, v_note, v_comment.id, left(v_comment.body, 2000), 'comment');
  end if;
end;
$$;

comment on function public.report_feed_item(uuid, uuid, text, text) is
  'The caller reports post p_post or comment p_comment (exactly one) she may read: the reported member is its '
  'author, the text goes along as the excerpt. Same reasons and limit (5 per 24 h) as report_member; she cannot '
  'read it back. Raises report_target_invalid, report_post_unavailable, report_comment_unavailable, report_self, '
  'report_reason_invalid, report_note_too_long, report_rate_limited, not_signed_in.';

revoke all on function public.report_feed_item(uuid, uuid, text, text) from public, anon;
grant execute on function public.report_feed_item(uuid, uuid, text, text) to authenticated;

-- The queue says which reports are about a post and which about a comment.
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
  from_post            boolean,
  from_comment         boolean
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
           coalesce(r.item_kind = 'post', false),
           coalesce(r.item_kind = 'comment', false)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      join public.profiles dp on dp.id = r.reported_id
     where p_include_resolved or r.resolved_at is null
     order by r.created_at desc, r.id;
end;
$$;

comment on function public.admin_reports(boolean) is
  'The organizer''s report queue: open reports newest first (resolved ones too with p_include_resolved), '
  'with both members'' names and photos, from_chat, from_post (a Feed post), from_comment (a Feed comment), who '
  'resolved it, whether the reported member is banned. reporter_* are null once the reporter has deleted her '
  'account. Never a message. Raises admin_only.';

revoke all on function public.admin_reports(boolean) from public, anon;
grant execute on function public.admin_reports(boolean) to authenticated;

-- One report, with the post or comment it is about (its text now, and as it was when she reported it).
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
           'from_post', coalesce(r.item_kind = 'post', false),
           'from_comment', coalesce(r.item_kind = 'comment', false),
           'post', case when r.item_kind = 'post'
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
           'comment', case when r.item_kind = 'comment'
                           then jsonb_build_object(
                                  'id', r.comment_id,
                                  'post_id', fc.post_id,
                                  'excerpt', r.excerpt,
                                  'body', fc.body,
                                  'created_at', fc.created_at,
                                  'edited_at', fc.edited_at,
                                  'hidden', fc.hidden_at is not null,
                                  'deleted', r.comment_id is null or fc.deleted_at is not null)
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
    left join public.feed_comments fc on fc.id = r.comment_id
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
  'deleted}, from_comment and comment {id, post_id, excerpt, body (null once deleted), created_at, edited_at, '
  'hidden, deleted} (a report about a friends-only post or a comment under one reaches the Orga only like this), '
  'resolved_at, resolved_by (+ name), reporter {id, name, avatar_path, updated_at} or null (she deleted her '
  'account), reported {id, name, avatar_path, updated_at, banned, reports}. Raises admin_report_unavailable, '
  'admin_only.';

revoke all on function public.admin_report(uuid) from public, anon;
grant execute on function public.admin_report(uuid) to authenticated;

-- --------------------------------------------------------------------- live

-- feed.comment {post_id} to the post's author and the members who commented on it: an open page reads its comments
-- again. Not to the commenter, nobody across a block, nobody who may not read the post.
create or replace function public.feed_comments_broadcast()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_member uuid;
  v_payload jsonb := jsonb_build_object('post_id', new.post_id);
begin
  if new.author_id is null or public.profile_hidden(new.author_id) then
    return null;
  end if;
  for v_member in
    select m.id
      from (select p.author_id as id from public.feed_posts p where p.id = new.post_id
            union
            select c.author_id from public.feed_comments c where c.post_id = new.post_id and c.author_id is not null) m
     where m.id <> new.author_id
       and public.visible_between(m.id, new.author_id)
       and public.feed_visible_to(new.post_id, m.id)
  loop
    perform realtime.send(v_payload, 'feed.comment', public.member_topic(v_member), true);
  end loop;
  return null;
end;
$$;

revoke all on function public.feed_comments_broadcast() from public, anon, authenticated;

create trigger feed_comments_broadcast
  after insert on public.feed_comments
  for each row execute function public.feed_comments_broadcast();

-- --------------------------------------------------------------------- push

-- Kinds, and what each carries: the post (and the comment) it is about.
alter table public.push_events
  add column post_id uuid references public.feed_posts on delete cascade,
  add column comment_id uuid references public.feed_comments on delete cascade;

alter table public.push_events drop constraint push_events_kind;
alter table public.push_events add constraint push_events_kind check (kind in (
  'message', 'request', 'accept',
  'feed_comment', 'feed_reply', 'feed_reaction', 'feed_poll_ended', 'feed_pinned', 'feed_friend_post'));

comment on column public.push_events.post_id is 'The Feed post a feed_* notification is about (a tap opens /feed/<id>).';
comment on column public.push_events.comment_id is 'The comment a feed_comment / feed_reply notification is about.';

create index push_events_post_idx on public.push_events (post_id, kind, recipient) where post_id is not null;

-- The six Feed switches. On for what is about her (her post, her comment, her poll) and for the Orga's rare
-- announcements; off for the noisy ones (reactions, every post of every friend).
alter table public.notification_prefs
  add column feed_comments     boolean not null default true,
  add column feed_replies      boolean not null default true,
  add column feed_reactions    boolean not null default false,
  add column feed_poll_ended   boolean not null default true,
  add column feed_pinned       boolean not null default true,
  add column feed_friend_posts boolean not null default false;

comment on table public.notification_prefs is
  'Which push notifications a member wants (spec 4.5, #21): requests, messages, accepts, and the Feed''s feed_* '
  '(comments, replies, reactions, poll ended, pinned, friends'' posts). True unless she turned it off, except '
  'feed_reactions and feed_friend_posts (off until she turns them on). No row = those defaults. Read and written '
  'only through get_/set_notification_prefs() by her, and by the database (push, #18).';

-- Whether p_recipient is to hear of p_kind from p_actor: the one place the rules are written (asked when an event is
-- written and when it is sent). A Feed kind needs the post, which the recipient must still be allowed to read.
drop function public.push_wanted(uuid, uuid, text);

create function public.push_wanted(p_recipient uuid, p_actor uuid, p_kind text, p_post uuid default null)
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
          or (p_post is not null and public.feed_visible_to(p_post, p_recipient)));
$$;

comment on function public.push_wanted(uuid, uuid, text, uuid) is
  'Whether p_recipient is to hear of p_kind from p_actor (about post p_post for the feed_* kinds): not herself, '
  'no block, nobody banned, a device, the switch on (no row: the defaults) and, for a Feed kind, the post still '
  'readable for her. Asked when an event is written and again when it is sent.';

revoke all on function public.push_wanted(uuid, uuid, text, uuid) from public, anon, authenticated;

drop function public.push_enqueue(uuid, text, uuid, uuid, text);

create function public.push_enqueue(
  p_recipient uuid, p_kind text, p_actor uuid, p_conversation uuid, p_media text default null,
  p_post uuid default null, p_comment uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if public.push_wanted(p_recipient, p_actor, p_kind, p_post) then
    insert into public.push_events (recipient, kind, actor, conversation_id, media, post_id, comment_id)
    values (p_recipient, p_kind, p_actor, p_conversation, p_media, p_post, p_comment);
  end if;
exception when others then
  raise warning 'push: % for % not queued: %', p_kind, p_recipient, sqlerrm;
end;
$$;

revoke all on function public.push_enqueue(uuid, text, uuid, uuid, text, uuid, uuid) from public, anon, authenticated;

-- As in 20270112120000_chat_media.sql, plus the post a Feed notification is about.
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
           'wanted', public.push_wanted(e.recipient, e.actor, e.kind, e.post_id),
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
  'conversation_id, post_id (a Feed notification), media (image | gif | voice for a message with a picture or a '
  'recording), wanted (push_wanted asked again), the actor''s first name, the recipient''s subscriptions. Null when '
  'the event is unknown or already handled.';

-- Her notification settings: the three of the chat and the six of the Feed.
drop function public.get_notification_prefs();

create function public.get_notification_prefs()
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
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
           n.updated_at
      from (select 1) as one
      left join public.notification_prefs n on n.profile_id = v_uid;
end;
$$;

comment on function public.get_notification_prefs() is
  'The caller''s notification settings: requests, messages, accepts and the Feed''s feed_comments, feed_replies, '
  'feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts (true unless she turned it off; reactions and '
  'friends'' posts are off until she turns them on), updated_at (null while she never changed anything). Always '
  'one row. Raises not_signed_in.';

revoke all on function public.get_notification_prefs() from public, anon;
grant execute on function public.get_notification_prefs() to authenticated;

drop function public.set_notification_prefs(boolean, boolean, boolean);

create function public.set_notification_prefs(
  p_requests boolean default null,
  p_messages boolean default null,
  p_accepts  boolean default null,
  p_feed_comments boolean default null,
  p_feed_replies boolean default null,
  p_feed_reactions boolean default null,
  p_feed_poll_ended boolean default null,
  p_feed_pinned boolean default null,
  p_feed_friend_posts boolean default null)
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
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
     feed_comments, feed_replies, feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts)
  values (v_uid, coalesce(p_requests, true), coalesce(p_messages, true), coalesce(p_accepts, true),
          coalesce(p_feed_comments, true), coalesce(p_feed_replies, true), coalesce(p_feed_reactions, false),
          coalesce(p_feed_poll_ended, true), coalesce(p_feed_pinned, true), coalesce(p_feed_friend_posts, false))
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
        updated_at        = now();

  return query select * from public.get_notification_prefs();
end;
$$;

comment on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'Changes the caller''s notification settings; a null argument leaves that switch as it is. Returns the '
  'settings as they are now (like get_notification_prefs). Raises not_signed_in.';

revoke all on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------- the triggers

-- A comment → the post's author (a top-level one, „Neuer Kommentar“), or the author of the comment answered and the
-- author of the reply answered (a reply, „Neue Antwort“; each once). Never the text.
create or replace function public.feed_comments_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_post_author uuid;
  v_parent_author uuid;
  v_to_author uuid;
begin
  if new.author_id is null then
    return null;
  end if;
  begin
    if new.parent_id is null then
      select p.author_id into v_post_author from public.feed_posts p where p.id = new.post_id;
      perform public.push_enqueue(v_post_author, 'feed_comment', new.author_id, null, null, new.post_id, new.id);
    else
      select c.author_id into v_parent_author from public.feed_comments c where c.id = new.parent_id;
      perform public.push_enqueue(v_parent_author, 'feed_reply', new.author_id, null, null, new.post_id, new.id);
      if new.reply_to_id is not null then
        select c.author_id into v_to_author from public.feed_comments c where c.id = new.reply_to_id;
        if v_to_author is distinct from v_parent_author then
          perform public.push_enqueue(v_to_author, 'feed_reply', new.author_id, null, null, new.post_id, new.id);
        end if;
      end if;
    end if;
  exception when others then
    raise warning 'push: comment % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.feed_comments_push() from public, anon, authenticated;

create trigger feed_comments_push
  after insert on public.feed_comments
  for each row execute function public.feed_comments_push();

-- A reaction → the post's author, at most one such push per post and hour (whoever reacted).
create or replace function public.feed_reactions_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_author uuid;
begin
  begin
    select p.author_id into v_author from public.feed_posts p where p.id = new.post_id;
    if v_author is not null
       and not exists (select 1 from public.push_events e
                        where e.kind = 'feed_reaction' and e.recipient = v_author and e.post_id = new.post_id
                          and e.created_at > now() - interval '1 hour') then
      perform public.push_enqueue(v_author, 'feed_reaction', new.account_id, null, null, new.post_id, null);
    end if;
  exception when others then
    raise warning 'push: reaction on % not queued: %', new.post_id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.feed_reactions_push() from public, anon, authenticated;

create trigger feed_reactions_push
  after insert on public.feed_reactions
  for each row execute function public.feed_reactions_push();

-- A new post → the author's friends (her „Alle“ and „Nur Freunde“ posts alike), off until a friend turns it on.
create or replace function public.feed_posts_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_friend uuid;
begin
  begin
    if public.profile_hidden(new.author_id) then
      return null;
    end if;
    for v_friend in
      select case when c.requester_id = new.author_id then c.addressee_id else c.requester_id end
        from public.connections c
       where c.status = 'accepted' and new.author_id in (c.requester_id, c.addressee_id)
    loop
      perform public.push_enqueue(v_friend, 'feed_friend_post', new.author_id, null, null, new.id, null);
    end loop;
  exception when others then
    raise warning 'push: post % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.feed_posts_push() from public, anon, authenticated;

create trigger feed_posts_push
  after insert on public.feed_posts
  for each row execute function public.feed_posts_push();

-- As in 20270325120000_feed.sql, and the members who may read it hear of it („Neue Ankündigung“).
create or replace function public.pin_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_row public.feed_posts;
  v_member uuid;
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

  begin
    for v_member in select pr.id from public.profiles pr where pr.id <> v_uid loop
      perform public.push_enqueue(v_member, 'feed_pinned', v_uid, null, null, p_id, null);
    end loop;
  exception when others then
    raise warning 'push: pin of % not queued: %', p_id, sqlerrm;
  end;
end;
$$;

comment on function public.pin_post(uuid) is
  'The Orga pins a post (replacing the one pinned before). Only visibility all and not hidden. Logged; the members '
  'who may read it get a „Neue Ankündigung“ push (if they want it). Raises admin_only, feed_post_unavailable, '
  'feed_pin_needs_all.';

-- ------------------------------------------------------------- deleting her

-- As in 20270112120000_chat_media.sql, plus her comments: a reply goes; a comment others have answered stays as
-- „Kommentar gelöscht“ with no author.
create or replace function public.profiles_before_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_id uuid;
begin
  delete from public.conversations v
   where old.id in (v.member_a, v.member_b)
     and (public.conversation_departed(v) or public.blocked_between(v.member_a, v.member_b));

  update public.messages
     set sender_id = null,
         body = case when kind = 'phone_share' then '' else body end,
         media_path = null
   where sender_id = old.id;

  for v_id in select c.id from public.feed_comments c where c.author_id = old.id and c.parent_id is not null loop
    perform public.feed_comment_remove(v_id, true);
  end loop;
  for v_id in select c.id from public.feed_comments c where c.author_id = old.id and c.parent_id is null loop
    perform public.feed_comment_remove(v_id, true);
  end loop;
  return old;
end;
$$;

-- ------------------------------------------------------------------ the export

-- As in 20270325120000_feed.sql (which carries 20270324120000_book_isbn_blurb.sql's isbn and blurb), plus her comments and
-- the Feed's notification switches.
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
                                'feed_comments', n.feed_comments, 'feed_replies', n.feed_replies,
                                'feed_reactions', n.feed_reactions, 'feed_poll_ended', n.feed_poll_ended,
                                'feed_pinned', n.feed_pinned, 'feed_friend_posts', n.feed_friend_posts,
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
       where r.account_id = v_uid), '[]'::jsonb),

    'feed_comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'is_reply', c.parent_id is not null,
               'body', c.body,
               'created_at', c.created_at,
               'edited_at', c.edited_at,
               'deleted', c.deleted_at is not null,
               'hidden_by_orga', c.hidden_at is not null)
             order by c.created_at, c.id)
        from public.feed_comments c
        join public.feed_posts p on p.id = c.post_id
        left join public.profiles pa on pa.id = p.author_id
       where c.author_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited), her reactions on posts (the emoji, the post''s time and author) and her comments (text, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';

