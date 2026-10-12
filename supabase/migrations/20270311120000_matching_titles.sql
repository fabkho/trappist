-- Two members share a book when it is the same book (test round 4, r6): a typo, a spelling
-- variant, the German and the English title. Until now only titles that fold to the same text
-- met (matching_fold: case, accents, punctuation, articles). Now, on top of that:
--
--   typos       Two titles meet when they are close enough in trigram similarity (pg_trgm), but
--               only when it is plausibly the same book:
--                 * the same author key (matching_author_key) and similarity >= 0.6, or
--                 * one of them has no author (a typed title) and similarity >= 0.75;
--               and never when the numbers in them differ („Die Tribute von Panem 1“ and „… 2“,
--               „Kleine Frauen“ and „Kleine Frauen Band 1“), whatever the similarity.
--               Two different authors never meet this way.
--   translations  book_aliases, a curated list of popular books under their German and English
--               title. Open Library's work keys were tried and rejected (docs/matching/scoring.md,
--               „Same book: typos and translations“): the same work for the two titles in 6 of 20
--               pairs from a pick, 11 of 20 from a dedicated lookup. Alias rows are plain
--               data: add a pair with `insert into book_aliases` when a member's book is missed.
--
-- How it is wired in. Everything in matching_compare() compares the title keys `k` of two
-- members' books (shared favourites, Nicht meins, SuB, the rarity of a title). Instead of
-- touching all of that, matching_sides() now hands out a *canonical* key as `k`: the one every
-- spelling of the same book in the community maps to. matching_canon() computes the mapping once
-- per call from the books of everybody (≈ 1 000 books at ≈ 50 members; measured in
-- docs/matching/scoring.md). So matching_compare(), matching_df(), shared_with() and
-- member_suggestions() stay as they are; the reasons still show the title as each member typed it.
--
-- Not transitive on purpose: a book maps to the spelling most members use among itself, its alias
-- target and its close neighbours, so three different misspellings by three members may not all
-- meet. Fine for a hint that says „Ihr liebt beide …“; a false „same book“ is worse than a missed
-- one. (Also: a title two members typed the same, by different authors, still meets by the title
-- alone as before, unless one of them is mapped to a close spelling of someone else's book.)
-- A title typed without an author takes on the spelling of the book with an author it resembles
-- (the other way round nothing changes), so it cannot bridge two authors.

-- ------------------------------------------------------------ the extension
-- Trigram similarity (`extensions.similarity`). The hosted project does not have it yet; local stacks may.
create extension if not exists pg_trgm with schema extensions;

-- ------------------------------------------------------------ the alias list

create table public.book_aliases (
  alias_key     text primary key check (alias_key <> '' and alias_key = public.matching_fold(alias_key)),
  canonical_key text not null check (canonical_key <> '' and canonical_key = public.matching_fold(canonical_key)),
  check (alias_key <> canonical_key)
);

comment on table public.book_aliases is
  'Curated: a book under another title (German ↔ English), both folded with matching_fold(). Read by '
  'matching_canon() only; members never see it. Add a pair: insert into book_aliases select '
  'matching_fold(''Die Bücherdiebin''), matching_fold(''The Book Thief'').';

alter table public.book_aliases enable row level security;
-- No policy, no grant: the table is read by the security definer function only.
revoke all on public.book_aliases from public, anon, authenticated;

-- A title in another language → the English one, which is the canonical key (one row per title). A series' volumes are
-- listed one by one (the number guard below keeps „… 1“ from meeting „… 2“, not these).
insert into public.book_aliases (alias_key, canonical_key)
select public.matching_fold(de), public.matching_fold(en)
  from (values
    ('Die Bücherdiebin', 'The Book Thief'),
    ('Stolz und Vorurteil', 'Pride and Prejudice'),
    ('Verstand und Gefühl', 'Sense and Sensibility'),
    ('Überredung', 'Persuasion'),
    ('Sturmhöhe', 'Wuthering Heights'),
    ('Kleine Frauen', 'Little Women'),
    ('Schuld und Sühne', 'Crime and Punishment'),
    ('Krieg und Frieden', 'War and Peace'),
    ('Die Brüder Karamasow', 'The Brothers Karamazov'),
    ('Der Graf von Monte Christo', 'The Count of Monte Cristo'),
    ('Die drei Musketiere', 'The Three Musketeers'),
    ('Die Verwandlung', 'The Metamorphosis'),
    ('Der Prozess', 'The Trial'),
    ('Das Schloss', 'The Castle'),
    ('Das Bildnis des Dorian Gray', 'The Picture of Dorian Gray'),
    ('Der große Gatsby', 'The Great Gatsby'),
    ('Der Fänger im Roggen', 'The Catcher in the Rye'),
    ('Farm der Tiere', 'Animal Farm'),
    ('Schöne neue Welt', 'Brave New World'),
    ('Der alte Mann und das Meer', 'The Old Man and the Sea'),
    ('Früchte des Zorns', 'The Grapes of Wrath'),
    ('Wer die Nachtigall stört', 'To Kill a Mockingbird'),
    ('Die Schatzinsel', 'Treasure Island'),
    ('Alice im Wunderland', 'Alice''s Adventures in Wonderland'),
    ('Eine Weihnachtsgeschichte', 'A Christmas Carol'),
    ('Große Erwartungen', 'Great Expectations'),
    ('Eine Geschichte aus zwei Städten', 'A Tale of Two Cities'),
    ('Der geheime Garten', 'The Secret Garden'),
    ('Anne auf Green Gables', 'Anne of Green Gables'),
    ('Pippi Langstrumpf', 'Pippi Longstocking'),
    ('Die unendliche Geschichte', 'The Neverending Story'),
    ('Der kleine Prinz', 'The Little Prince'),
    ('Mord im Orient-Express', 'Murder on the Orient Express'),
    ('Und dann gabs keines mehr', 'And Then There Were None'),
    ('Im Westen nichts Neues', 'All Quiet on the Western Front'),
    ('Der Zauberberg', 'The Magic Mountain'),
    ('Die Blechtrommel', 'The Tin Drum'),
    ('Das Parfum', 'Perfume: The Story of a Murderer'),
    ('Der Vorleser', 'The Reader'),
    ('Der Name der Rose', 'The Name of the Rose'),
    ('Der Herr der Ringe: Die Gefährten', 'The Fellowship of the Ring'),
    ('Der Herr der Ringe: Die zwei Türme', 'The Two Towers'),
    ('Der Herr der Ringe: Die Rückkehr des Königs', 'The Return of the King'),
    ('Der Alchimist', 'The Alchemist'),
    ('Der Report der Magd', 'The Handmaid''s Tale'),
    ('Die Zeuginnen', 'The Testaments'),
    ('Der Distelfink', 'The Goldfinch'),
    ('Eine Frage der Chemie', 'Lessons in Chemistry'),
    ('Normale Menschen', 'Normal People'),
    ('Gespräche mit Freunden', 'Conversations with Friends'),
    ('Die Säulen der Erde', 'The Pillars of the Earth'),
    ('Die Tore der Welt', 'World Without End'),
    ('Der Marsianer', 'The Martian'),
    ('Die Tribute von Panem: Tödliche Spiele', 'The Hunger Games'),
    ('Die Tribute von Panem: Gefährliche Liebe', 'Catching Fire'),
    ('Die Tribute von Panem: Flammender Zorn', 'Mockingjay'),
    ('Harry Potter und der Stein der Weisen', 'Harry Potter and the Philosopher''s Stone'),
    -- the American title of the English one
    ('Harry Potter and the Sorcerer''s Stone', 'Harry Potter and the Philosopher''s Stone'),
    ('Harry Potter und die Kammer des Schreckens', 'Harry Potter and the Chamber of Secrets'),
    ('Harry Potter und der Gefangene von Askaban', 'Harry Potter and the Prisoner of Azkaban'),
    ('Harry Potter und der Feuerkelch', 'Harry Potter and the Goblet of Fire'),
    ('Harry Potter und der Orden des Phönix', 'Harry Potter and the Order of the Phoenix'),
    ('Harry Potter und der Halbblutprinz', 'Harry Potter and the Half-Blood Prince'),
    ('Harry Potter und die Heiligtümer des Todes', 'Harry Potter and the Deathly Hallows'),
    ('Das Schicksal ist ein mieser Verräter', 'The Fault in Our Stars'),
    ('Sakrileg', 'The Da Vinci Code'),
    ('Tintenherz', 'Inkheart'),
    ('Ein ganzes halbes Jahr', 'Me Before You'),
    ('Das Lied der Krähen', 'Six of Crows'),
    ('Die Mitternachtsbibliothek', 'The Midnight Library'),
    ('Der Schatten des Windes', 'The Shadow of the Wind'),
    ('Das Haus der Geister', 'The House of the Spirits'),
    ('Hundert Jahre Einsamkeit', 'One Hundred Years of Solitude'),
    ('Die Liebe in den Zeiten der Cholera', 'Love in the Time of Cholera'),
    ('Schiffbruch mit Tiger', 'Life of Pi'),
    ('Ein Mann namens Ove', 'A Man Called Ove'),
    ('Der Gesang der Flusskrebse', 'Where the Crawdads Sing'),
    ('Alles, was wir geben mussten', 'Never Let Me Go'),
    ('Der Ruf der Wildnis', 'The Call of the Wild'),
    ('Das Dschungelbuch', 'The Jungle Book'),
    ('Die Wahrheit über den Fall Harry Quebert', 'The Truth About the Harry Quebert Affair'),
    ('Kleine Feuer überall', 'Little Fires Everywhere'),
    ('Der Hundertjährige, der aus dem Fenster stieg und verschwand',
     'The Hundred-Year-Old Man Who Climbed Out the Window and Disappeared')
  ) as t(de, en)
 where public.matching_fold(de) <> public.matching_fold(en)   -- „Der Hobbit“ is „The Hobbit“ already
on conflict do nothing;

-- ----------------------------------------------------------------- helpers

-- The numbers in a folded title: digits and Roman numerals II–IX, sorted, as one text.
-- Two titles that differ in them are different books (volume 1 and 2 of a series).
create or replace function public.matching_numbers(p_key text)
returns text
language sql
immutable
parallel safe
set search_path = public, pg_catalog
as $$
  select coalesce(string_agg(t, ' ' order by t), '')
    from regexp_split_to_table(coalesce(p_key, ''), ' ') t
   where t ~ '^([0-9]+|ii|iii|iv|vi|vii|viii|ix)$';
$$;

-- Every book of every complete profile with its canonical title key (all spellings of one book in the
-- community map to it; see the top of this file) and its author key. Two steps:
--   1. a book with an author: the spelling most members use among the book itself, its alias
--      target and its close neighbours of the same author (the smallest key on a tie), so the
--      right spelling wins over its typos. Titles without an author do the same among themselves.
--   2. a title without an author takes on the canonical key of the book with an author it is
--      closest to (the same title first), if there is one. The other way round nothing happens:
--      a title typed without an author cannot bridge two authors.
create or replace function public.matching_canon()
returns table (profile_id uuid, kind text, book_position smallint, title text, author text, k text, a text)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog
as $$
  with shelf as (
    select b.profile_id, b.kind, b.position, b.title, b.author, public.matching_fold(b.title) as k,
           public.matching_author_key(b.author) as a
      from public.books b
      join public.profiles pr on pr.id = b.profile_id and pr.completed_at is not null
  ),
  base as (
    select p.k, p.a, coalesce(al.canonical_key, p.k) as k1, public.matching_numbers(p.k) as nums, p.n,
           sum(p.n) over (partition by p.k) as nk,         -- members who typed this title
           left(p.k, 3) as head, right(p.k, 3) as tail
      from (select sh.k, sh.a, count(distinct sh.profile_id) as n from shelf sh group by 1, 2) p
      left join public.book_aliases al on al.alias_key = p.k
     where p.k <> ''
  ),
  -- "Close": the same numbers in the title and a trigram similarity of at least 0.6 (same author)
  -- or 0.75 (no author on this side). Written inline, not as a function: one with its own
  -- search_path costs more than the comparison. The titles of members without an author are
  -- compared with the rest only when they start or end alike (a typo is in one place; two titles
  -- that share neither their first nor their last three letters are not one mistyped): that keeps
  -- the number of similarity calls small.
  loose as (
    select p.k, p.a, q.k as k2, q.a as a2, q.k1, q.nk
      from base p join base q on p.a is null and q.k <> p.k and q.nums = p.nums and q.head = p.head
     where extensions.similarity(p.k, q.k) >= 0.75
    union
    select p.k, p.a, q.k as k2, q.a as a2, q.k1, q.nk
      from base p join base q on p.a is null and q.k <> p.k and q.nums = p.nums and q.tail = p.tail
     where extensions.similarity(p.k, q.k) >= 0.75
  ),
  edges as (
    -- itself, and every book that is the same one after the aliases
    select p.k, p.a, q.k1, q.nk from base p join base q on q.k1 = p.k1
    union
    -- the same author, a close title
    select p.k, p.a, q.k1, q.nk from base p join base q on q.a = p.a and q.k <> p.k and q.nums = p.nums
                                                        and extensions.similarity(p.k, q.k) >= 0.6
    union
    -- two titles without an author, a closer one
    select l.k, l.a, l.k1, l.nk from loose l where l.a2 is null
  ),
  step1 as (
    select e.k, e.a, (array_agg(e.k1 order by e.nk desc, e.k1))[1] as canon
      from edges e group by e.k, e.a
  ),
  -- a title without an author: the book with an author it is closest to (the same title first)
  step2 as (
    select distinct on (c.k) c.k, t.canon
      from (select l.k, l.k2 as tk, l.a2 as ta from loose l where l.a2 is not null
             union
            select s.k, s.k, b.a from step1 s join base b on b.k = s.k and b.a is not null where s.a is null) c
      join step1 t on t.k = c.tk and t.a = c.ta
      join base bt on bt.k = t.k and bt.a is not distinct from t.a
     where c.ta is not null
     order by c.k, (c.tk = c.k) desc, extensions.similarity(c.k, c.tk) desc, bt.nk desc, t.canon
  )
  , canon as (
    select s.k, s.a, s.canon from step1 s where s.a is not null
    union all
    select s.k, s.a, coalesce(x.canon, s.canon) from step1 s left join step2 x on x.k = s.k where s.a is null
  )
  -- every book once, with its canonical key (a title that folds to nothing keeps ''), and its author key
  select sh.profile_id, sh.kind, sh.position, sh.title, sh.author, coalesce(c.canon, sh.k), sh.a
    from shelf sh
    left join canon c on c.k = sh.k and coalesce(c.a, '') = coalesce(sh.a, '');
$$;

revoke all on function public.matching_canon() from public, anon, authenticated;

-- ------------------------------------------------------------ matching_sides

-- As in 20270309130000_matching_volumes.sql, except that the title key `k` of the three book
-- lists is the canonical one (a join on matching_canon(); a book it does not know keeps its
-- own folded title).
create or replace function public.matching_sides()
returns setof public.matching_side
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with bk as materialized (select * from public.matching_canon())
  select p.id, p.city, p.lat, p.lng,
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title, 'author', b.author, 'a', b.a)
                                    order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'top'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title) order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'hate'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title) order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'sub'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'volume', w.volume)
                                    order by w.starts_on desc, w.title)
                     from public.profile_weekends pw join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '[]'),
         public.matching_keys(p.genres, p.genre_other), p.genre_other,
         public.matching_keys(p.hobbies, p.hobby_other), p.hobby_other,
         public.matching_keys(p.drinks, p.drink_other), p.drink_other,
         coalesce((select jsonb_agg(jsonb_build_object('k', public.matching_fold(t), 'title', t) order by o)
                     from unnest(p.top_screens) with ordinality s(t, o)), '[]'),
         coalesce(p.emojis, '{}'),
         p.reading_language
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.completed_at is not null
     and a.banned_at is null
     and not a.hidden;
$$;
