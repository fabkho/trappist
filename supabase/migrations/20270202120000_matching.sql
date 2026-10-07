-- What two members share: „Was euch verbindet“ and „Vielleicht passt ihr
-- zusammen“ (docs/matching/decision.md, scoring.md; layout C).
--
-- Nothing new is stored about what members like. Two functions read the public
-- profile fields both may already see and compute on request (≈50 members,
-- ≈1 200 pairs; one call compares the caller with everybody in a few ms):
--
--   shared_with(id)        the reasons between the caller and one member she
--                          can see, as data, strongest first: at most four,
--                          plus at most one „Gesprächsstoff“ at the end.
--                          app/copy/matching.ts turns them into sentences.
--   member_suggestions()   her top six: member id and the same reasons.
--
-- No number ever leaves the database: the score only orders the suggestions.
--
-- What counts (scoring.md, weights as in score.mjs): a field counts only when
-- both filled it in (empty is unknown, not different). Top 3 (w 5: the same
-- book, the same author with another book, her favourite on the other's SuB),
-- weekends (3), genres (3, rare ones weigh more), Nicht meins (2), SuB-Leichen
-- (1.5), Serien & Filme (1.5), distance (1.5), hobbies (1.25), Lesesprache
-- (1), drinks (0.5), emojis (0.5); score = (Σ w·s + 4·0.18) / (Σ w + 4).
-- Owner's answers (2026-10-06): **no age** in the score at all; titles are
-- folded (case, punctuation, articles, umlauts) and the **author is the bridge
-- across languages** („Stolz und Vorurteil“ and „Pride and Prejudice“ meet as
-- „Ihr mögt beide Jane Austen“, a weaker reason than the same book).
--
-- Reason kinds, roughly strongest first (all from the caller's side; titles in her own
-- spelling). A shared book always leads, then weekends:
--
--   book      {title, author}       you both love it (Top 3)
--   weekend   {titles}              you were both at these weekends (newest first)
--   dislike   {title}               neither could stand it (Nicht meins)
--   sub       {title}               it lies unread on both SuBs
--   city      {city}                same city
--   author    {name}                you both love a book by her/him (different books)
--   near      {km}                  under 60 km apart, rounded to 5 km (never finer)
--   sub_love  {title, loves}        one loves it, it is on the other's SuB
--                                   (loves: 'her' = her favourite, on your SuB)
--   genre     {keys, other}         genres you both read (other: the own word for andere)
--   screen    {title}               Serien & Filme
--   hobby     {keys, other}
--   language  {language}            both read in en / mixed (never for de)
--   drink     {keys, other}
--   emoji     {emojis}
--   spark     {title, loves}        Gesprächsstoff: one loves what the other
--                                   could not stand; never counts, at most one
--
-- Privacy: only fields both may see through the profile gate; never birth date
-- or age, Instagram/Goodreads, phone, Orga data or reports. Only between two
-- members who can see each other (member_visible), never about the host (she is
-- at every weekend and would fit everyone), the hidden admin, a banned or
-- blocked member, an unfinished profile.
--
-- Suggestions leave out, besides that: anybody she is connected with or has an
-- open request with either way (as connection_state() sees it), anybody she
-- declined herself, and anybody who switched off „In Vorschlägen erscheinen“
-- (accounts.in_suggestions). A member who switched it off still gets her own
-- suggestions and still sees reasons on sheets: they are made of what both can
-- see anyway. A decline stays hidden: the member who asked sees the member who
-- declined like any member she asked (not suggested, as long as she has not
-- withdrawn it).

-- ------------------------------------------------------------- the opt-out

alter table public.accounts
  add column in_suggestions boolean not null default true;

comment on column public.accounts.in_suggestions is
  '„In Vorschlägen erscheinen“ (Einstellungen): false = she is in nobody''s member_suggestions(). On by '
  'default. Private like the rest of accounts; written only by set_in_suggestions().';

-- No grant covers the column (`grant update (role)` stays the only one): she
-- reads it on her own row, and writes it through the function.

create or replace function public.set_in_suggestions(p_on boolean)
returns boolean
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
  if p_on is null then
    raise exception 'in_suggestions_required' using errcode = 'check_violation';
  end if;
  update public.accounts set in_suggestions = p_on where id = v_uid;
  if not found then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  return p_on;
end;
$$;

comment on function public.set_in_suggestions(boolean) is
  'Switches „In Vorschlägen erscheinen“ for the caller: true = others may be suggested her, false = nobody '
  'is. Returns the flag as stored. Raises not_signed_in, in_suggestions_required.';

revoke all on function public.set_in_suggestions(boolean) from public, anon;
grant execute on function public.set_in_suggestions(boolean) to authenticated;

-- ---------------------------------------------------------------- helpers

-- A title as two members might type it: case, accents and umlauts (NFKD, marks
-- dropped; ß → ss), punctuation, articles, and „und“ / „and“ / „&“. "Die Stille
-- des Waldes!" and "stille des Waldes" meet; so do "Krähen" and "Krahen", and
-- "Pride & Prejudice" and "Pride and Prejudice".
create or replace function public.matching_fold(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = public, pg_catalog
as $$
  select btrim(regexp_replace(
           regexp_replace(
             regexp_replace(
               replace(regexp_replace(normalize(lower(coalesce(p_text, '')), NFKD), '[\u0300-\u036f]', '', 'g'),
                       'ß', 'ss'),
               '[^[:alnum:]]+', ' ', 'g'),
             '\m(der|die|das|the|a|an|ein|eine|und|and)\M', ' ', 'g'),
           '\s+', ' ', 'g'));
$$;

comment on function public.matching_fold(text) is
  'A title or name folded for comparing (case, accents/umlauts, ß, punctuation, articles der/die/das/the/a/an/'
  'ein/eine, und/and/&). Matching only.';

-- An author as a set of words, so "Austen, Jane" meets "Jane Austen".
create or replace function public.matching_author_key(p_author text)
returns text
language sql
immutable
parallel safe
set search_path = public, pg_catalog
as $$
  select nullif(array_to_string(array(
           select w from unnest(string_to_array(public.matching_fold(p_author), ' ')) w
            where w <> '' order by w), ' '), '');
$$;

-- Rarity of something `df` of `n` members have: ln(n/df) / ln(n/2), floored at
-- 0.15 — 1 when only two have it, ~0.4 when a fifth of everyone has it.
create or replace function public.matching_rarity(p_df jsonb, p_n integer, p_key text)
returns double precision
language sql
immutable
parallel safe
set search_path = public, pg_catalog
as $$
  select case when p_n <= 2 then 1.0
              else greatest(0.15, ln(p_n::double precision / greatest(2, coalesce((p_df ->> p_key)::integer, 2)))
                                  / ln(p_n / 2.0)) end;
$$;

-- Dice overlap of two key lists; with a prefix each key weighs 0.4 + rarity.
create or replace function public.matching_dice(a text[], b text[], p_prefix text, p_df jsonb, p_n integer)
returns double precision
language sql
immutable
parallel safe
set search_path = public, pg_catalog
as $$
  with w as (
    select k, x, case when p_prefix is null then 1.0
                      else 0.4 + public.matching_rarity(p_df, p_n, p_prefix || k) end as w
      from (select k, 'a' as x from unnest(a) k union all select k, 'b' from unnest(b) k) t
  )
  select coalesce(2 * (select sum(w) from w where x = 'a' and k = any(b))
                  / nullif((select sum(w) from w), 0), 0);
$$;

-- The keys of a genre / hobby / drink list, "andere" as her own word, so two
-- "andere" only meet on the same word.
create or replace function public.matching_keys(p_keys text[], p_other text)
returns text[]
language sql
immutable
parallel safe
set search_path = public, pg_catalog
as $$
  select coalesce(array_agg(case when k = 'andere' then 'andere:' || public.matching_fold(p_other) else k end
                            order by o), '{}')
    from unnest(p_keys) with ordinality u(k, o);
$$;

-- --------------------------------------------------------------- one side

-- Everything matching reads of one member, folded once. Lists of books and
-- screens are [{k, title, …}], k the folded title.
create type public.matching_side as (
  id          uuid,
  city        text,
  lat         double precision,
  lng         double precision,
  top         jsonb,   -- [{k, title, author, a}], a = author key
  hate        jsonb,   -- [{k, title}]
  sub         jsonb,   -- [{k, title}]
  weekends    jsonb,   -- [{id, title}], newest first
  genres      text[],  -- keys, andere:<word>
  genre_other text,
  hobbies     text[],
  hobby_other text,
  drinks      text[],
  drink_other text,
  screens     jsonb,   -- [{k, title}]
  emojis      text[],
  language    text
);

-- Every member who may take part at all: complete, not banned, not hidden.
-- Never callable by members (it reads around the gate); the two functions
-- below decide whom the caller may hear about.
create or replace function public.matching_sides()
returns setof public.matching_side
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.city, p.lat, p.lng,
         coalesce((select jsonb_agg(jsonb_build_object('k', public.matching_fold(b.title), 'title', b.title,
                                                       'author', b.author,
                                                       'a', public.matching_author_key(b.author))
                                    order by b.position)
                     from public.books b where b.profile_id = p.id and b.kind = 'top'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', public.matching_fold(b.title), 'title', b.title)
                                    order by b.position)
                     from public.books b where b.profile_id = p.id and b.kind = 'hate'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', public.matching_fold(b.title), 'title', b.title)
                                    order by b.position)
                     from public.books b where b.profile_id = p.id and b.kind = 'sub'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title)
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

revoke all on function public.matching_sides() from public, anon, authenticated;

-- How many members have each genre, hobby, Top-3 title and weekend (rarity).
create or replace function public.matching_df(p_sides public.matching_side[])
returns jsonb
language sql
immutable
set search_path = public, pg_catalog
as $$
  select coalesce(jsonb_object_agg(k, n), '{}')
    from (
      select k, count(distinct id) as n
        from (
          select s.id, 'g:' || g as k from unnest(p_sides) s, unnest(s.genres) g
          union all
          select s.id, 'h:' || h from unnest(p_sides) s, unnest(s.hobbies) h
          union all
          select s.id, 'b:' || (b ->> 'k') from unnest(p_sides) s, jsonb_array_elements(s.top) b
          union all
          select s.id, 'w:' || (w ->> 'id') from unnest(p_sides) s, jsonb_array_elements(s.weekends) w
        ) t
       group by k
    ) c;
$$;

revoke all on function public.matching_df(public.matching_side[]) from public, anon, authenticated;

-- ------------------------------------------------------------ the comparison

-- `me` against `o`, from my side: the score (0..1, never shown) and the
-- reasons, strongest first, at most four plus at most one spark. Symmetric in
-- score; the reasons are too, except the titles' spelling and the direction of
-- sub_love / spark.
create or replace function public.matching_compare(
  me public.matching_side, o public.matching_side, p_df jsonb, p_n integer)
returns table (score double precision, reasons jsonb)
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v_sum_ws double precision := 0;
  v_sum_w  double precision := 0;
  v_said   jsonb := '[]';   -- [{s: strength, r: reason}] in the order said
  v_spark  jsonb;
  v_e      double precision := 0;
  v_shared text[];
  v_n      integer;
  v_s      double precision;
  v_km     double precision;
  v_keys   text[];
  r        record;
begin
  -- Top 3 (one is required, so both always have one).
  if jsonb_array_length(me.top) > 0 and jsonb_array_length(o.top) > 0 then
    v_shared := array(select distinct x ->> 'k' from jsonb_array_elements(me.top) x
                       where x ->> 'k' <> ''
                         and exists (select 1 from jsonb_array_elements(o.top) y where y ->> 'k' = x ->> 'k'));
    for r in
      select * from (
      select distinct on (x ->> 'k') x ->> 'title' as title,
             coalesce(x ->> 'author', (select y ->> 'author' from jsonb_array_elements(o.top) y
                                        where y ->> 'k' = x ->> 'k' and y ->> 'author' is not null limit 1)) as author,
             public.matching_rarity(p_df, p_n, 'b:' || (x ->> 'k')) as rarity, i
        from jsonb_array_elements(me.top) with ordinality m(x, i)
       where x ->> 'k' = any(v_shared)
       order by x ->> 'k', i) d order by d.i
    loop
      v_e := v_e + 0.6 + 0.4 * r.rarity;
      v_said := v_said || jsonb_build_object('s', 2.3 + 0.2 * r.rarity,
                  'r', jsonb_build_object('kind', 'book', 'title', r.title, 'author', r.author));
    end loop;

    -- The same author with other books: the bridge across languages. Not for
    -- an author whose book they already share.
    for r in
      select distinct on (x ->> 'a') x ->> 'author' as name
        from jsonb_array_elements(me.top) with ordinality m(x, i)
       where x ->> 'a' is not null
         and x ->> 'k' <> all(v_shared)
         and exists (select 1 from jsonb_array_elements(o.top) y
                      where y ->> 'a' = x ->> 'a' and y ->> 'k' <> all(v_shared))
         and not exists (select 1 from jsonb_array_elements(me.top || o.top) z
                          where z ->> 'a' = x ->> 'a' and z ->> 'k' = any(v_shared))
       order by x ->> 'a', i
    loop
      v_e := v_e + 0.35;
      v_said := v_said || jsonb_build_object('s', 0.85, 'r', jsonb_build_object('kind', 'author', 'name', r.name));
    end loop;

    -- Her favourite lies on my SuB (loves: her), mine on hers (loves: you).
    for r in
      select z ->> 'title' as title, 'her' as loves, i
        from jsonb_array_elements(o.top) with ordinality t(y, i)
        join lateral (select z from jsonb_array_elements(me.sub) z where z ->> 'k' = y ->> 'k' limit 1) s on true
       where y ->> 'k' <> ''
      union all
      select x ->> 'title', 'you', 10 + i from jsonb_array_elements(me.top) with ordinality t(x, i)
       where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.sub) z where z ->> 'k' = x ->> 'k')
      order by 3
    loop
      v_e := v_e + 0.25;
      v_said := v_said || jsonb_build_object('s', 0.5,
                  'r', jsonb_build_object('kind', 'sub_love', 'title', r.title, 'loves', r.loves));
    end loop;

    v_sum_ws := v_sum_ws + 5 * (1 - exp(-1.4 * v_e));
    v_sum_w := v_sum_w + 5;

    -- Gesprächsstoff: one loves what the other could not stand. No points.
    select jsonb_build_object('kind', 'spark', 'title', t.title, 'loves', t.loves) into v_spark
      from (
        select z ->> 'title' as title, 'her' as loves, i
          from jsonb_array_elements(o.top) with ordinality t(y, i)
          join lateral (select z from jsonb_array_elements(me.hate) z where z ->> 'k' = y ->> 'k' limit 1) s on true
         where y ->> 'k' <> ''
        union all
        select x ->> 'title', 'you', 10 + i from jsonb_array_elements(me.top) with ordinality t(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.hate) z where z ->> 'k' = x ->> 'k')
      ) t
     order by t.i
     limit 1;
  end if;

  -- Weekends: none 0, one 0.8, two or more 1.
  if jsonb_array_length(me.weekends) > 0 and jsonb_array_length(o.weekends) > 0 then
    select array_agg(x ->> 'title' order by i), count(*) into v_shared, v_n
      from jsonb_array_elements(me.weekends) with ordinality m(x, i)
     where exists (select 1 from jsonb_array_elements(o.weekends) y where y ->> 'id' = x ->> 'id');
    v_sum_ws := v_sum_ws + 3 * case when v_n = 0 then 0 when v_n = 1 then 0.8 else 1 end;
    v_sum_w := v_sum_w + 3;
    if v_n > 0 then
      v_said := v_said || jsonb_build_object('s', least(2.2, 1.6 + 0.3 * v_n),
                  'r', jsonb_build_object('kind', 'weekend', 'titles', to_jsonb(v_shared)));
    end if;
  end if;

  -- Genres (required): rarity-weighted Dice.
  if cardinality(me.genres) > 0 and cardinality(o.genres) > 0 then
    v_sum_ws := v_sum_ws + 3 * public.matching_dice(me.genres, o.genres, 'g:', p_df, p_n);
    v_sum_w := v_sum_w + 3;
    v_keys := array(select g from unnest(me.genres) with ordinality u(g, i) where g = any(o.genres) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object(
        's', 0.4 + 0.4 * (select max(public.matching_rarity(p_df, p_n, 'g:' || g)) from unnest(v_keys) g),
        'r', jsonb_build_object('kind', 'genre',
               'keys', to_jsonb(array(select case when g like 'andere:%' then 'andere' else g end from unnest(v_keys) g)),
               'other', case when exists (select 1 from unnest(v_keys) g where g like 'andere:%') then me.genre_other end));
    end if;
  end if;

  -- Nicht meins, SuB-Leichen, Serien & Filme: shared titles, saturated.
  if jsonb_array_length(me.hate) > 0 and jsonb_array_length(o.hate) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.hate) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.hate) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 1.1, 'r', jsonb_build_object('kind', 'dislike', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 2 * (1 - exp(-1.6 * v_n));
    v_sum_w := v_sum_w + 2;
  end if;

  if jsonb_array_length(me.sub) > 0 and jsonb_array_length(o.sub) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.sub) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.sub) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 0.9, 'r', jsonb_build_object('kind', 'sub', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 1.5 * (1 - exp(-1.6 * v_n));
    v_sum_w := v_sum_w + 1.5;
  end if;

  if jsonb_array_length(me.screens) > 0 and jsonb_array_length(o.screens) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.screens) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.screens) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 0.5, 'r', jsonb_build_object('kind', 'screen', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 1.5 * (1 - exp(-1.4 * v_n));
    v_sum_w := v_sum_w + 1.5;
  end if;

  -- Hobbys: rarity-weighted Dice.
  if cardinality(me.hobbies) > 0 and cardinality(o.hobbies) > 0 then
    v_sum_ws := v_sum_ws + 1.25 * public.matching_dice(me.hobbies, o.hobbies, 'h:', p_df, p_n);
    v_sum_w := v_sum_w + 1.25;
    v_keys := array(select h from unnest(me.hobbies) with ordinality u(h, i) where h = any(o.hobbies) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.35,
        'r', jsonb_build_object('kind', 'hobby',
               'keys', to_jsonb(array(select case when h like 'andere:%' then 'andere' else h end from unnest(v_keys) h)),
               'other', case when exists (select 1 from unnest(v_keys) h where h like 'andere:%') then me.hobby_other end));
    end if;
  end if;

  -- Lesesprache: same 1, one of them mixed 0.5. A reason only for en / mixed.
  if me.language is not null and o.language is not null then
    v_s := case when me.language = o.language then 1 when 'mixed' in (me.language, o.language) then 0.5 else 0 end;
    v_sum_ws := v_sum_ws + v_s;
    v_sum_w := v_sum_w + 1;
    if me.language = o.language and me.language <> 'de' then
      v_said := v_said || jsonb_build_object('s', 0.25,
                  'r', jsonb_build_object('kind', 'language', 'language', me.language));
    end if;
  end if;

  -- Drinks and emojis: small, plain Dice.
  if cardinality(me.drinks) > 0 and cardinality(o.drinks) > 0 then
    v_sum_ws := v_sum_ws + 0.5 * public.matching_dice(me.drinks, o.drinks, null, p_df, p_n);
    v_sum_w := v_sum_w + 0.5;
    v_keys := array(select d from unnest(me.drinks) with ordinality u(d, i) where d = any(o.drinks) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.2,
        'r', jsonb_build_object('kind', 'drink',
               'keys', to_jsonb(array(select case when d like 'andere:%' then 'andere' else d end from unnest(v_keys) d)),
               'other', case when exists (select 1 from unnest(v_keys) d where d like 'andere:%') then me.drink_other end));
    end if;
  end if;

  if cardinality(me.emojis) > 0 and cardinality(o.emojis) > 0 then
    v_sum_ws := v_sum_ws + 0.5 * public.matching_dice(me.emojis, o.emojis, null, p_df, p_n);
    v_sum_w := v_sum_w + 0.5;
    v_keys := array(select e from unnest(me.emojis) with ordinality u(e, i) where e = any(o.emojis) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.15, 'r', jsonb_build_object('kind', 'emoji', 'emojis', to_jsonb(v_keys)));
    end if;
  end if;

  -- Distance (the city is required): e^(−km/150). Same city, or under 60 km
  -- in steps of 5 km (the pins are jittered ~2 km; never finer than that).
  if me.lat is not null and o.lat is not null then
    v_km := 2 * 6371 * asin(sqrt(
              power(sin(radians(o.lat - me.lat) / 2), 2)
              + cos(radians(me.lat)) * cos(radians(o.lat)) * power(sin(radians(o.lng - me.lng) / 2), 2)));
    v_sum_ws := v_sum_ws + 1.5 * exp(-v_km / 150);
    v_sum_w := v_sum_w + 1.5;
    if public.matching_fold(me.city) <> '' and public.matching_fold(me.city) = public.matching_fold(o.city) then
      v_said := v_said || jsonb_build_object('s', 0.9, 'r', jsonb_build_object('kind', 'city', 'city', me.city));
    elsif v_km < 60 then
      v_said := v_said || jsonb_build_object('s', 0.6,
                  'r', jsonb_build_object('kind', 'near', 'km', greatest(5, (round(v_km / 5) * 5)::integer)));
    end if;
  end if;

  score := (v_sum_ws + 4 * 0.18) / (v_sum_w + 4);
  reasons := coalesce((select jsonb_agg(x -> 'r' order by (x ->> 's')::double precision desc, i)
                         from (select x, i from jsonb_array_elements(v_said) with ordinality t(x, i)
                                order by (x ->> 's')::double precision desc, i limit 4) best), '[]')
             || case when v_spark is null then '[]'::jsonb else jsonb_build_array(v_spark) end;
  return next;
end;
$$;

revoke all on function public.matching_compare(public.matching_side, public.matching_side, jsonb, integer)
  from public, anon, authenticated;

-- ------------------------------------------------------------- shared_with

create or replace function public.shared_with(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid   uuid := auth.uid();
  v_sides public.matching_side[];
  v_me    public.matching_side;
  v_o     public.matching_side;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null or p_id = v_uid or not public.member_visible(p_id)
     or public.is_host_account(p_id) or public.is_host_account(v_uid) then
    return null;
  end if;
  v_sides := array(select s from public.matching_sides() s);
  select s.* into v_me from unnest(v_sides) s where s.id = v_uid;
  select s.* into v_o from unnest(v_sides) s where s.id = p_id;
  if v_me.id is null or v_o.id is null then
    return null;
  end if;
  return (select c.reasons from public.matching_compare(v_me, v_o, public.matching_df(v_sides),
                                                        cardinality(v_sides)) c);
end;
$$;

comment on function public.shared_with(uuid) is
  '„Was euch verbindet“: what the caller and member p_id share, as a JSON array of reasons strongest first '
  '(at most four, plus at most one {kind: spark} at the end; kinds in 20270202120000_matching.sql). [] = '
  'nothing in common yet. Null when there is nothing to say about her: she cannot be seen (member_visible), '
  'she is the caller, or either is the host. Never a number, never birth date, handles or phone.';

revoke all on function public.shared_with(uuid) from public, anon;
grant execute on function public.shared_with(uuid) to authenticated;

-- ------------------------------------------------------ member_suggestions

create or replace function public.member_suggestions()
returns table (member_id uuid, reasons jsonb)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid   uuid := auth.uid();
  v_sides public.matching_side[];
  v_me    public.matching_side;
  v_df    jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  v_sides := array(select s from public.matching_sides() s);
  select s.* into v_me from unnest(v_sides) s where s.id = v_uid;
  -- Unfinished, banned or hidden: she sees nobody to suggest (or is not asked).
  if v_me.id is null then
    return;
  end if;
  v_df := public.matching_df(v_sides);

  return query
    select o.id, c.reasons
      from unnest(v_sides) o
      join public.accounts a on a.id = o.id
     cross join lateral public.matching_compare(v_me, o, v_df, cardinality(v_sides)) c
     where o.id <> v_uid
       and a.in_suggestions
       and not a.is_host
       and public.member_visible(o.id)
       -- Connected, asked or asked by her (as she sees it), or declined by her.
       and not exists (
             select 1 from public.connections cn
              where ((cn.requester_id = v_uid and cn.addressee_id = o.id)
                     or (cn.requester_id = o.id and cn.addressee_id = v_uid))
                and (public.connection_view(cn, v_uid) <> 'none'
                     or (cn.status = 'declined' and cn.addressee_id = v_uid)))
       -- At least one thing to say about her besides Gesprächsstoff.
       and jsonb_path_exists(c.reasons, '$[*] ? (@.kind != "spark")')
     order by c.score desc, o.id
     limit 6;
end;
$$;

comment on function public.member_suggestions() is
  '„Vielleicht passt ihr zusammen“: the caller''s top six (member_id, reasons as in shared_with), best first. '
  'Only members she can see (member_visible), not the host, not connected, no open request either way, not '
  'declined by her, with „In Vorschlägen erscheinen“ on (accounts.in_suggestions), and at least one reason. '
  'Empty while her own profile is unfinished. The score that orders them never leaves the database.';

revoke all on function public.member_suggestions() from public, anon;
grant execute on function public.member_suggestions() to authenticated;


-- ------------------------------------------------------------------ export

-- As in 20270126120000_book_covers.sql (each book's cover path, the posters of
-- her top_screens), plus the account's in_suggestions. This migration comes
-- after the covers one: it needs books.cover and screen_covers().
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
               'name', p.name, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce(to_jsonb(public.screen_covers(p.top_screens)), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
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
                                     'kind', m.media_kind, 'path', m.media_path,
                                     'width', m.media_width, 'height', m.media_height) end,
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

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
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
       where s.profile_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media and its size, never the bytes), her '
  'phone, her Instagram and Goodreads/READO (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
