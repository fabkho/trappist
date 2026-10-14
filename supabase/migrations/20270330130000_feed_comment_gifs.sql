-- The Feed, wave F3 (part two): a GIF in a comment (docs/plans/feed.md: „GIFs in comments“, the chat's KLIPY picker).
--
--   feed_comments.media_url / media_width / media_height   KLIPY's address of the GIF and its size, as messages.media_url
--                          (20270305120000_klipy_gifs.sql): only https addresses on KLIPY's media hosts; nothing is copied
--                          into our storage, the phone loads it from KLIPY itself. A comment holds text, a GIF or both.
--   add_comment(…, p_media_url, p_media_width, p_media_height)   comments with a GIF; edit_comment may take the text away
--                          from a comment that has a GIF (a comment keeps one of the two)
--   feed_comment_json      carries media_url / media_width / media_height (not for a tombstone, not a hidden comment of
--                          somebody else's)
--   feed_comment_remove    a tombstone keeps no GIF
--   admin_report           the reported comment's GIF; export_my_data her comments' GIF addresses
--
-- Rebuilt from their latest definitions: add_comment, edit_comment, feed_comment_remove, feed_comment_json
-- (20270326120000_feed_comments_push.sql), admin_report and export_my_data (20270330120000_feed_photos.sql).

alter table public.feed_comments
  add column media_url    text,
  add column media_width  integer,
  add column media_height integer;

alter table public.feed_comments drop constraint feed_comments_body_shape;
alter table public.feed_comments add constraint feed_comments_body_shape check (
  (deleted_at is null and (coalesce(char_length(body), 0) between 1 and 1000
                           or (body is null and media_url is not null)))
  or (deleted_at is not null and body is null and media_url is null));

alter table public.feed_comments add constraint feed_comments_media_shape check (
  (media_url is null and media_width is null and media_height is null)
  or (char_length(media_url) <= 500
      and media_url ~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$'
      and media_width between 1 and 10000 and media_height between 1 and 10000));

comment on column public.feed_comments.media_url is
  'A GIF from KLIPY (https, static*.klipy.com), shown by the phones as it is; null for a comment of words only.';

-- „bearbeitet“ also when the words of a GIF comment are taken away (a tombstone's empty body is still no edit).
drop trigger feed_comments_edited on public.feed_comments;
create trigger feed_comments_edited
  before update of body on public.feed_comments
  for each row when (old.body is distinct from new.body and old.deleted_at is null and new.deleted_at is null
                     and (new.body is not null or new.media_url is not null))
  execute function public.feed_comments_edited();

-- ---------------------------------------------------------------- the reads

-- As in 20270326120000_feed_comments_push.sql, plus the GIF.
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
           'media_url', case when c.deleted_at is not null then null
                             when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                             else c.media_url end,
           'media_width', case when c.deleted_at is not null then null
                               when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                               else c.media_width end,
           'media_height', case when c.deleted_at is not null then null
                                when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                                else c.media_height end,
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

comment on function public.feed_comments(uuid) is
  'The comments of post p_post she may read: a jsonb array of top-level comments, oldest first (at most 500), each '
  '{id, parent_id, author_id, author_name, author_avatar_path, author_updated_at, body, media_url, media_width, '
  'media_height (a GIF at KLIPY; null without), created_at, edited_at, deleted (a tombstone: no author, no body, no '
  'GIF), hidden (by the Orga; the body and GIF only for its author), mine, can_edit, can_delete, replies: [the '
  'same, oldest first]}. Raises feed_post_unavailable, not_signed_in.';

-- ---------------------------------------------------------------- her writes

-- As in 20270326120000_feed_comments_push.sql, plus a GIF: p_media_url (KLIPY's address) with its size. A comment holds
-- words (1–1000), a GIF, or both.
drop function public.add_comment(uuid, uuid, text, uuid, uuid);

create function public.add_comment(
  p_post uuid,
  p_parent uuid,
  p_body text,
  p_client_id uuid,
  p_reply_to uuid default null,
  p_media_url text default null,
  p_media_width integer default null,
  p_media_height integer default null)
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
  if v_body is null and p_media_url is null then
    raise exception 'feed_comment_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'feed_comment_too_long' using errcode = 'check_violation';
  end if;
  if p_media_url is not null
     and (char_length(p_media_url) > 500
          or p_media_url !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$'
          or p_media_width is null or p_media_height is null
          or p_media_width not between 1 and 10000 or p_media_height not between 1 and 10000) then
    raise exception 'feed_comment_media_invalid' using errcode = 'check_violation';
  end if;
  if p_media_url is null and (p_media_width is not null or p_media_height is not null) then
    raise exception 'feed_comment_media_invalid' using errcode = 'check_violation';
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

  insert into public.feed_comments (post_id, author_id, parent_id, reply_to_id, body, client_id,
                                    media_url, media_width, media_height)
  values (p_post, v_uid, p_parent, p_reply_to, v_body, p_client_id, p_media_url, p_media_width, p_media_height)
  returning id into v_id;
  return v_id;
end;
$$;

comment on function public.add_comment(uuid, uuid, text, uuid, uuid, text, integer, integer) is
  'The caller comments on post p_post (any kind) she may read: words (1–1000 characters, trimmed), a GIF from KLIPY '
  '(p_media_url, https on static*.klipy.com, with p_media_width / p_media_height), or both; p_parent = a top-level '
  'comment of that post to reply to (one level; a reply to a reply passes the top-level comment as p_parent and the '
  'reply as p_reply_to). Idempotent on p_client_id; at most 100 per 24 h. Returns the comment id. Raises '
  'feed_not_allowed, feed_author_hidden, feed_client_id_missing, feed_comment_empty, feed_comment_too_long, '
  'feed_comment_media_invalid, feed_post_unavailable, feed_post_hidden, feed_comment_rate_limited, '
  'feed_comment_parent_invalid, not_signed_in.';

revoke all on function public.add_comment(uuid, uuid, text, uuid, uuid, text, integer, integer) from public, anon;
grant execute on function public.add_comment(uuid, uuid, text, uuid, uuid, text, integer, integer) to authenticated;

-- As in 20270326120000_feed_comments_push.sql; a comment with a GIF may have its words taken away.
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
  if v_body is null and v_row.media_url is null then
    raise exception 'feed_comment_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'feed_comment_too_long' using errcode = 'check_violation';
  end if;
  if v_body is not distinct from v_row.body then
    return null;
  end if;
  update public.feed_comments set body = v_body where id = p_id returning edited_at into v_row.edited_at;
  return v_row.edited_at;
end;
$$;

comment on function public.edit_comment(uuid, text) is
  'The author changes her comment''s text (1–1000, trimmed; a comment with a GIF may lose its words); edited_at is '
  'set when it changed. Returns edited_at, or null when the text is the same. Raises feed_comment_unavailable, '
  'feed_not_allowed, feed_comment_hidden, feed_comment_empty, feed_comment_too_long, not_signed_in.';

-- As in 20270326120000_feed_comments_push.sql; a tombstone keeps no GIF.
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
           media_url = null,
           media_width = null,
           media_height = null,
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

-- ------------------------------------------------------------ the Orga's report

-- As in 20270330120000_feed_photos.sql, plus the GIF of the reported comment.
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
                               'deleted', r.post_id is null,
                               'images', coalesce((select jsonb_agg(jsonb_build_object(
                                                                      'path', i.path, 'width', i.width,
                                                                      'height', i.height, 'kind', i.media_kind)
                                                                    order by i.position)
                                                     from public.feed_post_images i
                                                    where i.post_id = r.post_id), '[]'::jsonb))
                   end,
           'comment', case when r.item_kind = 'comment'
                           then jsonb_build_object(
                                  'id', r.comment_id,
                                  'post_id', fc.post_id,
                                  'excerpt', r.excerpt,
                                  'body', fc.body,
                                  'media_url', fc.media_url,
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
  'deleted, images [{path, width, height, kind}] (read through signed URLs while the report is open)}, '
  'from_comment and comment {id, post_id, excerpt, body (null once deleted), media_url (her GIF at KLIPY), '
  'created_at, edited_at, hidden, deleted} (a report about a friends-only post or a comment under one reaches the '
  'Orga only like this), resolved_at, resolved_by (+ name), reporter {id, name, avatar_path, updated_at} or null (she '
  'deleted her account), reported {id, name, avatar_path, updated_at, banned, reports}. Raises '
  'admin_report_unavailable, admin_only.';

revoke all on function public.admin_report(uuid) from public, anon;
grant execute on function public.admin_report(uuid) to authenticated;

-- ------------------------------------------------------------------ the export

-- As in 20270330120000_feed_photos.sql, plus the address of the GIF in her comments.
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
                          'read_at', m.read_at,
                          -- The message this one answers (#r10): its id, or null.
                          'reply_to', m.reply_to)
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
                                'feed_pinned', n.feed_pinned, 'feed_friend_posts', n.feed_friend_posts, 'orga_mail', n.orga_mail,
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
               'images', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'position', i.position, 'kind', i.media_kind, 'path', i.path,
                          'width', i.width, 'height', i.height)
                        order by i.position)
                   from public.feed_post_images i
                  where i.post_id = p.id), '[]'::jsonb),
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
               'gif_url', case when c.deleted_at is null then c.media_url end,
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
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited; a photo post its photos: kind, path in feed-media and size, never the bytes), her reactions on posts (the emoji, the post''s time and author) and her comments (text, the address of a GIF at KLIPY, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
