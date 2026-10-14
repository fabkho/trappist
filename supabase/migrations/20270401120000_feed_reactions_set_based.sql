-- Feed reactions without a chain of checks per row (r10, the database was saturated on 2026-10-14).
--
-- feed_post drew my_reaction and the counts by reading feed_reactions twice, and the policy of feed_reactions asks
-- `feed_post_visible(post_id) and member_visible(account_id)` for every reaction row: per row, a chain of non-inlinable
-- SECURITY DEFINER calls (post visible, two profiles complete, block, two bans, hidden), the same answers over and over.
-- A pinned welcome post with ~50 reactions cost ~100 of those chains on every feed_pinned and feed_page call.
--
-- Now one internal helper decides it set-based: the post once (feed_post_visible), the viewer's side of the rule once
-- (profile complete, not banned), and the reactors by joins (profile complete, account not banned, not hidden unless it
-- is her, no block either way) - the same sentence as member_visible, in bulk. Same answers: the reactions of blocked
-- or hidden members stay invisible, an invisible post yields nothing.
--   feed_reactions_readable(post)  the readable reactions, rows of feed_reactions; internal, no grant
--   feed_reaction_summary(post)    {my, counts} for feed_post
--   feed_post                      as in 20270331120000_feed_polls.sql, reactions from the summary
--   post_reactions                 the faces, from the helper (security definer now; the helper filters)
--   feed_comments_readable         the same trick for the comments (feed_comment_count, feed_comments, add_comment): the
--                                  post and the viewer once, the authors by joins instead of member_visible per comment
-- The policy of feed_reactions stays: it still guards direct reads and the writes.

-- ------------------------------------------------------------ the helper

-- The reactions of post p_post the caller may read: none unless she reads the post; a reactor only when member_visible
-- would say yes: both profiles complete, nobody banned, no block either way, the reactor not a hidden admin (unless
-- it is her). Internal: members get what leaves through feed_post and post_reactions.
create or replace function public.feed_reactions_readable(p_post uuid)
returns setof public.feed_reactions
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null
     or not public.profile_is_complete(v_me)
     or public.is_banned(v_me)
     or not public.feed_post_visible(p_post) then
    return;
  end if;
  return query
    select r.*
      from public.feed_reactions r
      join public.profiles pr on pr.id = r.account_id and pr.completed_at is not null
      join public.accounts a on a.id = r.account_id and a.banned_at is null and (a.id = v_me or not a.hidden)
     where r.post_id = p_post
       and not exists (select 1 from public.blocks b
                        where (b.blocker_id = v_me and b.blocked_id = r.account_id)
                           or (b.blocker_id = r.account_id and b.blocked_id = v_me));
end;
$$;

comment on function public.feed_reactions_readable(uuid) is
  'The reactions of post p_post the caller may read, set-based: none unless she reads the post (feed_post_visible, '
  'asked once); a reactor only when member_visible would say yes. Internal.';

revoke all on function public.feed_reactions_readable(uuid) from public, anon, authenticated;

-- {my: her own emoji or null, counts: {emoji: n}} over what she may read. For feed_post, which runs as the caller;
-- the helper checks the post itself, so a post she cannot read has no counts here.
create or replace function public.feed_reaction_summary(p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with rx as (select x.account_id, x.emoji from public.feed_reactions_readable(p_post) x),
       n as (select rx.emoji, count(*)::int as c from rx group by rx.emoji)
  select jsonb_build_object(
           'my', (select rx.emoji from rx where rx.account_id = auth.uid()),
           'counts', coalesce((select jsonb_object_agg(n.emoji, n.c) from n), '{}'::jsonb));
$$;

comment on function public.feed_reaction_summary(uuid) is
  '{my, counts} of the reactions the caller may read under post p_post: her own emoji (or null) and {emoji: count}.';

revoke all on function public.feed_reaction_summary(uuid) from public, anon;
grant execute on function public.feed_reaction_summary(uuid) to authenticated;

-- ------------------------------------------------------------ the post

-- As in 20270331120000_feed_polls.sql; my_reaction and reactions come from feed_reaction_summary (once per post).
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
           'my_reaction', rx.j ->> 'my',
           'reactions', rx.j -> 'counts',
           'comment_count', public.feed_comment_count(p.id),
           'images', public.feed_post_images(p.id),
           'poll', case when p.kind = 'poll' then public.feed_poll(p.id) end)
    into v
    from public.feed_posts p
    left join public.profiles a on a.id = p.author_id
   cross join lateral (select public.feed_reaction_summary(p.id) as j) rx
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
  'comment_count, images [{path, width, height, kind}], poll (feed_poll for a poll, else null)}. Raises feed_post_unavailable (missing and not visible '
  'read the same).';

-- ------------------------------------------------------------ the faces

-- As in 20270325120000_feed.sql, from the helper instead of the policy per row. Security definer: the helper filters.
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
security definer
set search_path = public, pg_catalog
as $$
  select r.account_id, pr.name, pr.avatar_path, pr.updated_at, r.emoji, r.created_at
    from public.feed_reactions_readable(p_post) r
    left join public.profiles pr on pr.id = r.account_id
   order by r.created_at desc, r.account_id;
$$;

comment on function public.post_reactions(uuid) is
  'Who reacted to post p_post with what, newest first; only the reactions she may read (post visible, reactor not '
  'blocked either way).';

revoke all on function public.post_reactions(uuid) from public, anon;
grant execute on function public.post_reactions(uuid) to authenticated;

-- ------------------------------------------------------------ the comments

-- As in 20270326120000_feed_comments_push.sql, the same rule decided set-based: the post once, the viewer's side once,
-- the authors of the thread by joins instead of feed_post_visible and member_visible for every comment and again
-- for its parent. A comment she reads: the post readable; a tombstone always; hers, or by an author she may see
-- (profile complete, not banned, not hidden, no block either way); and a reply only under a parent she reads (the
-- parent is a comment of the same post, feed_comments_one_level). Internal: it carries the hidden ones' text.
create or replace function public.feed_comments_readable(p_post uuid)
returns setof public.feed_comments
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_me uuid := auth.uid();
  v_ok boolean;
begin
  if v_me is null or not public.feed_post_visible(p_post) then
    return;
  end if;
  v_ok := public.profile_is_complete(v_me) and not public.is_banned(v_me);
  return query
    with seen as (
      select pr.id
        from (select distinct c.author_id from public.feed_comments c
               where c.post_id = p_post and c.author_id is not null and c.author_id <> v_me) au
        join public.profiles pr on pr.id = au.author_id and pr.completed_at is not null
        join public.accounts a on a.id = au.author_id and a.banned_at is null and not a.hidden
       where v_ok
         and not exists (select 1 from public.blocks b
                          where (b.blocker_id = v_me and b.blocked_id = au.author_id)
                             or (b.blocker_id = au.author_id and b.blocked_id = v_me))),
    ok as (
      select c.*
        from public.feed_comments c
       where c.post_id = p_post
         and (c.deleted_at is not null
              or c.author_id = v_me
              or c.author_id in (select s.id from seen s)))
    select o.*
      from ok o
     where o.parent_id is null
        or exists (select 1 from ok pc where pc.id = o.parent_id);
end;
$$;

revoke all on function public.feed_comments_readable(uuid) from public, anon, authenticated;
