-- Two members share a book when it is the same book (20270311120000_matching_titles.sql):
--   supabase test db
--
-- Typos and spelling variants meet (pg_trgm similarity, only with the same author, or against a
-- title typed without one at a higher bar), the German and the English title meet through the
-- curated book_aliases, and different books do not: the same author's other books, the volumes
-- of a series, two authors. The fixtures live in „Titelstadt“ with made-up members and titles
-- (except where the point is a real German/English pair, which is what the alias list is for).

begin;
select plan(30);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('TITLES', 'matching titles tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'name', p_name, 'invite_code', 'TITLES'), now(), now(), now());
  update public.profiles
     set birth_date = '1990-06-15', city = 'Titelstadt', lat = 54.09, lng = 13.38,
         genres = array['andere'], genre_other = 'Wort von ' || p_name
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Eigenes Buch ' || md5(p_name));
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

create or replace function tests.book(p_id uuid, p_kind text, p_position integer, p_title text, p_author text default null)
returns void language sql as $$
  insert into public.books (profile_id, kind, position, title, author) values (p_id, p_kind, p_position, p_title, p_author)
  on conflict (profile_id, kind, position) do update set title = excluded.title, author = excluded.author;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

-- The kinds of the reasons between a and b, from a's side, as a list.
create or replace function tests.kinds(p_a uuid, p_b uuid)
returns text[] language plpgsql as $$
declare v_kinds text[];
begin
  perform tests.act_as(p_a);
  select coalesce(array_agg(r ->> 'kind' order by i), '{}') into v_kinds
    from jsonb_array_elements(public.shared_with(p_b)) with ordinality t(r, i);
  reset role;
  return v_kinds;
end;
$$;

-- Does a share a book (a „book“ reason) with b?
create or replace function tests.share_book(p_a uuid, p_b uuid)
returns boolean language sql as $$ select 'book' = any(tests.kinds(p_a, p_b)); $$;

grant usage on schema tests to authenticated;

-- ------------------------------------------------------------------ helpers

select is(public.matching_numbers('tribute von panem 2'), '2', 'a volume number is a number');
select is(public.matching_numbers('herr ringe ii'), 'ii', 'so is a Roman numeral');
select is(public.matching_numbers('stolz vorurteil'), '', 'words are not');
select is(public.matching_numbers('kleine frauen band 1'), '1', '„Band 1“ carries a number, the bare title does not');

-- --------------------------------------------------------------- privileges

select ok(not has_table_privilege('authenticated', 'public.book_aliases', 'select'), 'members cannot read the alias list');
select ok(not has_table_privilege('anon', 'public.book_aliases', 'select'), 'nor visitors');
select ok(not has_function_privilege('authenticated', 'public.matching_canon()', 'execute'),
          'members cannot ask for the canonical keys around the gate');
select ok((select relrowsecurity from pg_class where oid = 'public.book_aliases'::regclass), 'the alias list has row level security on');
select ok((select count(*) from public.book_aliases) >= 50, 'the alias list is seeded');

-- The seeded list covers the popular pairs: both titles map to one canonical key.
select is((select count(*)::int
             from (values ('Die Bücherdiebin', 'The Book Thief'), ('Stolz und Vorurteil', 'Pride and Prejudice'),
                          ('Der Name der Rose', 'The Name of the Rose'), ('Der Alchimist', 'The Alchemist'),
                          ('Die Tribute von Panem - Tödliche Spiele', 'The Hunger Games'), ('Der Vorleser', 'The Reader'),
                          ('Der Report der Magd', 'The Handmaid''s Tale'), ('Eine Frage der Chemie', 'Lessons in Chemistry'),
                          ('Normale Menschen', 'Normal People'), ('Die Säulen der Erde', 'The Pillars of the Earth'),
                          ('Sturmhöhe', 'Wuthering Heights'), ('Kleine Frauen', 'Little Women'),
                          ('Der kleine Prinz', 'The Little Prince'), ('Der Marsianer', 'The Martian'),
                          ('Harry Potter und der Stein der Weisen', 'Harry Potter and the Sorcerer''s Stone')) v(de, en)
            where coalesce((select canonical_key from public.book_aliases where alias_key = public.matching_fold(de)), public.matching_fold(de))
                = coalesce((select canonical_key from public.book_aliases where alias_key = public.matching_fold(en)), public.matching_fold(en))),
          15, 'the alias list covers the popular German/English pairs');

-- ------------------------------------------------------------------- typos

-- Each pair: Ana with the right title, the other with a typo; same author unless said.
select tests.member('Ana') as ana \gset
select tests.book(:'ana', 'top', 2, 'Das Glasperlenspiel von Probe', 'Hedda Probe');
select tests.book(:'ana', 'top', 3, 'Nebelreich 1', 'Nora Nebel');
select tests.book(:'ana', 'top', 4, 'Der Wandergarten', 'Karl Garten');
select tests.book(:'ana', 'top', 5, 'Der Schatten der Probe', 'Hedda Probe');
select tests.book(:'ana', 'hate', 1, 'Wintersonnenwende', 'Willi Winter');
select tests.book(:'ana', 'sub', 1, 'Das Haus am See', 'Sina See');
select tests.book(:'ana', 'top', 6, 'Harry Potter', 'J.K. Rowling');

-- a typo, the same author
select tests.member('Bea') as bea \gset
select tests.book(:'bea', 'top', 2, 'Das Glasperlenspiel von Prope', 'Probe, Hedda');
-- a typo, and the author's spelling differs only in order
select tests.member('Cem') as cem \gset
select tests.book(:'cem', 'top', 2, 'Das Glasparlenspiel von Probe', 'hedda probe');
-- a typo, typed without an author
select tests.member('Dot') as dot \gset
select tests.book(:'dot', 'top', 2, 'Das Glasperlenspiel von Prope');
-- the same typo, but another author
select tests.member('Eli') as eli \gset
select tests.book(:'eli', 'top', 2, 'Das Glasperlenspiel von Prode', 'Erika Anders');
-- a short title typed without author, one letter off
select tests.member('Fay') as fay \gset
select tests.book(:'fay', 'top', 2, 'Harry Poter');
-- a typo of a book on her SuB, loved by Gil
select tests.member('Gil') as gil \gset
select tests.book(:'gil', 'top', 2, 'Das Hous am See', 'Sina See');
-- a typo in her dislikes, Ana loves the book
select tests.member('Hui') as hui \gset
select tests.book(:'hui', 'hate', 1, 'Der Wandergaten', 'Karl Garten');

select ok(tests.share_book(:'ana', :'bea'), 'a typo and the same author (written the other way round): one book');
select ok(tests.share_book(:'bea', :'ana'), 'the same from the other side');
select ok(tests.share_book(:'ana', :'cem'), 'a typo of another letter and the author in lower case: one book');
select ok(tests.share_book(:'ana', :'dot'), 'a typo without an author meets the title with one');
select ok(tests.share_book(:'dot', :'ana'), 'and the other way round');
select ok(not tests.share_book(:'ana', :'eli'), 'the same typo with another author is not the same book');
select ok(tests.share_book(:'ana', :'fay'), '„Harry Poter“ meets „Harry Potter“');

-- The reason shows the title as the member typed it.
select tests.act_as(:'ana');
select is((select r ->> 'title' from jsonb_array_elements(public.shared_with(:'bea')) r where r ->> 'kind' = 'book'),
          'Das Glasperlenspiel von Probe', 'the reason says the title in her own spelling (Ana)');
select tests.act_as(:'bea');
select is((select r ->> 'title' from jsonb_array_elements(public.shared_with(:'ana')) r where r ->> 'kind' = 'book'),
          'Das Glasperlenspiel von Prope', 'and in the other''s (Bea)');
reset role;

-- A typo counts in the other book lists too: her favourite on the other's SuB, Gesprächsstoff.
select ok('sub_love' = any(tests.kinds(:'ana', :'gil')), 'a typo of a favourite on the other''s SuB is a sub_love');
select ok('spark' = any(tests.kinds(:'ana', :'hui')), 'a typo in Nicht meins of her favourite is Gesprächsstoff');

-- ------------------------------------------------------------ translations

select tests.member('Ida') as ida \gset
select tests.book(:'ida', 'top', 2, 'Die Bücherdiebin', 'Markus Zusak');
select tests.member('Jan') as jan \gset
select tests.book(:'jan', 'top', 2, 'The Book Thief', 'Markus Zusak');
-- the German title with a typo on top
select tests.member('Kai') as kai \gset
select tests.book(:'kai', 'top', 2, 'Die Bücherdibin', 'Markus Zusak');
-- a title the list has under two English names
select tests.member('Lia') as lia \gset
select tests.book(:'lia', 'top', 2, 'Harry Potter and the Sorcerer''s Stone', 'J. K. Rowling');
select tests.member('Mo') as mo \gset
select tests.book(:'mo', 'top', 2, 'Harry Potter und der Stein der Weisen', 'J.K. Rowling');
select tests.member('Ned') as ned \gset
select tests.book(:'ned', 'top', 2, 'Harry Potter and the Philosopher''s Stone', 'J.K. Rowling');
-- the same author, another book
select tests.member('Oda') as oda \gset
select tests.book(:'oda', 'top', 2, 'Der Joker', 'Markus Zusak');

select ok(tests.share_book(:'ida', :'jan'), '„Die Bücherdiebin“ and „The Book Thief“ are one book');
select ok(tests.share_book(:'jan', :'ida'), 'from the other side too');
select ok(tests.share_book(:'kai', :'jan'), 'a typo on the German title still meets the English one');
select ok(tests.share_book(:'mo', :'ned') and tests.share_book(:'mo', :'lia') and tests.share_book(:'ned', :'lia'),
          'Stein der Weisen, Philosopher''s Stone and Sorcerer''s Stone meet');

-- ---------------------------------------------------------------- non-matches

-- Different books by the same author with similar titles, volumes of one series, two authors.
select tests.member('Pim') as pim \gset
select tests.book(:'pim', 'top', 2, 'Nebelreich 2', 'Nora Nebel');         -- volume 2 of Ana's volume 1
select tests.book(:'pim', 'top', 3, 'Der Wandergarten Band 1', 'Karl Garten');
select tests.book(:'pim', 'top', 4, 'Das Probehaus der Winde', 'Hedda Probe');
select tests.book(:'pim', 'top', 5, 'Das Haus am Meer', 'Sina See');
select tests.book(:'pim', 'top', 6, 'Harry Potter und die Kammer des Schreckens', 'J.K. Rowling');
select tests.member('Quo') as quo \gset
select tests.book(:'quo', 'top', 2, 'Harry Potter und der Gefangene von Askaban', 'J.K. Rowling');
select tests.book(:'quo', 'top', 3, 'Harry Potter und der Halbblutprinz', 'J.K. Rowling');

select is(tests.kinds(:'ana', :'pim'), array['city', 'author', 'author']::text[],
          'the same authors'' other books (volume 2, a „Band 1“, a similar title, another house) are authors, not books (at most two lines of a kind)');
select ok(not tests.share_book(:'ana', :'pim'), 'so Ana and Pim share no book');
select ok(not tests.share_book(:'pim', :'quo'), 'two Harry Potter volumes are two books');
select ok(not tests.share_book(:'quo', :'ana'), 'and Ana''s „Harry Potter“ is no match for the third volume either');
select is(tests.kinds(:'oda', :'ida'), array['city', 'author']::text[],
          'another book by the author of „Die Bücherdiebin“ is no match, just the author');

select * from finish();
rollback;
