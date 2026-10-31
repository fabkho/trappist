CREATE OR REPLACE FUNCTION public.matching_canon()
 RETURNS TABLE(profile_id uuid, kind text, book_position smallint, title text, author text, k text, a text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_catalog'
AS $function$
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
$function$
;
