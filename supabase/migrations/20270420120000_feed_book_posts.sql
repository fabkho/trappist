-- A DDL that cannot get its lock fails fast instead of queueing members behind it (audit 2026-10-14, #7);
-- and the index and the check on feed_posts must not hold that lock for minutes either.
set lock_timeout = '3s';
set statement_timeout = '60s';

-- The Feed's book posts (r10-feed-book; docs/plans/feed.md, kind `book`): what a member reads, a buddy-read call and a
-- passage from a book. The owner's pick of 2026-10-15: all three.
--
--   feed_posts.kind               += book (body = her optional words)
--   feed_book_posts               the book (title, author, our copy of the cover, ISBN, Klappentext) and a status with
--                                 only its own fields: reading (page, of how many), finished (stars 1–5, a one-line
--                                 verdict), next, buddy (the day it starts) or quote (the passage and its page)
--   feed_book_joins               who joined a buddy read („Ich bin dabei“); NO grant and no policy: read only through
--                                 feed_book (count, the first faces, whether she joined) and feed_book_joiners (the list)
--   feed_book(post)               the book as the app draws it, for a post the caller may read
--   feed_book_joiners(post)       everyone who joined that she may see (block, ban, incomplete profile: left out)
--   join_book_read(post)          she joins a buddy read of somebody else (idempotent); leave_book_read takes it back
--   feed_book_text(post, body)    the book post as plain text for the Orga's report and the excerpt
--
-- Rebuilt from their latest definitions: feed_post (20270401120000_feed_reactions_set_based.sql: polls and the set-based
-- reactions stay), create_post, report_feed_item, admin_report (20270331120000_feed_polls.sql), export_my_data (20270405120000_weekend_title.sql; the weekend names and the poll keys stay). edit_post needs no change: a book post's words are edited like a caption, and the
-- book, status and fields never change (delete the post and post again, as for visibility). No push for a join (yet).

-- ------------------------------------------------------------------- kind

alter table public.feed_posts drop constraint feed_posts_kind_known;
alter table public.feed_posts add constraint feed_posts_kind_known check (kind in ('text', 'image', 'poll', 'book'));

comment on table public.feed_posts is
  'A post in the Feed (kinds text, image, poll, book). visibility all = every member who passes member_visible, '
  'friends = the author''s accepted connections; edited_at is set when the body changes („bearbeitet“; a poll''s '
  'question too); pinned_at at most one row, only visibility all; hidden_at = hidden by the Orga (only the author '
  'still reads it). Written only by create_post / edit_post / edit_poll / delete_post and the Orga''s functions; read '
  'through RLS (feed_posts_select).';

-- --------------------------------------------------------------- the tables

create table public.feed_book_posts (
  post_id       uuid primary key references public.feed_posts on delete cascade,
  status        text not null,
  book_title    text not null,
  book_author   text,
  book_cover    text,
  book_isbn     text,
  book_blurb    text,
  progress_page integer,
  page_count    integer,
  rating        smallint,
  verdict       text,
  starts_on     date,
  quote         text,
  quote_page    integer,
  constraint feed_book_posts_status check (status in ('reading', 'finished', 'next', 'buddy', 'quote')),
  constraint feed_book_posts_title_len check (char_length(book_title) between 1 and 200),
  constraint feed_book_posts_author_len check (book_author is null or char_length(book_author) between 1 and 200),
  constraint feed_book_posts_cover check (book_cover is null or book_cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'),
  constraint feed_book_posts_isbn check (book_isbn is null or book_isbn ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'),
  constraint feed_book_posts_blurb_len check (book_blurb is null or char_length(book_blurb) between 1 and 2000),
  constraint feed_book_posts_progress check (
    (progress_page is null and page_count is null)
    or (status = 'reading' and coalesce(progress_page between 1 and 10000, false)
        and (page_count is null or (page_count between 1 and 10000 and progress_page <= page_count)))),
  constraint feed_book_posts_rating check (
    (rating is null and verdict is null)
    or (status = 'finished' and (rating is null or rating between 1 and 5)
        and (verdict is null or char_length(verdict) between 1 and 140))),
  constraint feed_book_posts_starts check (starts_on is null or status = 'buddy'),
  constraint feed_book_posts_quote check (
    (status = 'quote' and quote is not null and char_length(quote) between 1 and 400
        and (quote_page is null or quote_page between 1 and 10000))
    or (status <> 'quote' and quote is null and quote_page is null))
);

comment on table public.feed_book_posts is
  'The book of a feed_posts row of kind book: title, author, cover (a path in the public bucket covers, kept by the '
  'Edge Function books), ISBN and Klappentext as the book search had them, and the fields of its status: reading '
  '(progress_page, page_count), finished (rating 1–5, verdict ≤ 140), buddy (starts_on), quote (quote ≤ 400, '
  'quote_page). Never changed after posting. No grant: written by create_post, read through feed_book.';

create table public.feed_book_joins (
  post_id    uuid not null references public.feed_book_posts on delete cascade,
  account_id uuid not null references public.accounts on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, account_id)
);

create index feed_book_joins_account_idx on public.feed_book_joins (account_id);

comment on table public.feed_book_joins is
  'Who joined a buddy read („Ich bin dabei“). Nobody reads the table: the count, the first faces and her own part come '
  'from feed_book, the list from feed_book_joiners (members she may see). Goes with the member''s account and with the post.';

alter table public.feed_book_posts enable row level security;
alter table public.feed_book_joins enable row level security;
revoke all on public.feed_book_posts, public.feed_book_joins from anon, authenticated;

-- ----------------------------------------------------------------- the reads

-- The joins of buddy read p_post that the caller may read, set-based like feed_reactions_readable (#268): none unless she
-- reads the post (feed_post_visible, asked once) and her own profile is complete and not banned; a joiner only when
-- member_visible would say yes — profile complete, account not banned, not a hidden admin (unless it is her), no block
-- either way. One pass over the joins and the joiners' rows instead of a chain of calls per joiner. Internal.
create or replace function public.feed_book_joins_readable(p_post uuid)
returns setof public.feed_book_joins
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
    select j.*
      from public.feed_book_joins j
      join public.profiles pr on pr.id = j.account_id and pr.completed_at is not null
      join public.accounts a on a.id = j.account_id and a.banned_at is null and (a.id = v_me or not a.hidden)
     where j.post_id = p_post
       and not exists (select 1 from public.blocks b
                        where (b.blocker_id = v_me and b.blocked_id = j.account_id)
                           or (b.blocker_id = j.account_id and b.blocked_id = v_me));
end;
$$;

comment on function public.feed_book_joins_readable(uuid) is
  'The joins of a buddy read the caller may read, set-based: none unless she reads the post; a joiner only when '
  'member_visible would say yes (complete, not banned, not a hidden admin, no block either way). Internal.';

revoke all on function public.feed_book_joins_readable(uuid) from public, anon, authenticated;

-- The book of post p_post as the app draws it, for a post the caller may read (null for another kind and for a post she
-- may not read):
--   {status, title, author, cover, isbn, blurb, progress_page, page_count, rating, verdict, starts_on, quote, quote_page,
--    joined (bool), join_count, joiners [the first three {id, name, avatar_path, updated_at}]}
-- `joined`, `join_count` and `joiners` are for a buddy read; others read false, 0, []. Members she may not see (block,
-- ban, a hidden admin) are not counted, as nowhere in the Feed (feed_book_joins_readable).
create or replace function public.feed_book(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_book public.feed_book_posts;
  v_count integer;
  v_faces jsonb;
begin
  if v_uid is null or not public.feed_post_visible(p_post) then
    return null;
  end if;
  select * into v_book from public.feed_book_posts b where b.post_id = p_post;
  if not found then
    return null;
  end if;
  -- The count and the first three faces, from one pass over what she may see.
  select count(*)::int,
         coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                               'updated_at', pr.updated_at)
                            order by x.n) filter (where x.n <= 3), '[]'::jsonb)
    into v_count, v_faces
    from (select r.account_id, row_number() over (order by r.created_at, r.account_id) as n
            from public.feed_book_joins_readable(p_post) r) x
    join public.profiles pr on pr.id = x.account_id;
  return jsonb_build_object(
    'status', v_book.status,
    'title', v_book.book_title,
    'author', v_book.book_author,
    'cover', v_book.book_cover,
    'isbn', v_book.book_isbn,
    'blurb', v_book.book_blurb,
    'progress_page', v_book.progress_page,
    'page_count', v_book.page_count,
    'rating', v_book.rating,
    'verdict', v_book.verdict,
    'starts_on', v_book.starts_on,
    'quote', v_book.quote,
    'quote_page', v_book.quote_page,
    'joined', exists (select 1 from public.feed_book_joins j where j.post_id = p_post and j.account_id = v_uid),
    'join_count', v_count,
    'joiners', v_faces);
end;
$$;

comment on function public.feed_book(uuid) is
  'The book of a book post she may read: {status, title, author, cover, isbn, blurb, progress_page, page_count, rating, '
  'verdict, starts_on, quote, quote_page, joined, join_count, joiners [first three {id, name, avatar_path, updated_at}]}; '
  'null for another kind and for a post she may not read.';

revoke all on function public.feed_book(uuid) from public, anon;
grant execute on function public.feed_book(uuid) to authenticated;

-- Everyone who joined a buddy read and whom she may see, in the order they joined:
-- [{id, name, avatar_path, updated_at, joined_at}].
create or replace function public.feed_book_joiners(p_post uuid)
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
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                        'updated_at', pr.updated_at, 'joined_at', j.created_at)
                     order by j.created_at, j.account_id)
      from public.feed_book_joins_readable(p_post) j
      join public.profiles pr on pr.id = j.account_id), '[]'::jsonb);
end;
$$;

comment on function public.feed_book_joiners(uuid) is
  'Who joined a buddy read she may read, whom she may see: [{id, name, avatar_path, updated_at, joined_at}], in the order '
  'they joined. Raises feed_post_unavailable (missing, not visible, not a buddy read), not_signed_in.';

revoke all on function public.feed_book_joiners(uuid) from public, anon;
grant execute on function public.feed_book_joiners(uuid) to authenticated;

-- The book post as plain text for the Orga's report and the excerpt: the book, the status's own words, her words.
-- Null for another kind.
create or replace function public.feed_book_text(p_post uuid, p_body text)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select concat_ws(E'\n',
           b.book_title || coalesce(' – ' || b.book_author, '') || ' (' || b.status || ')',
           case when b.quote is not null then '„' || b.quote || '“' || coalesce(', S. ' || b.quote_page, '') end,
           case when b.rating is not null or b.verdict is not null
                then concat_ws(' ', repeat('★', coalesce(b.rating, 0)), b.verdict) end,
           p_body)
    from public.feed_book_posts b where b.post_id = p_post;
$$;

revoke all on function public.feed_book_text(uuid, text) from public, anon, authenticated;

-- ------------------------------------------------------------- buddy reads

-- She joins the buddy read of somebody else (a book post with status buddy she may read). Idempotent. Not her own call
-- (she is the one who reads anyway); not while her profile is hidden from members. Returns the book as she now sees it.
create or replace function public.join_book_read(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_author uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;
  if v_author = v_uid then
    raise exception 'feed_book_own' using errcode = 'check_violation';
  end if;
  insert into public.feed_book_joins (post_id, account_id) values (p_post, v_uid) on conflict do nothing;
  return public.feed_book(p_post);
end;
$$;

comment on function public.join_book_read(uuid) is
  'The caller joins a buddy read of another member that she may read (idempotent). Returns feed_book. Raises '
  'feed_post_unavailable, feed_author_hidden, feed_book_own, not_signed_in.';

revoke all on function public.join_book_read(uuid) from public, anon;
grant execute on function public.join_book_read(uuid) to authenticated;

-- She takes it back. Nothing to take back is fine. Her own row goes whether or not she can still read the post; returns
-- the book as she now sees it, or null when she cannot (or it is no call).
create or replace function public.leave_book_read(p_post uuid)
returns jsonb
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
  -- Leaving always works for her own row, also on a call she can no longer read (a block, the Orga hid it).
  delete from public.feed_book_joins where post_id = p_post and account_id = v_uid;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    return null;
  end if;
  return public.feed_book(p_post);
end;
$$;

comment on function public.leave_book_read(uuid) is
  'The caller takes back her join of a buddy read: her own row goes even when she can no longer read the post. Returns feed_book, or null when she cannot read the post or it is no call. Raises not_signed_in.';

revoke all on function public.leave_book_read(uuid) from public, anon;
grant execute on function public.leave_book_read(uuid) to authenticated;

-- ------------------------------------------------------------ the post, with its book

-- As in 20270401120000_feed_reactions_set_based.sql (polls, and my_reaction / reactions from feed_reaction_summary, once per
-- post), plus the book of a post of kind book.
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
           'poll', case when p.kind = 'poll' then public.feed_poll(p.id) end,
           'book', case when p.kind = 'book' then public.feed_book(p.id) end)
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
  'comment_count, images [{path, width, height, kind}], poll (feed_poll for a poll, else null), book (feed_book for a '
  'book post, else null)}. Raises feed_post_unavailable (missing and not visible read the same).';

-- ------------------------------------------------------------------ her writes

-- As in 20270331120000_feed_polls.sql, plus p_book: kind book holds a book (and optional words), no photos.
drop function public.create_post(uuid, text, text, text, jsonb, jsonb);

create function public.create_post(
  p_client_id uuid,
  p_kind text,
  p_visibility text,
  p_body text,
  p_images jsonb default null,
  p_poll jsonb default null,
  p_book jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_images jsonb := case when p_images is null or jsonb_typeof(p_images) = 'null' then '[]'::jsonb else p_images end;
  v_count integer;
  v_item jsonb;
  v_path text;
  v_kind text;
  v_mime text;
  v_id uuid;
  v_i integer;
  v_w integer;
  v_h integer;
  v_question text;
  v_multi boolean := false;
  v_ends timestamptz;
  v_opts jsonb;
  v_opt jsonb;
  v_label text;
  v_title text;
  v_oauthor text;
  v_cover text;
  v_keys text[] := '{}';
  v_key text;
  v_book jsonb;
  v_status text;
  v_btitle text;
  v_bauthor text;
  v_bcover text;
  v_bisbn text;
  v_bblurb text;
  v_ppage integer;
  v_pcount integer;
  v_rating integer;
  v_verdict text;
  v_starts date;
  v_quote text;
  v_qpage integer;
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
  if p_kind is null or p_kind not in ('text', 'image', 'poll', 'book') then
    raise exception 'feed_kind_invalid' using errcode = 'check_violation';
  end if;
  if p_visibility is null or p_visibility not in ('all', 'friends') then
    raise exception 'feed_visibility_invalid' using errcode = 'check_violation';
  end if;
  if p_kind = 'poll' then
    v_body := null;
  end if;
  if p_kind = 'text' and v_body is null then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(v_images) <> 'array' then
    raise exception 'feed_images_invalid' using errcode = 'check_violation';
  end if;
  v_count := jsonb_array_length(v_images);
  if (p_kind <> 'image' and v_count <> 0) or (p_kind = 'image' and v_count not between 1 and 4) then
    raise exception 'feed_images_invalid' using errcode = 'check_violation';
  end if;

  -- A poll: a question, 2–6 options (free text, or a book: title, author, cover path), single or multi select and an
  -- optional end time (5 minutes to 30 days from now). Any other kind carries none.
  if p_kind <> 'poll' and p_poll is not null and jsonb_typeof(p_poll) <> 'null' then
    raise exception 'feed_poll_invalid' using errcode = 'check_violation';
  end if;
  if p_kind = 'poll' then
    if p_poll is null or jsonb_typeof(p_poll) <> 'object' then
      raise exception 'feed_poll_invalid' using errcode = 'check_violation';
    end if;
    v_question := btrim(coalesce(p_poll ->> 'question', ''), E' \t\n\r');
    if char_length(v_question) not between 1 and 300 then
      raise exception 'feed_poll_question_invalid' using errcode = 'check_violation';
    end if;
    if coalesce(p_poll ->> 'multi', 'false') not in ('true', 'false') then
      raise exception 'feed_poll_invalid' using errcode = 'check_violation';
    end if;
    v_multi := coalesce(p_poll ->> 'multi', 'false')::boolean;
    begin
      v_ends := (p_poll ->> 'ends_at')::timestamptz;
    exception when others then
      raise exception 'feed_poll_end_invalid' using errcode = 'check_violation';
    end;
    if v_ends is not null and (v_ends < now() + interval '5 minutes' or v_ends > now() + interval '30 days') then
      raise exception 'feed_poll_end_invalid' using errcode = 'check_violation';
    end if;
    v_opts := p_poll -> 'options';
    if v_opts is null or jsonb_typeof(v_opts) <> 'array' or jsonb_array_length(v_opts) not between 2 and 6 then
      raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
    end if;
    for v_i in 0 .. jsonb_array_length(v_opts) - 1 loop
      v_opt := v_opts -> v_i;
      if jsonb_typeof(v_opt) <> 'object' then
        raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
      end if;
      v_label := nullif(btrim(coalesce(v_opt ->> 'label', ''), E' \t\n\r'), '');
      v_title := nullif(btrim(coalesce(v_opt ->> 'title', ''), E' \t\n\r'), '');
      v_oauthor := nullif(btrim(coalesce(v_opt ->> 'author', ''), E' \t\n\r'), '');
      v_cover := nullif(v_opt ->> 'cover', '');
      if (v_label is null) = (v_title is null)
         or char_length(v_label) > 120 or char_length(v_title) > 200 or char_length(v_oauthor) > 200
         or (v_cover is not null and (v_title is null or v_cover !~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$')) then
        raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
      end if;
      v_key := lower(coalesce(v_label, v_title || '|' || coalesce(v_oauthor, '')));
      if v_key = any (v_keys) then
        raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
      end if;
      v_keys := v_keys || v_key;
    end loop;
  end if;

  -- A book post (the plan's `book`): one book from the search (title, author, our copy of the cover, ISBN, Klappentext)
  -- and a status with only its own fields: reading (page, of how many), finished (stars 1–5, a one-line verdict),
  -- next (nothing more), buddy (the day it starts, optional) or quote (the passage 1–400 and its page). The words in
  -- p_body are optional. Any other kind carries none.
  if p_kind <> 'book' and p_book is not null and jsonb_typeof(p_book) <> 'null' then
    raise exception 'feed_book_invalid' using errcode = 'check_violation';
  end if;
  if p_kind = 'book' then
    v_book := p_book;
    if v_book is null or jsonb_typeof(v_book) <> 'object' then
      raise exception 'feed_book_invalid' using errcode = 'check_violation';
    end if;
    v_status := v_book ->> 'status';
    v_btitle := nullif(btrim(coalesce(v_book ->> 'title', ''), E' \t\n\r'), '');
    v_bauthor := nullif(btrim(coalesce(v_book ->> 'author', ''), E' \t\n\r'), '');
    v_bcover := nullif(v_book ->> 'cover', '');
    v_bisbn := nullif(regexp_replace(coalesce(v_book ->> 'isbn', ''), '[^0-9Xx]', '', 'g'), '');
    v_bblurb := nullif(btrim(coalesce(v_book ->> 'blurb', ''), E' \t\n\r'), '');
    if v_status is null or v_status not in ('reading', 'finished', 'next', 'buddy', 'quote')
       or v_btitle is null or char_length(v_btitle) > 200 or char_length(v_bauthor) > 200
       or (v_bcover is not null and v_bcover !~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$')
       or (v_bisbn is not null and v_bisbn !~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$')
       or char_length(v_bblurb) > 2000 then
      raise exception 'feed_book_invalid' using errcode = 'check_violation';
    end if;
    if (v_book ->> 'progress_page') is not null and (v_book ->> 'progress_page') !~ '^[0-9]{1,5}$'
       or (v_book ->> 'page_count') is not null and (v_book ->> 'page_count') !~ '^[0-9]{1,5}$'
       or (v_book ->> 'quote_page') is not null and (v_book ->> 'quote_page') !~ '^[0-9]{1,5}$'
       or (v_book ->> 'rating') is not null and (v_book ->> 'rating') !~ '^[0-9]$' then
      raise exception 'feed_book_invalid' using errcode = 'check_violation';
    end if;
    v_ppage := (v_book ->> 'progress_page')::integer;
    v_pcount := (v_book ->> 'page_count')::integer;
    v_qpage := (v_book ->> 'quote_page')::integer;
    v_rating := (v_book ->> 'rating')::integer;
    v_verdict := nullif(btrim(coalesce(v_book ->> 'verdict', ''), E' \t\n\r'), '');
    v_quote := nullif(btrim(coalesce(v_book ->> 'quote', ''), E' \t\n\r'), '');
    if (v_ppage is not null and (v_status <> 'reading' or v_ppage not between 1 and 10000))
       or (v_pcount is not null and (v_status <> 'reading' or v_pcount not between 1 and 10000))
       or (v_ppage is not null and v_pcount is not null and v_ppage > v_pcount)
       or (v_pcount is not null and v_ppage is null) then
      raise exception 'feed_book_progress_invalid' using errcode = 'check_violation';
    end if;
    if (v_rating is not null and (v_status <> 'finished' or v_rating not between 1 and 5))
       or (v_verdict is not null and (v_status <> 'finished' or char_length(v_verdict) > 140)) then
      raise exception 'feed_book_rating_invalid' using errcode = 'check_violation';
    end if;
    if (v_book ->> 'starts_on') is not null then
      begin
        v_starts := (v_book ->> 'starts_on')::date;
      exception when others then
        raise exception 'feed_book_date_invalid' using errcode = 'check_violation';
      end;
      if v_status <> 'buddy' or v_starts < current_date - 1 or v_starts > current_date + 365 then
        raise exception 'feed_book_date_invalid' using errcode = 'check_violation';
      end if;
    end if;
    if v_status = 'quote' then
      if v_quote is null or char_length(v_quote) > 400 or (v_qpage is not null and v_qpage not between 1 and 10000) then
        raise exception 'feed_book_quote_invalid' using errcode = 'check_violation';
      end if;
    elsif v_quote is not null or v_qpage is not null then
      raise exception 'feed_book_quote_invalid' using errcode = 'check_violation';
    end if;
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

  -- Each photo: a well-formed entry, a name the bucket's rules make in her own folder, an object that is there with
  -- a type that fits, and no other post using it.
  for v_i in 0 .. v_count - 1 loop
    v_item := v_images -> v_i;
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    v_w := case when v_item ->> 'width' ~ '^[0-9]{1,5}$' then (v_item ->> 'width')::integer end;
    v_h := case when v_item ->> 'height' ~ '^[0-9]{1,5}$' then (v_item ->> 'height')::integer end;
    if v_w is null or v_h is null or v_w not between 1 and 10000 or v_h not between 1 and 10000
       or coalesce(v_item ->> 'kind', '') not in ('image', 'gif') then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    v_path := v_item ->> 'path';
    v_kind := v_item ->> 'kind';
    if v_path is null
       or v_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
       or split_part(v_path, '/', 1) <> v_uid::text
       or exists (select 1 from public.feed_post_images i where i.path = v_path)
       or (select count(*) from jsonb_array_elements(v_images) e where e ->> 'path' = v_path) > 1 then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    select o.metadata ->> 'mimetype' into v_mime
      from storage.objects o
     where o.bucket_id = 'feed-media' and o.name = v_path;
    if not found then
      raise exception 'feed_image_missing' using errcode = 'check_violation';
    end if;
    if (v_kind = 'gif' and v_mime is distinct from 'image/gif')
       or (v_kind = 'image' and v_mime not in ('image/jpeg', 'image/webp')) then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
  end loop;

  insert into public.feed_posts (author_id, kind, visibility, body, client_id)
  values (v_uid, p_kind, p_visibility, v_body, p_client_id)
  returning id into v_id;

  for v_i in 0 .. v_count - 1 loop
    v_item := v_images -> v_i;
    insert into public.feed_post_images (post_id, position, path, width, height, media_kind)
    values (v_id, v_i, v_item ->> 'path', (v_item ->> 'width')::integer, (v_item ->> 'height')::integer,
            v_item ->> 'kind');
  end loop;

  if p_kind = 'poll' then
    insert into public.feed_polls (post_id, question, multi, ends_at) values (v_id, v_question, v_multi, v_ends);
    for v_i in 0 .. jsonb_array_length(v_opts) - 1 loop
      v_opt := v_opts -> v_i;
      v_title := nullif(btrim(coalesce(v_opt ->> 'title', ''), E' \t\n\r'), '');
      insert into public.feed_poll_options (post_id, position, label, book_title, book_author, book_cover)
      values (v_id, v_i,
              case when v_title is null then nullif(btrim(v_opt ->> 'label', E' \t\n\r'), '') end,
              v_title,
              case when v_title is not null then nullif(btrim(coalesce(v_opt ->> 'author', ''), E' \t\n\r'), '') end,
              case when v_title is not null then nullif(v_opt ->> 'cover', '') end);
    end loop;
  end if;
  if p_kind = 'book' then
    insert into public.feed_book_posts (post_id, status, book_title, book_author, book_cover, book_isbn, book_blurb,
                                        progress_page, page_count, rating, verdict, starts_on, quote, quote_page)
    values (v_id, v_status, v_btitle, v_bauthor, v_bcover, v_bisbn, v_bblurb, v_ppage, v_pcount, v_rating, v_verdict,
            v_starts, v_quote, v_qpage);
  end if;
  return v_id;
end;
$$;

comment on function public.create_post(uuid, text, text, text, jsonb, jsonb, jsonb) is
  'The caller posts: kind text (a body of 1–2000 characters, trimmed) or image (1–4 photos p_images '
  '[{path, width, height, kind image|gif}] already uploaded into her folder of feed-media, and an optional caption), '
  'or book (p_book {status reading|finished|next|buddy|quote, title, author, cover (a path in covers), isbn, blurb and the fields of the status: progress_page and page_count, rating 1–5 and verdict, starts_on, quote and quote_page}, the body is her optional words), or poll (p_poll {question 1–300, multi, ends_at (5 min to 30 days ahead, or none), options [{label} | {title, author, cover}], '
  '2–6, no two alike}; no body), with visibility all | friends. Idempotent on p_client_id (a retry returns the first post). At most 20 per 24 h. '
  'Returns the post id. Raises feed_not_allowed, feed_author_hidden, feed_client_id_missing, feed_kind_invalid, '
  'feed_visibility_invalid, feed_body_empty, feed_body_too_long, feed_images_invalid (not 1–4 on an image post, any '
  'on a text post), feed_image_invalid (shape, size, name, type, used before), feed_image_missing (not uploaded), '
  'feed_poll_invalid, feed_poll_question_invalid, feed_poll_options_invalid, feed_poll_end_invalid, '
  'feed_book_invalid, feed_book_progress_invalid, feed_book_rating_invalid, feed_book_date_invalid, feed_book_quote_invalid, feed_rate_limited, not_signed_in.';

revoke all on function public.create_post(uuid, text, text, text, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.create_post(uuid, text, text, text, jsonb, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------- the Orga

-- As in 20270331120000_feed_polls.sql; a book post's excerpt is its book, quote and words.
create or replace function public.report_feed_item(p_post uuid, p_comment uuid, p_reason text, p_note text default null)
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
    values (v_uid, v_post.author_id, p_reason, v_note, v_post.id, left(coalesce(public.feed_book_text(v_post.id, v_post.body), v_post.body, public.feed_poll_text(v_post.id)), 2000), 'post');
  else
    insert into public.reports (reporter_id, reported_id, reason, note, comment_id, excerpt, item_kind)
    values (v_uid, v_comment.author_id, p_reason, v_note, v_comment.id, left(v_comment.body, 2000), 'comment');
  end if;
end;
$$;

comment on function public.report_feed_item(uuid, uuid, text, text) is
  'The caller reports post p_post or comment p_comment (exactly one) she may read: the reported member is its '
  'author, the text (a poll: the question and the options; a book post: the book, the passage, her verdict and words) goes along as the excerpt. Same reasons and limit (5 per 24 h) as report_member; she cannot '
  'read it back. Raises report_target_invalid, report_post_unavailable, report_comment_unavailable, report_self, '
  'report_reason_invalid, report_note_too_long, report_rate_limited, not_signed_in.';


-- As in 20270331120000_feed_polls.sql; a book post's text is its book, passage, verdict and words.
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
                               'body', coalesce(public.feed_book_text(r.post_id, fp.body), fp.body, public.feed_poll_text(r.post_id)),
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
  'text when she reported it), body (now; a poll: the question and the options; a book post: the book, passage, verdict and words; null once deleted), visibility, created_at, edited_at, hidden, pinned, '
  'deleted, images [{path, width, height, kind}] (read through signed URLs while the report is open)}, '
  'from_comment and comment {id, post_id, excerpt, body (null once deleted), media_url (her GIF at KLIPY), '
  'created_at, edited_at, hidden, deleted} (a report about a friends-only post or a comment under one reaches the '
  'Orga only like this), resolved_at, resolved_by (+ name), reporter {id, name, avatar_path, updated_at} or null (she '
  'deleted her account), reported {id, name, avatar_path, updated_at, banned, reports}. Raises '
  'admin_report_unavailable, admin_only.';


-- ------------------------------------------------------------------ the export

-- As in 20270405120000_weekend_title.sql (her weekends with title and Volume, the polls and the votes), plus her book posts (the book and
-- what she wrote about it; how many joined a call, never who) and the buddy reads she joined (the book, the post's time and author, when).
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
               'name', public.weekend_name(w.title, w.volume),
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, public.weekend_name(w.title, w.volume))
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
               'hidden_by_orga', p.hidden_at is not null,
               'book', case when p.kind = 'book' then (
                 select jsonb_build_object(
                          'status', b.status, 'title', b.book_title, 'author', b.book_author, 'cover', b.book_cover,
                          'isbn', b.book_isbn, 'blurb', b.book_blurb,
                          'progress_page', b.progress_page, 'page_count', b.page_count,
                          'rating', b.rating, 'verdict', b.verdict, 'starts_on', b.starts_on,
                          'quote', b.quote, 'quote_page', b.quote_page,
                          'joiners', (select count(*)::int from public.feed_book_joins j where j.post_id = b.post_id))
                   from public.feed_book_posts b
                  where b.post_id = p.id) end,
               'poll', case when p.kind = 'poll' then (
                 select jsonb_build_object(
                          'question', f.question, 'multi', f.multi, 'ends_at', f.ends_at, 'closed_at', f.closed_at,
                          'options', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'label', o.label, 'book_title', o.book_title, 'book_author', o.book_author,
                                     'book_cover', o.book_cover,
                                     'votes', (select count(*)::int from public.feed_poll_votes v where v.option_id = o.id))
                                   order by o.position)
                              from public.feed_poll_options o
                             where o.post_id = f.post_id), '[]'::jsonb))
                   from public.feed_polls f
                  where f.post_id = p.id) end)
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
       where c.author_id = v_uid), '[]'::jsonb),

    'feed_poll_votes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'question', f.question,
               'option', coalesce(o.label, o.book_title),
               'option_author', o.book_author,
               'created_at', v.created_at)
             order by v.created_at, v.option_id)
        from public.feed_poll_votes v
        join public.feed_poll_options o on o.id = v.option_id
        join public.feed_polls f on f.post_id = v.post_id
        join public.feed_posts p on p.id = v.post_id
        left join public.profiles pa on pa.id = p.author_id
       where v.voter_id = v_uid), '[]'::jsonb),

    'feed_book_joins', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'book_title', b.book_title,
               'book_author', b.book_author,
               'created_at', j.created_at)
             order by j.created_at, j.post_id)
        from public.feed_book_joins j
        join public.feed_book_posts b on b.post_id = j.post_id
        join public.feed_posts p on p.id = j.post_id
        left join public.profiles pa on pa.id = p.author_id
       where j.account_id = v_uid), '[]'::jsonb)
  );
end;
$$;
comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (how each one reads — her own export keeps its number and its title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited; a photo post its photos: kind, path in feed-media and size, never the bytes), her reactions on posts (the emoji, the post''s time and author) and her comments (text, the address of a GIF at KLIPY, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her votes in polls (the post''s time and author, the question, the option she chose and when; a poll of hers its question, options and how many chose each, never who),, her book posts (the book, status, page, stars, verdict, start day, passage; how many joined, never who), the buddy reads she joined (the book, the post''s time and author, when), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
