-- Custom chapters anywhere in a buddy read (docs/plans/groups.md, D26; migration 20270512120000):
--   supabase test db
--
-- add_buddy_chapter(read, title, before): an admin inserts a chapter at the start, in the middle or at the end; the later ones
-- move one down and the positions stay 1…n with „Das ganze Buch“ last, the titles of the others do not change. What must not
-- move: every member's marker stays on the chapter it was on (so the veil, which reads `position <= marker`, keeps the same
-- chapters open for her), a chapter's comments stay in it, and a removal moves them back the same way. Admins only, also
-- while comments exist; 100 chapters at most; a title is 1–120 characters and required when it is inserted. A report names the
-- chapter by its title, the push delivery carries it, the pill names the chapter her marker stands on.

begin;
select plan(94);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('BUDDYCUSTOM', 'buddy custom chapters tests', 100);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'BUDDYCUSTOM', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values (v_id, 'https://push.example.test/' || v_id, repeat('B', 87), repeat('a', 22));
  return v_id;
end;
$$;

create or replace function tests.connect(p_a uuid, p_b uuid)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (p_a, p_b, 'accepted', now())
  returning id into v_id;
  return (select id from public.conversations where connection_id = v_id);
end;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create or replace function tests.group_of(p_creator uuid, p_title text, p_members uuid[])
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  perform tests.act_as(p_creator);
  v_id := public.create_group(p_title, p_members, gen_random_uuid());
  reset role;
  update public.chat_group_rate_log set created_at = now() - interval '2 days' where actor_id = p_creator;
  return v_id;
end;
$$;

-- The chapter of a read at a position / with a title (the tables are no member's to read).
create or replace function tests.ch(p_read uuid, p_pos integer)
returns uuid language sql security definer as $$
  select id from public.buddy_read_chapters where buddy_read_id = p_read and position = p_pos;
$$;
create or replace function tests.ct(p_read uuid, p_title text)
returns uuid language sql security definer as $$
  select id from public.buddy_read_chapters where buddy_read_id = p_read and title = p_title;
$$;

-- The list as it reads: „Prolog Kapitel 1 … Das ganze Buch“, and whether the positions are 1…n without a gap.
create or replace function tests.titles(p_read uuid)
returns text language sql security definer as $$
  select string_agg(title, ' | ' order by position) from public.buddy_read_chapters where buddy_read_id = p_read;
$$;
create or replace function tests.contiguous(p_read uuid)
returns boolean language sql security definer as $$
  select coalesce(bool_and(position = rn), false) and count(*) filter (where kind = 'end') = 1
         and bool_and((kind = 'end') = (position = max_pos))
    from (select position, kind, row_number() over (order by position) as rn, max(position) over () as max_pos
            from public.buddy_read_chapters where buddy_read_id = p_read) t;
$$;

-- Where each member's marker stands, by the title of that chapter („Clara=Kapitel 2“), and which chapters are open to her by the
-- app's veil rule (position <= marker; „Das ganze Buch“ once she is through the last chapter) — read from the tables, by title.
create or replace function tests.mark_titles(p_read uuid)
returns text language sql security definer as $$
  select coalesce(string_agg(p.name || '=' || coalesce(c.title, '-'), ' ' order by p.name), '')
    from public.buddy_read_marks k
    join public.profiles p on p.id = k.member_id
    left join public.buddy_read_chapters c on c.buddy_read_id = k.buddy_read_id and c.kind = 'chapter' and c.position = k.read_through
   where k.buddy_read_id = p_read;
$$;
create or replace function tests.mark_pos(p_read uuid, p_member uuid)
returns integer language sql security definer as $$
  select read_through::int from public.buddy_read_marks where buddy_read_id = p_read and member_id = p_member;
$$;
create or replace function tests.count_chapters(p_read uuid)
returns integer language sql security definer as $$
  select count(*)::int from public.buddy_read_chapters where buddy_read_id = p_read and kind = 'chapter';
$$;
create or replace function tests.max_pos(p_read uuid)
returns integer language sql security definer as $$
  select max(position)::int from public.buddy_read_chapters where buddy_read_id = p_read;
$$;
create or replace function tests.title_of(p_chapter uuid)
returns text language sql security definer as $$
  select title from public.buddy_read_chapters where id = p_chapter;
$$;
create or replace function tests.open_titles(p_read uuid, p_member uuid)
returns text language sql security definer as $$
  with k as (select coalesce((select read_through from public.buddy_read_marks where buddy_read_id = p_read and member_id = p_member), 0) as m),
       n as (select count(*) filter (where kind = 'chapter') as n from public.buddy_read_chapters where buddy_read_id = p_read)
  select coalesce(string_agg(c.title, ',' order by c.title), '')
    from public.buddy_read_chapters c, k, n
   where c.buddy_read_id = p_read and (case when c.kind = 'chapter' then c.position <= k.m else n.n >= 1 and k.m >= n.n end);
$$;
-- Every comment with the title of the chapter it is in.
create or replace function tests.comments(p_read uuid)
returns text language sql security definer as $$
  select coalesce(string_agg(m.body || '@' || c.title, ' ' order by m.body), '')
    from public.messages m join public.buddy_read_chapters c on c.id = m.chapter_id where c.buddy_read_id = p_read;
$$;

-- The titles the caller is told, in the list's order (∅: none was told).
create or replace function tests.seen_titles(p_read uuid)
returns text language sql as $$
  select string_agg(coalesce(e ->> 'title', '∅'), ' | ' order by (e ->> 'position')::int)
    from jsonb_array_elements(public.buddy_read(p_read) -> 'chapters') e;
$$;
create or replace function tests.age_marks(p_read uuid)
returns void language sql security definer as $$
  update public.buddy_read_marks set updated_at = now() - interval '1 day' where buddy_read_id = p_read;
$$;
create or replace function tests.mark_fresh(p_read uuid, p_member uuid)
returns boolean language sql security definer as $$
  select updated_at > now() - interval '1 hour' from public.buddy_read_marks where buddy_read_id = p_read and member_id = p_member;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida')   as ida \gset
select tests.member('Berit') as berit \gset
select tests.member('Clara') as clara \gset
select tests.member('Dora')  as dora \gset
select tests.member('Fay')   as fay \gset
select tests.member('Olga')  as olga \gset
update public.accounts set role = 'admin' where id = :'olga';

select tests.connect(:'ida', :'berit') \gset
select tests.connect(:'ida', :'clara') \gset
select tests.connect(:'ida', :'dora') \gset
select tests.group_of(:'ida', 'Krimi-Runde', array[:'berit', :'clara', :'dora']::uuid[]) as g \gset

-- ------------------------------------------------------------------ the function

select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'add_buddy_chapter'), 1,
  'one add_buddy_chapter, the old two-argument one is gone');
select ok(has_function_privilege('authenticated', 'public.add_buddy_chapter(uuid, text, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.add_buddy_chapter(uuid, text, uuid)', 'execute'),
  'for a signed-in member, not for a visitor');

-- ------------------------------------------------------------------ a read of five chapters, four markers, two comments

select tests.act_as(:'ida');
select public.create_buddy_read(:'g', '{"title":"Effi Briest"}', gen_random_uuid()) as r \gset
select public.create_buddy_read(:'g', '{"title":"Emma"}', gen_random_uuid()) as rb \gset
select public.set_buddy_chapters(:'r', 'count', 5);
select public.set_buddy_mark(:'r', 3);
select (public.send_message(:'g', 'Ida zu 3', gen_random_uuid(), p_chapter => tests.ch(:'r', 3))).id as m_ida \gset
reset role;
select tests.act_as(:'clara');
select public.set_buddy_mark(:'r', 2);
select (public.send_message(:'g', 'Clara zu 2', gen_random_uuid(), p_chapter => tests.ch(:'r', 2))).id as m_clara \gset
reset role;
select tests.act_as(:'dora');
select public.set_buddy_mark(:'r', 5);
reset role;
-- Berit has no marker: not started.

select tests.mark_titles(:'r') as marks0 \gset
select tests.comments(:'r') as comments0 \gset
select tests.open_titles(:'r', :'clara') as open_clara0 \gset
select tests.open_titles(:'r', :'ida') as open_ida0 \gset
select tests.open_titles(:'r', :'dora') as open_dora0 \gset
select is(:'marks0'::text, 'Clara=Kapitel 2 Dora=Kapitel 5 Ida=Kapitel 3', 'the markers before: Ida 3, Clara 2, Dora 5 (Berit none)');
select is(:'open_dora0'::text, 'Das ganze Buch,Kapitel 1,Kapitel 2,Kapitel 3,Kapitel 4,Kapitel 5', 'Dora is through: every chapter and the whole book are open');

-- ------------------------------------------------------------------ admins only

select tests.act_as(:'berit');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Prolog', %L) $$, :'r', tests.ch(:'r', 1)),
  '23514', 'group_not_admin', 'a member cannot insert a chapter');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Epilog') $$, :'r'),
  '23514', 'group_not_admin', 'nor add one at the end');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Prolog', %L) $$, :'r', tests.ch(:'r', 1)),
  '23514', 'buddy_read_unavailable', 'a stranger is told nothing of the read');
reset role;
select is(tests.titles(:'r'), 'Kapitel 1 | Kapitel 2 | Kapitel 3 | Kapitel 4 | Kapitel 5 | Das ganze Buch', 'and nothing changed');

-- ------------------------------------------------------------------ a title is required, 1–120, trimmed; the chapter is this read's

select tests.act_as(:'ida');
select throws_ok(format($$ select public.add_buddy_chapter(%L, null, %L) $$, :'r', tests.ch(:'r', 1)),
  '23514', 'buddy_chapters_invalid', 'an insert needs a title');
select throws_ok(format($$ select public.add_buddy_chapter(%L, '   ', %L) $$, :'r', tests.ch(:'r', 1)),
  '23514', 'buddy_chapters_invalid', 'not just blanks');
select throws_ok(format($$ select public.add_buddy_chapter(%L, repeat('x', 121), %L) $$, :'r', tests.ch(:'r', 1)),
  '23514', 'buddy_chapters_invalid', 'at most 120 characters');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Prolog', %L) $$, :'r', gen_random_uuid()),
  '23514', 'buddy_chapter_unavailable', 'in front of a chapter that does not exist');
select public.set_buddy_chapters(:'rb', 'count', 3);
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Prolog', %L) $$, :'r', tests.ch(:'rb', 1)),
  '23514', 'buddy_chapter_unavailable', 'nor one of another read');
select is(tests.titles(:'r'), 'Kapitel 1 | Kapitel 2 | Kapitel 3 | Kapitel 4 | Kapitel 5 | Das ganze Buch', 'none of them changed anything');

-- ------------------------------------------------------------------ at the start: „Prolog“ before Kapitel 1, while comments exist

select public.add_buddy_chapter(:'r', '  Prolog ', tests.ch(:'r', 1)) as prolog \gset
select is(tests.titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | Kapitel 3 | Kapitel 4 | Kapitel 5 | Das ganze Buch',
  'Prolog (trimmed) is first; the others keep their names, only their positions moved');
select is(tests.ch(:'r', 1), :'prolog'::uuid, 'it has position 1');
select ok(tests.contiguous(:'r'), 'positions 1…7 without a gap, „Das ganze Buch“ last');
select is(tests.mark_titles(:'r'), :'marks0', 'every marker stands on the chapter it stood on (Ida 3, Clara 2, Dora 5)');
select is(tests.mark_pos(:'r', :'clara'), 3, 'Clara: position 2 → 3');
select is(tests.mark_pos(:'r', :'dora'), 6, 'Dora: position 5 → 6, the last real chapter');
select is(tests.open_titles(:'r', :'dora'), :'open_dora0' || ',Prolog' , 'Dora, through the book: the same chapters open, and the whole book, and Prolog (before her marker)');
select is(tests.open_titles(:'r', :'berit'), '', 'Berit, not started: nothing is open, Prolog is ahead of her');
select is(tests.open_titles(:'r', :'clara'), 'Kapitel 1,Kapitel 2,Prolog', 'Clara: her chapters, and Prolog, which lies before her marker');
select is(tests.comments(:'r'), :'comments0', 'the comments are still in their chapters');
select is(public.buddy_read(:'r') #>> '{chapters,0,title}', 'Prolog', 'the screen lists it first');
select is((select count(*)::int from jsonb_array_elements(public.buddy_read(:'r') -> 'chapters') e where (e ->> 'position')::int = 1 and (e ->> 'count')::int = 0), 1,
  'with no comments, so a veiled count of 0');
reset role;

-- ------------------------------------------------------------------ in the middle: „Zwischenspiel“ after Kapitel 2 (before Kapitel 3)

select tests.open_titles(:'r', :'clara') as open_clara1 \gset
select tests.open_titles(:'r', :'ida') as open_ida1 \gset
select tests.mark_titles(:'r') as marks1 \gset
select tests.act_as(:'ida');
select public.add_buddy_chapter(:'r', 'Zwischenspiel', tests.ct(:'r', 'Kapitel 3')) as zw \gset
select is(tests.titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | Zwischenspiel | Kapitel 3 | Kapitel 4 | Kapitel 5 | Das ganze Buch',
  'Zwischenspiel sits between Kapitel 2 and 3');
select ok(tests.contiguous(:'r'), 'still contiguous');
select is(tests.mark_titles(:'r'), :'marks1', 'the markers stand on the same chapters');
select is(tests.open_titles(:'r', :'clara'), :'open_clara1', 'Clara''s marker is Kapitel 2, just before it: the new chapter is ahead of her, veiled, nothing else changed');
select is(tests.open_titles(:'r', :'ida'), :'open_ida1' || ',Zwischenspiel', 'Ida (Kapitel 3, after it): it lies before her marker, and everything else is as it was');
select is(tests.comments(:'r'), :'comments0', 'the comments are still in their chapters');
select is((public.send_message(:'g', 'Ida im Zwischenspiel', gen_random_uuid(), p_chapter => :'zw')).chapter_id, :'zw'::uuid, 'a comment can be written in it');
reset role;

-- ------------------------------------------------------------------ at the end: „Epilog“ before „Das ganze Buch“

select tests.act_as(:'ida');
select public.add_buddy_chapter(:'r', 'Epilog', tests.ct(:'r', 'Das ganze Buch')) as epilog \gset
select is(tests.titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | Zwischenspiel | Kapitel 3 | Kapitel 4 | Kapitel 5 | Epilog | Das ganze Buch',
  'in front of „Das ganze Buch“ is the end of the list');
select ok(tests.contiguous(:'r'), 'contiguous');
select is(tests.mark_titles(:'r'), :'marks1', 'markers unchanged (an Epilog lies ahead of everybody)');
select is(tests.open_titles(:'r', :'dora'), 'Kapitel 1,Kapitel 2,Kapitel 3,Kapitel 4,Kapitel 5,Prolog,Zwischenspiel',
  'Dora has not read the Epilog yet: it is veiled, and so is the whole book until she has');
select public.add_buddy_chapter(:'r', null) as plain \gset
select is(tests.title_of(:'plain'), 'Kapitel 6',
  'without a title: the next number of the numbered ones, a Prolog is no chapter 1');
select public.remove_buddy_chapter(:'plain');
select public.add_buddy_chapter(:'r', 'Nachwort') as nachwort \gset
select is(tests.titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | Zwischenspiel | Kapitel 3 | Kapitel 4 | Kapitel 5 | Epilog | Nachwort | Das ganze Buch',
  'a title without „before“ is added at the end, before „Das ganze Buch“ (as before)');
select public.remove_buddy_chapter(:'nachwort');
reset role;

-- ------------------------------------------------------------------ removing: the markers move back the same way

select tests.act_as(:'ida');
select throws_ok(format($$ select public.remove_buddy_chapter(%L) $$, :'zw'),
  '23514', 'buddy_chapter_has_comments', 'a custom chapter with comments stays');
select public.remove_buddy_chapter(:'prolog');
select is(tests.titles(:'r'), 'Kapitel 1 | Kapitel 2 | Zwischenspiel | Kapitel 3 | Kapitel 4 | Kapitel 5 | Epilog | Das ganze Buch',
  'an empty Prolog can go');
select ok(tests.contiguous(:'r'), 'contiguous');
select is(tests.mark_titles(:'r'), :'marks1', 'the markers stay on their chapters');
select is(tests.open_titles(:'r', :'clara'), 'Kapitel 1,Kapitel 2', 'Clara reads as she did before the Prolog');
select is(tests.comments(:'r'), 'Clara zu 2@Kapitel 2 Ida im Zwischenspiel@Zwischenspiel Ida zu 3@Kapitel 3', 'the comments are in their chapters (the comment in the Zwischenspiel too)');
reset role;

-- ------------------------------------------------------------------ the labels: the report, the push, the pill

select tests.act_as(:'ida');
select public.add_buddy_chapter(:'r', 'Prolog', tests.ch(:'r', 1)) as prolog2 \gset
reset role;
select tests.act_as(:'berit');
select (public.send_message(:'g', 'Berit im Prolog', gen_random_uuid(), p_chapter => :'prolog2')).id as m_prolog \gset
select (public.send_message(:'g', 'Berit zu Kapitel 2', gen_random_uuid(), p_chapter => tests.ct(:'r', 'Kapitel 2'))).id as m_k2 \gset
reset role;
select is(public.chapter_label(:'prolog2'), 'Prolog', 'a custom title is its own label');
select is(public.chapter_label(tests.ct(:'r', 'Kapitel 2')), 'Kapitel 2', 'Kapitel 2 is still „Kapitel 2“, though it is the third by position');
select is(public.chapter_label(tests.ct(:'r', 'Das ganze Buch')), 'Das ganze Buch', 'and the whole book');
select is(public.chapter_label(:'zw'), 'Zwischenspiel', 'Zwischenspiel too');
select tests.act_as(:'clara');
select lives_ok(format($$ select public.report_chat_message(%L, 'unangemessen') $$, :'m_prolog'), 'Clara reports Berit''s comment in the Prolog');
select lives_ok(format($$ select public.report_chat_message(%L, 'unangemessen') $$, :'m_k2'), 'and the one in Kapitel 2');
reset role;
select is((select excerpt from public.reports where message_id = :'m_prolog'), E'Prolog\nBerit im Prolog', 'the excerpt names the chapter by its title');
select is((select excerpt from public.reports where message_id = :'m_k2'), E'Kapitel 2\nBerit zu Kapitel 2', 'Kapitel 2 by its name, not by its position');

-- the Orga's report knows it is a chapter comment by the message, not by the words
select tests.act_as(:'olga');
select is(public.admin_report((select r.id from public.reports r where r.message_id = :'m_prolog')) #>> '{message,from_buddy_read}', 'true',
  'the Orga''s report says „Prolog“ is a buddy read''s comment, though its excerpt starts with no number');
select is(public.admin_report((select r.id from public.reports r where r.message_id = :'m_prolog')) #>> '{message,excerpt}', E'Prolog\nBerit im Prolog',
  'and the excerpt reads as the member reported it');
reset role;

-- the push: Clara answers Berit in the Prolog
select tests.act_as(:'clara');
select (public.send_message(:'g', 'Antwort im Prolog', gen_random_uuid(), p_chapter => :'prolog2', p_reply_to => :'m_prolog')).id as m_reply \gset
reset role;
select is(public.push_delivery((select id from public.push_events where message_id = :'m_reply')) -> 'chapter',
  jsonb_build_object('buddy_read_id', :'r'::uuid, 'position', 1, 'kind', 'chapter', 'book_title', 'Effi Briest', 'title', 'Prolog'),
  'the push delivery carries the chapter''s title: „Effi Briest · Prolog“');

-- the pill
select tests.act_as(:'clara');
select is((select e ->> 'read_through_title' from jsonb_array_elements(public.group_buddy_reads(:'g')) e where e ->> 'id' = :'r'), 'Kapitel 2',
  'the pill: Clara''s marker stands on „Kapitel 2“, whatever its position');
reset role;
select tests.act_as(:'berit');
select is((select e ->> 'read_through_title' from jsonb_array_elements(public.group_buddy_reads(:'g')) e where e ->> 'id' = :'r'), null,
  'not started: no title');
select is((select (e ->> 'read_through')::int from jsonb_array_elements(public.group_buddy_reads(:'g')) e where e ->> 'id' = :'r'), 0, 'and no marker');
reset role;

-- ------------------------------------------------------------------ the veil by what the screen says

select tests.act_as(:'clara');
select is((public.buddy_read(:'r') ->> 'read_through')::int, 3, 'Clara''s screen: her marker is position 3 now (Prolog, Kapitel 1, Kapitel 2)');
select is((select e ->> 'title' from jsonb_array_elements(public.buddy_read(:'r') -> 'chapters') e where (e ->> 'position')::int = 3), 'Kapitel 2',
  'and position 3 is Kapitel 2');
reset role;

-- ------------------------------------------------------------------ not before a read is divided; the first chapter of an empty read

select tests.act_as(:'ida');
select public.create_buddy_read(:'g', '{"title":"Middlemarch"}', gen_random_uuid()) as rc \gset
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Prolog', %L) $$, :'rc', tests.ch(:'r', 1)),
  '23514', 'buddy_chapter_unavailable', 'a chapter of another read does not place one here');
select public.add_buddy_chapter(:'rc', 'Prolog') as first \gset
select is(tests.titles(:'rc'), 'Prolog | Das ganze Buch', 'an undivided read: the first chapter and „Das ganze Buch“ (as before)');
select ok(tests.contiguous(:'rc'), 'contiguous');
select public.add_buddy_chapter(:'rc', 'Vorwort', :'first');
select is(tests.titles(:'rc'), 'Vorwort | Prolog | Das ganze Buch', 'a second one in front');
reset role;

-- ------------------------------------------------------------------ at most 100 chapters, positions 1…101

select tests.act_as(:'ida');
select public.archive_buddy_read(:'rb');
select public.create_buddy_read(:'g', '{"title":"Ulysses"}', gen_random_uuid()) as rd \gset
select public.set_buddy_chapters(:'rd', 'count', 99);
select public.set_buddy_mark(:'rd', 99);
select public.add_buddy_chapter(:'rd', 'Prolog', tests.ch(:'rd', 1));
select is(tests.count_chapters(:'rd'), 100, 'the hundredth chapter');
select ok(tests.contiguous(:'rd'), 'positions 1…101');
select is(tests.max_pos(:'rd'), 101, '„Das ganze Buch“ is the 101st');
select is(tests.mark_pos(:'rd', :'ida'), 100,
  'Ida''s marker, on the last chapter, moved to 100 with it (the marker''s own range allows it)');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Epilog', %L) $$, :'rd', tests.ch(:'rd', 50)),
  '23514', 'buddy_chapters_invalid', 'a 101st is refused');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Epilog') $$, :'rd'),
  '23514', 'buddy_chapters_invalid', 'also at the end');
reset role;

-- ------------------------------------------------------------------ an archived read takes none; a finished one does

select tests.act_as(:'ida');
select public.finish_buddy_read(:'rc');
select lives_ok(format($$ select public.add_buddy_chapter(%L, 'Nachwort', %L) $$, :'rc', tests.ch(:'rc', 1)), 'a finished read takes a chapter');
select public.archive_buddy_read(:'rc');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Nachwort') $$, :'rc'), '23514', 'buddy_read_archived', 'an archived one is read-only');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Nachwort 2', %L) $$, :'rc', tests.ch(:'rc', 1)), '23514', 'buddy_read_archived', 'also in the middle');
reset role;

-- ------------------------------------------------------------------ the Orga is no group admin

select tests.act_as(:'olga');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Prolog', %L) $$, :'r', tests.ch(:'r', 1)),
  '23514', 'buddy_read_unavailable', 'the Orga, outside the group, has no say in it');
reset role;

-- ------------------------------------------------------------------ the whole list once more

select is(tests.titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | Zwischenspiel | Kapitel 3 | Kapitel 4 | Kapitel 5 | Epilog | Das ganze Buch',
  'the read, as the admin left it');
select is(tests.mark_titles(:'r'), :'marks1', 'and the markers, where they were');

-- ------------------------------------------------------------------ a veiled chapter's custom title never reaches a member's phone

-- Ida renames the chapter Dora stands on, and one behind every marker but hers.
select tests.act_as(:'ida');
select public.rename_buddy_chapter(tests.ct(:'r', 'Kapitel 5'), 'Effis Tod');
select public.rename_buddy_chapter(tests.ct(:'r', 'Kapitel 4'), 'Das Duell');
select is(tests.seen_titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | Zwischenspiel | Kapitel 3 | Das Duell | Effis Tod | Epilog | Das ganze Buch',
  'an admin gets every title: she edits them');
reset role;
select tests.act_as(:'clara');
select is(tests.seen_titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | ∅ | Kapitel 3 | ∅ | ∅ | ∅ | Das ganze Buch',
  'Clara (through Kapitel 2): Prolog and the chapters up to her marker, the division''s own titles and the whole book; no custom title ahead of her (Zwischenspiel, Das Duell, Effis Tod, Epilog)');
select is(public.buddy_read(:'r') #>> '{chapters,6,count}', '0', 'the count and the position of a veiled chapter are still told');
select is(public.buddy_read(:'r') #>> '{chapters,6,position}', '7', 'and its position');
select is(public.buddy_chapter_title(tests.ct(:'r', 'Effis Tod')), 'Effis Tod', 'a chapter she opens anyway gives her its title when she asks');
select is(public.buddy_chapter_title(tests.ct(:'r', 'Das ganze Buch')), 'Das ganze Buch', 'also the whole book');
reset role;
select tests.act_as(:'dora');
select is(tests.seen_titles(:'r'), 'Prolog | Kapitel 1 | Kapitel 2 | Zwischenspiel | Kapitel 3 | Das Duell | Effis Tod | ∅ | Das ganze Buch',
  'Dora (through the renamed chapter, not through the last: the Epilog is ahead of her): hers is told, the Epilog is not; „Das ganze Buch“ is always told');
reset role;
select tests.act_as(:'berit');
select is(tests.seen_titles(:'r'), '∅ | Kapitel 1 | Kapitel 2 | ∅ | Kapitel 3 | ∅ | ∅ | ∅ | Das ganze Buch',
  'Berit (not started): no custom title at all, the numbered ones and the whole book as the row says them');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select public.buddy_chapter_title(%L) $$, tests.ct(:'r', 'Effis Tod')), '23514', 'buddy_chapter_unavailable',
  'a stranger to the group is told no title');
reset role;
select tests.act_as(:'ida');
select throws_ok(format($$ select public.buddy_chapter_title(%L) $$, gen_random_uuid()), '23514', 'buddy_chapter_unavailable', 'nor one of a chapter that is none');
reset role;
select ok(has_function_privilege('authenticated', 'public.buddy_chapter_title(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.buddy_chapter_title(uuid)', 'execute'), 'for a member, not for a visitor');
select tests.act_as(:'clara');
select is((select e ->> 'read_through_title' from jsonb_array_elements(public.group_buddy_reads(:'g')) e where e ->> 'id' = :'r'), 'Kapitel 2',
  'the pill names only the chapter her marker stands on');
reset role;

-- ------------------------------------------------------------------ a number of any length is no number to count on

select tests.act_as(:'ida');
select public.archive_buddy_read(:'rd');
select public.create_buddy_read(:'g', '{"title":"Dubliners"}', gen_random_uuid()) as re \gset
select public.set_buddy_chapters(:'re', 'count', 3);
select public.rename_buddy_chapter(tests.ch(:'re', 3), 'Kapitel 99999999999');
select lives_ok(format($$ select public.add_buddy_chapter(%L) $$, :'re'), 'a chapter renamed „Kapitel 99999999999“ does not break the next append');
select is(tests.titles(:'re'), 'Kapitel 1 | Kapitel 2 | Kapitel 99999999999 | Kapitel 3 | Das ganze Buch',
  'the append counts the numbers a division could have written (up to four digits): the next is „Kapitel 3“');
select public.rename_buddy_chapter(tests.ch(:'re', 4), 'Kapitel 9999');
select public.add_buddy_chapter(:'re') as k10000 \gset
select is(tests.title_of(:'k10000'), 'Kapitel 10000', 'four digits are numbers');

-- the shifted markers are touched, as a removal touches them
select public.set_buddy_mark(:'re', 2);
reset role;
select tests.age_marks(:'re');
select tests.act_as(:'ida');
select public.add_buddy_chapter(:'re', 'Prolog', tests.ch(:'re', 1));
select is(tests.mark_fresh(:'re', :'ida'), true, 'an insert marks the moved markers as changed (updated_at), as a removal does');
reset role;

-- ------------------------------------------------------------------ a title cannot forge a line of the excerpt

select tests.act_as(:'ida');
select public.rename_buddy_chapter(tests.ch(:'re', 1), E'Prolog\n\n  Kapitel 7 ');
reset role;
select is(public.chapter_label(tests.ch(:'re', 1)), 'Prolog Kapitel 7', 'a title''s line breaks and blanks are one blank in the Orga''s excerpt');

select * from finish();
rollback;
