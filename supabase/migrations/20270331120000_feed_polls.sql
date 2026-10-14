-- The Feed, wave F4: polls (docs/plans/feed.md; owner's decisions of 2026-10-13: a vote is final, the result shows only
-- after you voted — or to everybody once the poll is closed —, only the creator sees who voted what, polls are
-- commentable like every post).
--
--   feed_posts.kind               += poll (body null: the question lives in feed_polls)
--   feed_polls                    the question, single or multi select, an optional end time, when it was closed
--   feed_poll_options             2–6 per poll, free text or a book (title, author, cover path in `covers`)
--   feed_poll_votes               who chose which option; NO grant and no policy: read only through the functions below
--   feed_poll(post)               the poll as the app draws it: counts only when she voted, is the creator, or it is closed
--   vote(post, options)           final (no change, no take-back), only while open; single select = exactly one option
--   feed_poll_voters(post)        the creator only: option → the members who chose it
--   edit_poll(post, question, ends_at)
--                                 question while no vote exists; the end time may only move earlier once one does
--   end_poll(post)                the creator ends it now
--   feed_polls_close()            pg_cron every 5 minutes: closes the polls whose end time has come, once, and pushes
--   push „Umfrage beendet“        the creator and everyone who voted; the switch and the kind exist since F2
--
-- Why a cron job for the push and not close-on-read alone: a poll *is* closed as soon as its end time has passed — every
-- read and `vote` ask `ends_at <= now()`, so nobody ever sees or votes on a poll the cron has not reached. What only
-- a job can do is the push: it needs somebody to be there at that moment, and nobody has to open the app. The job is
-- plain SQL (no Edge Function, no pg_net, no Vault), the same five minutes the plan names; end_poll pushes at once.
--
-- The votes: members have no grant on the three tables (RLS on, no policy). The lock the plan asks for — question,
-- multi/single and options never change once the first vote exists, the end time only moves earlier — is a trigger
-- on feed_polls / feed_poll_options, so not even a later function of ours can break it by accident.
--
-- Rebuilt from their latest definitions: feed_post, create_post, edit_post (20270330120000_feed_photos.sql),
-- report_feed_item (20270326120000_feed_comments_push.sql), admin_report (20270330130000_feed_comment_gifs.sql),
-- push_wanted (20270329120000_mail_trouble.sql), push_delivery (20270326120000_feed_comments_push.sql),
-- export_my_data (20270330130000_feed_comment_gifs.sql).

-- ------------------------------------------------------------------- kind

alter table public.feed_posts drop constraint feed_posts_kind_known;
alter table public.feed_posts add constraint feed_posts_kind_known check (kind in ('text', 'image', 'poll'));
alter table public.feed_posts add constraint feed_posts_poll_body check (kind <> 'poll' or body is null);

comment on table public.feed_posts is
  'A post in the Feed (kinds text, image, poll; later book). visibility all = every member who passes member_visible, '
  'friends = the author''s accepted connections; edited_at is set when the body changes („bearbeitet“; a poll''s '
  'question too); pinned_at at most one row, only visibility all; hidden_at = hidden by the Orga (only the author '
  'still reads it). Written only by create_post / edit_post / edit_poll / delete_post and the Orga''s functions; read '
  'through RLS (feed_posts_select).';

-- --------------------------------------------------------------- the tables

create table public.feed_polls (
  post_id         uuid primary key references public.feed_posts on delete cascade,
  question        text not null,
  multi           boolean not null default false,
  ends_at         timestamptz,
  closed_at       timestamptz,
  ended_pushed_at timestamptz,
  constraint feed_polls_question_len check (char_length(question) between 1 and 300)
);

comment on table public.feed_polls is
  'The poll of a feed_posts row of kind poll: the question (1–300), multi (more than one option may be chosen), '
  'ends_at (null = open until the creator ends it), closed_at (when it ended, by time or by the creator; a poll is '
  'closed from ends_at on even before the job has set it) and ended_pushed_at (the „Umfrage beendet“ push went out, '
  'once). No grant: written by create_post, edit_poll, end_poll, feed_polls_close; read through feed_poll.';

create table public.feed_poll_options (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.feed_polls on delete cascade,
  position    smallint not null,
  label       text,
  book_title  text,
  book_author text,
  book_cover  text,
  constraint feed_poll_options_position check (position between 0 and 5),
  constraint feed_poll_options_one_kind check ((label is not null) <> (book_title is not null)),
  constraint feed_poll_options_book_only check (label is null or (book_author is null and book_cover is null)),
  constraint feed_poll_options_label_len check (label is null or char_length(label) between 1 and 120),
  constraint feed_poll_options_book_len check (
    book_title is null or (char_length(book_title) between 1 and 200
                           and (book_author is null or char_length(book_author) between 1 and 200))),
  constraint feed_poll_options_cover check (book_cover is null or book_cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'),
  constraint feed_poll_options_place unique (post_id, position),
  constraint feed_poll_options_of_poll unique (id, post_id)
);

comment on table public.feed_poll_options is
  'The 2–6 options of a poll (position 0–5): free text (label) or a book from the search (book_title, book_author, '
  'book_cover = a path in the public bucket covers, kept by the Edge Function books). Locked once the first vote '
  'exists. No grant: read through feed_poll.';

create table public.feed_poll_votes (
  option_id  uuid not null,
  post_id    uuid not null,
  voter_id   uuid not null references public.accounts on delete cascade,
  created_at timestamptz not null default now(),
  primary key (option_id, voter_id),
  constraint feed_poll_votes_option foreign key (option_id, post_id)
    references public.feed_poll_options (id, post_id) on delete cascade
);

create index feed_poll_votes_voter_idx on public.feed_poll_votes (post_id, voter_id);

comment on table public.feed_poll_votes is
  'Who chose which option. A vote is final. Nobody reads this table: counts come from feed_poll (after she voted, as '
  'the creator, or once the poll is closed), the voters from feed_poll_voters (the creator only). Goes with the '
  'voter''s account.';

alter table public.feed_polls enable row level security;
alter table public.feed_poll_options enable row level security;
alter table public.feed_poll_votes enable row level security;
revoke all on public.feed_polls, public.feed_poll_options, public.feed_poll_votes from anon, authenticated;

-- ----------------------------------------------------------------- the lock

-- Whether the poll has a vote (internal).
create or replace function public.feed_poll_has_votes(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.feed_poll_votes v where v.post_id = p_post);
$$;

revoke all on function public.feed_poll_has_votes(uuid) from public, anon, authenticated;

-- Once a vote exists: the question and single/multi stay, the end time may only come earlier (a new one where there was
-- none is earlier than „never“).
create or replace function public.feed_polls_lock()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if public.feed_poll_has_votes(old.post_id)
     and (new.question is distinct from old.question
          or new.multi is distinct from old.multi
          or (new.ends_at is distinct from old.ends_at
              and (new.ends_at is null or (old.ends_at is not null and new.ends_at > old.ends_at)))) then
    raise exception 'feed_poll_locked' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.feed_polls_lock() from public, anon, authenticated;

create trigger feed_polls_lock
  before update on public.feed_polls
  for each row execute function public.feed_polls_lock();

-- Options: no insert, update or delete once a vote exists. A cascade (the post, its poll or the account goes) is not
-- a change of the poll: the trigger is one level down there and lets it pass.
create or replace function public.feed_poll_options_lock()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_post uuid := case when tg_op = 'INSERT' then new.post_id else old.post_id end;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  if public.feed_poll_has_votes(v_post) then
    raise exception 'feed_poll_locked' using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.feed_poll_options_lock() from public, anon, authenticated;

create trigger feed_poll_options_lock
  before insert or update or delete on public.feed_poll_options
  for each row execute function public.feed_poll_options_lock();

-- ----------------------------------------------------------------- the reads

-- Whether a poll has ended: the creator ended it, or its end time has come (the job sets closed_at a little later).
create or replace function public.feed_poll_closed(p public.feed_polls)
returns boolean
language sql
stable
set search_path = public, pg_catalog
as $$
  select p.closed_at is not null or (p.ends_at is not null and p.ends_at <= now());
$$;

revoke all on function public.feed_poll_closed(public.feed_polls) from public, anon, authenticated;

-- The poll of post p_post as the app draws it, for a post the caller may read (null for another kind and for a post she
-- may not read):
--   {question, multi, ends_at, closed (bool), voted (bool), my_options [id], results (bool), voters (count or null),
--    locked (bool, the creator only: a vote exists), options [{id, position, label, book {title, author, cover}, count}]}
-- The counts and `voters` are there only when `results`: she voted, or she is the creator, or the poll is closed (then
-- everybody). Votes of members she has blocked, who blocked her or are banned are not counted (as everywhere in the Feed).
create or replace function public.feed_poll(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.feed_polls;
  v_author uuid;
  v_closed boolean;
  v_voted boolean;
  v_results boolean;
begin
  if v_uid is null or not public.feed_post_visible(p_post) then
    return null;
  end if;
  select * into v_poll from public.feed_polls f where f.post_id = p_post;
  if not found then
    return null;
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;
  v_closed := public.feed_poll_closed(v_poll);
  v_voted := exists (select 1 from public.feed_poll_votes v where v.post_id = p_post and v.voter_id = v_uid);
  v_results := v_voted or v_closed or v_author = v_uid;
  return jsonb_build_object(
    'question', v_poll.question,
    'multi', v_poll.multi,
    'ends_at', v_poll.ends_at,
    'closed', v_closed,
    'voted', v_voted,
    'my_options', coalesce((select jsonb_agg(v.option_id order by o.position)
                              from public.feed_poll_votes v
                              join public.feed_poll_options o on o.id = v.option_id
                             where v.post_id = p_post and v.voter_id = v_uid), '[]'::jsonb),
    'results', v_results,
    'voters', case when v_results
                   then (select count(distinct v.voter_id)::int from public.feed_poll_votes v
                          where v.post_id = p_post
                            and (v.voter_id = v_uid or public.visible_between(v_uid, v.voter_id))) end,
    'locked', case when v_author = v_uid then public.feed_poll_has_votes(p_post) end,
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id,
               'position', o.position,
               'label', o.label,
               'book', case when o.book_title is not null
                            then jsonb_build_object('title', o.book_title, 'author', o.book_author,
                                                    'cover', o.book_cover) end,
               'count', case when v_results
                             then (select count(*)::int from public.feed_poll_votes v
                                    where v.option_id = o.id
                                      and (v.voter_id = v_uid or public.visible_between(v_uid, v.voter_id))) end)
             order by o.position)
        from public.feed_poll_options o
       where o.post_id = p_post), '[]'::jsonb));
end;
$$;

comment on function public.feed_poll(uuid) is
  'The poll of post p_post for the caller: {question, multi, ends_at, closed, voted, my_options [id], results, voters, '
  'locked (the creator only), options [{id, position, label, book {title, author, cover}, count}]}. count and voters '
  'only when results (she voted, she is the creator, or the poll is closed); null for another kind of post and for a '
  'post she may not read.';

revoke all on function public.feed_poll(uuid) from public, anon;
grant execute on function public.feed_poll(uuid) to authenticated;

-- The poll as plain text for the Orga's report and the excerpt: the question and one line per option.
create or replace function public.feed_poll_text(p_post uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select f.question || coalesce(E'\n' || (
           select string_agg('· ' || coalesce(o.label, o.book_title || coalesce(' – ' || o.book_author, '')),
                             E'\n' order by o.position)
             from public.feed_poll_options o where o.post_id = f.post_id), '')
    from public.feed_polls f where f.post_id = p_post;
$$;

revoke all on function public.feed_poll_text(uuid) from public, anon, authenticated;

-- Who chose what: the creator only. [{option_id, voters: [{id, name, avatar_path, updated_at, voted_at}]}] in the
-- options' order, the voters in the order they voted; a member she may not see (block, ban) is left out.
create or replace function public.feed_poll_voters(p_post uuid)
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
  if not exists (select 1 from public.feed_polls f where f.post_id = p_post) or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.feed_posts p where p.id = p_post and p.author_id = v_uid) then
    raise exception 'feed_poll_not_author' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'option_id', o.id,
             'voters', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                        'updated_at', pr.updated_at, 'voted_at', v.created_at)
                      order by v.created_at, v.voter_id)
                 from public.feed_poll_votes v
                 join public.profiles pr on pr.id = v.voter_id
                where v.option_id = o.id
                  and (v.voter_id = v_uid or public.visible_between(v_uid, v.voter_id))), '[]'::jsonb))
           order by o.position)
      from public.feed_poll_options o
     where o.post_id = p_post), '[]'::jsonb);
end;
$$;

comment on function public.feed_poll_voters(uuid) is
  'Who voted for what, for the poll''s creator only: [{option_id, voters [{id, name, avatar_path, updated_at, '
  'voted_at}]}]. Raises feed_post_unavailable, feed_poll_not_author, not_signed_in.';

revoke all on function public.feed_poll_voters(uuid) from public, anon;
grant execute on function public.feed_poll_voters(uuid) to authenticated;

-- ------------------------------------------------------------------ voting

-- She votes: one option on a single-select poll, one or more on a multi-select one, all in one call. Final: no change,
-- no take-back. Only while the poll is open and on a post she may read. Returns the poll as she now sees it.
create or replace function public.vote(p_post uuid, p_option_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.feed_polls;
  v_ids uuid[];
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
  -- One vote at a time per poll: a double tap finds the first and cannot be raced past.
  select * into v_poll from public.feed_polls f where f.post_id = p_post for update;
  if not found or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if public.feed_poll_closed(v_poll) then
    raise exception 'feed_poll_closed' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.feed_poll_votes v where v.post_id = p_post and v.voter_id = v_uid) then
    raise exception 'feed_poll_voted' using errcode = 'check_violation';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(coalesce(p_option_ids, '{}')) x where x is not null;
  if cardinality(v_ids) = 0
     or cardinality(v_ids) <> cardinality(array_remove(coalesce(p_option_ids, '{}'), null))
     or (select count(*) from public.feed_poll_options o where o.post_id = p_post and o.id = any (v_ids)) <> cardinality(v_ids) then
    raise exception 'feed_poll_choice' using errcode = 'check_violation';
  end if;
  if not v_poll.multi and cardinality(v_ids) <> 1 then
    raise exception 'feed_poll_single' using errcode = 'check_violation';
  end if;
  insert into public.feed_poll_votes (option_id, post_id, voter_id)
  select o, p_post, v_uid from unnest(v_ids) o;
  return public.feed_poll(p_post);
end;
$$;

comment on function public.vote(uuid, uuid[]) is
  'The caller votes on the poll of post p_post: exactly one option on a single-select poll, one or more (no repeats) '
  'on a multi-select one. Final. Returns feed_poll(p_post). Raises feed_post_unavailable (missing, not hers to read, '
  'not a poll), feed_poll_closed, feed_poll_voted, feed_poll_choice (none, a repeat, or an option of another poll), '
  'feed_poll_single, feed_not_allowed, feed_author_hidden, not_signed_in.';

revoke all on function public.vote(uuid, uuid[]) from public, anon;
grant execute on function public.vote(uuid, uuid[]) to authenticated;

-- ------------------------------------------------------------ the creator's

-- The creator changes her poll: the question while no vote exists, the end time (null = none) while the poll is open —
-- once a vote exists only earlier. Not the options, not single/multi (delete the poll and ask again). The question
-- counts as an edit of the post („bearbeitet“). Returns feed_poll(p_post).
create or replace function public.edit_poll(p_post uuid, p_question text, p_ends_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_question text := btrim(coalesce(p_question, ''), E' \t\n\r');
  v_poll public.feed_polls;
  v_post public.feed_posts;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_post from public.feed_posts p where p.id = p_post and p.author_id = v_uid and p.kind = 'poll' for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_post.hidden_at is not null then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;
  select * into v_poll from public.feed_polls f where f.post_id = p_post for update;
  if public.feed_poll_closed(v_poll) then
    raise exception 'feed_poll_closed' using errcode = 'check_violation';
  end if;
  if char_length(v_question) not between 1 and 300 then
    raise exception 'feed_poll_question_invalid' using errcode = 'check_violation';
  end if;
  if p_ends_at is not null
     and (p_ends_at <= now() or p_ends_at > v_post.created_at + interval '30 days') then
    raise exception 'feed_poll_end_invalid' using errcode = 'check_violation';
  end if;
  -- feed_polls_lock refuses what the votes forbid (feed_poll_locked).
  update public.feed_polls set question = v_question, ends_at = p_ends_at where post_id = p_post;
  if v_question is distinct from v_poll.question then
    update public.feed_posts set edited_at = now() where id = p_post;
  end if;
  return public.feed_poll(p_post);
end;
$$;

comment on function public.edit_poll(uuid, text, timestamptz) is
  'The creator changes her poll''s question (1–300, only while no vote exists) and end time (null = none; in the '
  'future, at most 30 days after the post; once a vote exists only earlier). Returns feed_poll. Raises '
  'feed_post_unavailable, feed_post_hidden, feed_poll_closed, feed_poll_question_invalid, feed_poll_end_invalid, '
  'feed_poll_locked, not_signed_in.';

revoke all on function public.edit_poll(uuid, text, timestamptz) from public, anon;
grant execute on function public.edit_poll(uuid, text, timestamptz) to authenticated;

-- „Umfrage beendet“ to everyone who voted and, when asked, to the creator. Once per poll (ended_pushed_at); never
-- breaks the closing it belongs to.
create or replace function public.feed_poll_announce(p_post uuid, p_creator_too boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_author uuid;
  v_member uuid;
begin
  update public.feed_polls set ended_pushed_at = now() where post_id = p_post and ended_pushed_at is null;
  if not found then
    return;
  end if;
  begin
    select p.author_id into v_author from public.feed_posts p where p.id = p_post;
    for v_member in select distinct v.voter_id from public.feed_poll_votes v where v.post_id = p_post and v.voter_id <> v_author loop
      perform public.push_enqueue(v_member, 'feed_poll_ended', v_author, null, null, p_post, null);
    end loop;
    if p_creator_too then
      perform public.push_enqueue(v_author, 'feed_poll_ended', v_author, null, null, p_post, null);
    end if;
  exception when others then
    raise warning 'push: poll % end not queued: %', p_post, sqlerrm;
  end;
end;
$$;

revoke all on function public.feed_poll_announce(uuid, boolean) from public, anon, authenticated;

-- The creator ends her poll now: the result shows for everybody, the voters hear of it.
create or replace function public.end_poll(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_poll public.feed_polls;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_posts p where p.id = p_post and p.author_id = v_uid and p.kind = 'poll') then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select * into v_poll from public.feed_polls f where f.post_id = p_post for update;
  if public.feed_poll_closed(v_poll) then
    raise exception 'feed_poll_closed' using errcode = 'check_violation';
  end if;
  update public.feed_polls set closed_at = now() where post_id = p_post;
  perform public.feed_poll_announce(p_post, false);
  return public.feed_poll(p_post);
end;
$$;

comment on function public.end_poll(uuid) is
  'The creator ends her poll now (closed_at = now()): everybody sees the result, the voters get „Umfrage beendet“. '
  'Returns feed_poll. Raises feed_post_unavailable, feed_poll_closed, not_signed_in.';

revoke all on function public.end_poll(uuid) from public, anon;
grant execute on function public.end_poll(uuid) to authenticated;

-- The job: polls whose end time has come get their closed_at (the time they ended) and the push, once. A poll the
-- creator ended is announced by end_poll; a missed one is caught here (ended_pushed_at is still null). Returns how many.
create or replace function public.feed_polls_close()
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row record;
  v_n integer := 0;
begin
  for v_row in
    select f.post_id, f.closed_at is null as by_time
      from public.feed_polls f
     where f.ended_pushed_at is null
       and (f.closed_at is not null or f.ends_at <= now())
     order by f.ends_at nulls last
       for update of f skip locked
  loop
    update public.feed_polls set closed_at = coalesce(closed_at, ends_at) where post_id = v_row.post_id;
    perform public.feed_poll_announce(v_row.post_id, v_row.by_time);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

comment on function public.feed_polls_close() is
  'Closes the polls whose end time has come (closed_at = ends_at) and sends „Umfrage beendet“ to the creator and the '
  'voters, once each (ended_pushed_at). pg_cron job feed-polls-close, every 5 minutes. Returns how many it handled.';

revoke all on function public.feed_polls_close() from public, anon, authenticated;

create extension if not exists pg_cron;

select cron.schedule('feed-polls-close', '*/5 * * * *', $$ select public.feed_polls_close() $$);


-- ------------------------------------------------------------ the post, with its poll

-- As in 20270330120000_feed_photos.sql, plus the poll of a post of kind poll.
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
           'comment_count', public.feed_comment_count(p.id),
           'images', public.feed_post_images(p.id),
           'poll', case when p.kind = 'poll' then public.feed_poll(p.id) end)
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
  'comment_count, images [{path, width, height, kind}], poll (feed_poll for a poll, else null)}. Raises feed_post_unavailable (missing and not visible '
  'read the same).';


-- ------------------------------------------------------------------ her writes

-- As in 20270330120000_feed_photos.sql, plus p_poll: kind poll holds a poll and no body, no photos.
drop function public.create_post(uuid, text, text, text, jsonb);

create function public.create_post(
  p_client_id uuid,
  p_kind text,
  p_visibility text,
  p_body text,
  p_images jsonb default null,
  p_poll jsonb default null)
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
  if p_kind is null or p_kind not in ('text', 'image', 'poll') then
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
  return v_id;
end;
$$;

comment on function public.create_post(uuid, text, text, text, jsonb, jsonb) is
  'The caller posts: kind text (a body of 1–2000 characters, trimmed) or image (1–4 photos p_images '
  '[{path, width, height, kind image|gif}] already uploaded into her folder of feed-media, and an optional caption), '
  'or poll (p_poll {question 1–300, multi, ends_at (5 min to 30 days ahead, or none), options [{label} | {title, author, cover}], '
  '2–6, no two alike}; no body), with visibility all | friends. Idempotent on p_client_id (a retry returns the first post). At most 20 per 24 h. '
  'Returns the post id. Raises feed_not_allowed, feed_author_hidden, feed_client_id_missing, feed_kind_invalid, '
  'feed_visibility_invalid, feed_body_empty, feed_body_too_long, feed_images_invalid (not 1–4 on an image post, any '
  'on a text post), feed_image_invalid (shape, size, name, type, used before), feed_image_missing (not uploaded), '
  'feed_poll_invalid, feed_poll_question_invalid, feed_poll_options_invalid, feed_poll_end_invalid, '
  'feed_rate_limited, not_signed_in.';

revoke all on function public.create_post(uuid, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.create_post(uuid, text, text, text, jsonb, jsonb) to authenticated;

-- As in 20270330120000_feed_photos.sql; a poll has no text to change (edit_poll).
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
  if v_row.kind = 'poll' then
    raise exception 'feed_kind_invalid' using errcode = 'check_violation';
  end if;
  if v_row.hidden_at is not null then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;
  if v_body is null and v_row.kind = 'text' then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;
  if v_body is not distinct from v_row.body then
    return null;
  end if;
  update public.feed_posts set body = v_body where id = p_id returning edited_at into v_row.edited_at;
  return v_row.edited_at;
end;
$$;

comment on function public.edit_post(uuid, text) is
  'The author changes her post''s text (1–2000, trimmed; a photo post''s caption may be emptied); edited_at is set '
  'when it changed. Only her own, not one the Orga hid. Never the photos. Returns edited_at, or null when the text '
  'is the same. A poll has no text: its question is edit_poll''s. Raises feed_post_unavailable, feed_post_hidden, feed_kind_invalid, feed_body_empty, feed_body_too_long, not_signed_in.';


-- ---------------------------------------------------------------- the Orga

-- As in 20270326120000_feed_comments_push.sql; a poll's excerpt is its question and options.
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
    values (v_uid, v_post.author_id, p_reason, v_note, v_post.id, left(coalesce(v_post.body, public.feed_poll_text(v_post.id)), 2000), 'post');
  else
    insert into public.reports (reporter_id, reported_id, reason, note, comment_id, excerpt, item_kind)
    values (v_uid, v_comment.author_id, p_reason, v_note, v_comment.id, left(v_comment.body, 2000), 'comment');
  end if;
end;
$$;

comment on function public.report_feed_item(uuid, uuid, text, text) is
  'The caller reports post p_post or comment p_comment (exactly one) she may read: the reported member is its '
  'author, the text (a poll: the question and the options) goes along as the excerpt. Same reasons and limit (5 per 24 h) as report_member; she cannot '
  'read it back. Raises report_target_invalid, report_post_unavailable, report_comment_unavailable, report_self, '
  'report_reason_invalid, report_note_too_long, report_rate_limited, not_signed_in.';


-- As in 20270330130000_feed_comment_gifs.sql; a poll's text is its question and options.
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
                               'body', coalesce(fp.body, public.feed_poll_text(r.post_id)),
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
  'text when she reported it), body (now; a poll: the question and the options; null once deleted), visibility, created_at, edited_at, hidden, pinned, '
  'deleted, images [{path, width, height, kind}] (read through signed URLs while the report is open)}, '
  'from_comment and comment {id, post_id, excerpt, body (null once deleted), media_url (her GIF at KLIPY), '
  'created_at, edited_at, hidden, deleted} (a report about a friends-only post or a comment under one reaches the '
  'Orga only like this), resolved_at, resolved_by (+ name), reporter {id, name, avatar_path, updated_at} or null (she '
  'deleted her account), reported {id, name, avatar_path, updated_at, banned, reports}. Raises '
  'admin_report_unavailable, admin_only.';


-- ---------------------------------------------------------------- the push

-- As in 20270329120000_mail_trouble.sql; „Umfrage beendet“ (feed_poll_ended) names the poll's creator as its actor and
-- is also for her.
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

comment on function public.push_wanted(uuid, uuid, text, uuid) is
  'Whether p_recipient is to hear of p_kind from p_actor (about post p_post for the feed_* kinds): not herself, '
  'no block, nobody banned, a device, the switch on (no row: the defaults) and, for a Feed kind, the post still '
  'readable for her. The Orga''s orga_mail_* kinds have no actor: they go to an admin (not banned) with a device and '
  'orga_mail on. „Umfrage beendet“ also goes to the poll''s creator (the actor is its creator). Asked when an event is written and again when it is sent.';


-- As in 20270326120000_feed_comments_push.sql, plus `own`: the recipient is the event's actor (the creator hears that
-- her own poll ended).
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
           'own', e.recipient = e.actor,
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
  'recording), wanted (push_wanted asked again), own (the recipient is the actor: the creator of the poll that ended), the actor''s first name, the recipient''s subscriptions. Null when '
  'the event is unknown or already handled.';


-- ------------------------------------------------------------------ the export

-- As in 20270330130000_feed_comment_gifs.sql, plus her polls (question, options, how many chose each: never who) and
-- her votes.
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
               'hidden_by_orga', p.hidden_at is not null,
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
       where v.voter_id = v_uid), '[]'::jsonb)
  );
end;
$$;


comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited; a photo post its photos: kind, path in feed-media and size, never the bytes), her reactions on posts (the emoji, the post''s time and author) and her comments (text, the address of a GIF at KLIPY, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her votes in polls (the post''s time and author, the question, the option she chose and when; a poll of hers its question, options and how many chose each, never who), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';

