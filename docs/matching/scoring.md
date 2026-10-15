# Matching — a scoring sketch

How two profiles could be compared, and what that gives on a realistic community. Code:
[score.mjs](score.mjs) (pure functions, no dependencies), data: [fake-members.mjs](fake-members.mjs)
→ `fake-members.json` (50 fictional members), full output: [report.txt](report.txt).

```sh
node docs/matching/fake-members.mjs        # regenerate the fake community (deterministic seed)
node docs/matching/score.mjs               # the report
node docs/matching/score.mjs --write       # + prototypes/data.js and report.txt
```

## The fake community

Fifty invented women, German names, real German cities (pins jittered ~2 km like the app), the
eight public retreat weekends from `supabase/seed.sql`. Tastes come from six reading „personas“
(Klassik, Gegenwart, Romantasy, Krimi, Herz, Sachbuch), each a mix with a weaker second persona,
so overlaps look like a real book club: the hits (*Eine Frage der Chemie*, *22 Bahnen*, *Altes
Land*) appear across groups, niche titles rarely. Profile completeness varies like in the app:
19 full, 17 half, 14 with only the required fields (no „Mehr über dich“, 1–2 books). The persona is
stored only to sanity-check the score; the app knows no personas.

## How each field counts

A field counts **only when both members filled it in** — an empty field is *unknown*, not
*different*. Each gives a similarity `s` between 0 and 1 and has a weight `w`:

| Field | w | Similarity | Reason sentence (for her, „du“ = her) |
|---|---|---|---|
| Lieblingsbücher (3–10) | 5 | Evidence: each shared title 0.6 + 0.4·rarity; same author (other book) 0.35; her favourite on your SuB (or yours on hers) 0.25 — saturated `1 − e^(−1.4·evidence)` (1 shared ≈ 0.7, 2 ≈ 0.9) | „Ihr liebt beide ‚Altes Land‘.“ · „Ihr mögt beide Bücher von Jane Austen.“ · „‚Babel‘ liegt auf ihrem SuB, und du liebst es.“ |
| Weekends | 3 | none 0 · one 0.8 · two+ 1 | „Ihr wart beide bei ‚Atem der Küste‘.“ |
| Genres | 3 | Dice overlap, each genre weighted 0.4 + rarity („Lyrik“ says more than „Literarische Fiktion“); „Andere“ only meets the same own word | „Ihr lest beide gern Lyrik.“ |
| Auto-Buy-Autor:innen | 2.5 | Evidence: each shared author 0.6 + 0.4·rarity, scaled like the long book lists (`√(3 / max(3, shorter list))`), saturated `1 − e^(−1.4·evidence)`; two entries are one author when their key (`k`) is equal | „Von Rebecca Yarros kauft ihr beide jedes Buch ungesehen.“ |
| Nicht meins | 2 | Shared dislikes, saturated | „Ihr konntet beide nichts mit ‚Ulysses‘ anfangen.“ |
| SuB-Leichen | 1.5 | Shared unread books, saturated | „‚Krieg und Frieden‘ liegt bei euch beiden ungelesen. Zusammen lesen?“ |
| Serien & Filme | 1.5 | Shared titles, saturated | „Ihr schaut beide gern ‚Gilmore Girls‘.“ |
| Hobbys | 1.25 | Dice, weighted by rarity | „Ihr mögt beide Wandern.“ |
| Lesesprache | 1 | same 1 · one „gemischt“ 0.5 · de/en 0 | only for en / gemischt: „Ihr lest beide am liebsten auf Englisch.“ |
| Distance | 1.5 | `e^(−km/150)` over the nearest of the up-to-four pairs of her two places (same city ≈ 1, Hamburg–Berlin 0.18) | same city, or under 60 km rounded to 5 km |
| Drinks | 0.5 | Dice | „Beim Lesen trinkt ihr beide am liebsten Tee.“ |
| Emojis | 0.5 | Dice | „Gleiche Lieblings-Emojis: 📚“ |
| Age | 0.5 | `1 − |Δ|/25` | **never** a reason |

Plus, with no weight: **Gesprächsstoff** — one loves what the other could not stand („Sie liebt
‚Fourth Wing‘, du konntest nichts damit anfangen.“). Shown as a playful extra, never lowers the score.

**Long lists (test round 4: Lieblingsbücher 3–10, Nicht meins and SuB-Leichen 0–10).** The weights above were tuned on lists
of at most three, where one shared book was a third of her list. Two members who name ten books each meet in a book by
chance about (10/3)² times as often, so the evidence of the three book fields (and of her favourite on the other's SuB) is
multiplied by `√(3 / max(3, the shorter of the two lists))`: lists of up to three score exactly as before, two lists of ten
count 0.55 per shared book. Weight and saturation stay, so a field never counts more than it did. For the sentences: **at
most two reasons of a kind** (ten shared books say two lines and leave room for the weekends and the genres).
`matching_compare()` in `20270307130000_matching_long_lists.sql`; the prototype `score.mjs` is not changed.

**Many genres (test round 8: genres have no maximum).** A member may tick every genre, so the genre field must not let a
long list dominate. It does not need a new rule: the field is the rarity-weighted *Dice* overlap
`2·w(shared) ÷ (w(hers) + w(mine))` (`matching_dice()`), which divides by the size of **both** lists. Three genres lying
inside a list of fifteen are `6 ÷ 18 = 0.33` (unweighted), two small tastes that share two of three are `4 ÷ 6 = 0.67`, and
every genre she adds that the other does not share lowers the score. So a member with fifteen genres scores *less* with a
small taste than two small tastes do with each other, and never wins the field by size alone. The alternatives were the
overlap coefficient (shared ÷ the smaller list: a list that contains everything would match everyone at 1.0, the very thing
to avoid) and Jaccard (the same ordering, harsher: 3 inside 15 is 0.2, and one shared of 3 and 3 is only 0.2 as well); Dice
keeps the numbers of the existing weights, which were tuned with it. Nothing changed in SQL; `matching_test.sql` pins the
three numbers above. The only change is in the sentence: with more than three shared genres the reason says the first three
and „und mehr“ (`sharedGenres()` in `copy/matching.ts`), so the line stays short.

**Auto-Buy-Autor:innen (test round 8).** Both must have filled the field in (an empty list is unknown, not different).
Two entries are one author when their key `k` is equal, and `k` is the folded name
(`matching_author_key`, the words in any order): a typed „Colleen Hoover“ meets a picked one, „Hoover, Colleen“ meets
„Colleen Hoover“. The Open Library key only joins spellings (every entry with one key reads as the name most of them
carry, so „J.K. Rowling“ and „Joanne Rowling“ with one key meet): it is not the identity, because Open Library has several
records of a popular author and the search hands out whichever it ranks first, so two members who both picked „Colleen
Hoover“ need not hold the same key (two *different* authors of one name are far rarer among ~50 readers). Weight 2.5; evidence per shared author 0.6 + 0.4·rarity
(the `a:` degrees of freedom, as the books), scaled by the shorter list and saturated as the long book fields. The
reason is `{kind: 'autobuy', name}`, strength 1.9 + 0.2·rarity (a shared book is 2.3 + …, one weekend 1.9), at most
two of the kind, and it **replaces** the book-derived „Ihr mögt beide Jane Austen“ for the same author, so a pair
never reads the same author twice. The name in the reason is the spelling Open Library has (the entry picked from the
search, else one without a comma, else the viewer's). Its strength is below a shared book's, so a pair that shares a
book reads the book first; this is the owner's call (the mock's c2 shows the author first, for a pair with no shared
book). `matching_sides()` is fast with a full table (the names are folded once per call, not per pair: 14 ms for 64
members, ten authors each). `matching_sides()` and `matching_compare()` in
`20270318120000_profile_fields_autobuy_authors.sql`; the prototype `score.mjs` is not changed (as in the long-lists
change).

**Same book: typos and translations (test round 4).** Folding (case, punctuation, articles, umlauts, ß) catches only
titles that fold to the same text. `20270311120000_matching_titles.sql` adds two more ways for two titles to be one book,
without touching `matching_compare()`: `matching_sides()` hands out a *canonical* title key as `k`, computed once per call by
`matching_canon()` from the books of everybody in the community (the three book lists, one pool).

| Way | Rule |
|---|---|
| Typos, spelling variants | `pg_trgm` `similarity()` of the folded titles ≥ **0.6** when the author key is the same (`matching_author_key`, so „Austen, Jane“ = „Jane Austen“); ≥ **0.75** when one title has no author (typed freely: it takes on the spelling of the authored book it is closest to; an authored title never takes on hers, so she cannot bridge two authors). Different authors never meet this way. |
| Volumes are not typos | Titles whose numbers differ (digits, Roman II–IX) never meet: „Die Tribute von Panem 1“ / „… 2“ (similarity 0.82), „Kleine Frauen“ / „Kleine Frauen Band 1“ (0.67). |
| Translations | `book_aliases(alias_key, canonical_key)`, a curated list of folded titles → the English one (~80: classics, the popular reads, Harry Potter 1–7, Panem 1–3, Herr der Ringe 1–3; 19 of the 20 tested pairs, the 20th has no English edition title). Plain data: add a pair with `insert into book_aliases select matching_fold('Die Bücherdiebin'), matching_fold('The Book Thief')` when a member's book is missed (no deploy, no backfill: nothing is stored per book). Typo and alias combine („Die Bücherdibin“ by Zusak meets „The Book Thief“). Members cannot read the table (RLS, no policy). |

Threshold tuning (33 pairs): real typos 0.58–0.89 (Harry Poter 0.79, Distelfinck 0.64, Pride and Prejudise 0.65,
Fahrenheit 451 / Farenheit 451 0.71); different books of one author 0.28–0.5 (Harry Potter 1 / 2 0.30, Haus am See / Haus am Meer 0.47).
0.6 leaves a gap above the second group; the price is a single-letter typo in a very short single-word title (Shantaram /
Shantarm 0.58) that is missed, and a one-letter different title by the same author („Die Bücherdiebe“) that is merged
(indistinguishable from a typo by design). Not transitive on purpose: a book maps to the spelling most members use
among itself, its alias target and its close neighbours, so three different misspellings by three members may not all
meet; a missed match is cheaper than a false „Ihr liebt beide …“. A title two members typed identically still meets by
title alone, as before. The reasons keep saying the title as each member typed it.

*Open Library work keys were evaluated and dropped.* Open Library groups editions of one work across languages
(`/works/OL…W`), Apple has no such id, and the idea was a nullable `books.work_key` filled when a book is picked and backfilled
by a lookup through the function. Test on 20 popular German/English pairs, same code as the function: the work of the hit
a member picks in the merged list is the same for both titles in **6 of 20** pairs (the Apple hit wins the group; the
Open Library entry is often missing or a duplicate work); a dedicated title+author lookup whose title is verified
against the work's editions gets **11 of 20** (Open Library has duplicate works: two different keys for „Der Alchimist“ /
„The Alchemist“; the rest not found); without the title check 15 of 20, but then „Flammender Zorn“ would get the work of
„Tödliche Spiele“ (same author, most popular work). Too unreliable for a column, the picker plumbing and a backfill that the
Orga would have to run, so the curated list does the translations: deterministic, and the popular books are exactly what ~50
readers name.

*Speed.* `matching_canon()` compares titles inside one query (similarity written inline, no per-call function; the
author-less ones only with titles that share their first or last three letters, one typo being in one place). Measured on
60 synthetic members with 30 books each (1 800 books, ~1 000 distinct, 22 % without author, 10 % typos):
`member_suggestions()` 85 ms against 55 ms before; for ~50 members with about twelve books each that is ≈ 25 ms against
≈ 15 ms. No index is used or useful: the pool is the community, rebuilt per call.

*Precomputed (r10, `20270402120000_matching_cache.sql`).* At ~100 members the per-call rebuild had become the
database's biggest cost (14 Oct 2026: `member_suggestions` + `shared_with` 34 % of its time, ~670 ms per call on the
hosted Nano). The sides never depend on who asks, so `matching_cache` keeps every member's side and
`matching_cache_meta` the document frequencies and the member count of that build. Triggers on everything a side is
made of (profiles' matching fields — her second place `city2/lat2/lng2` among them since r10,
`20270415120000_profile_second_location.sql` —, `completed_at`, the account's `hidden`/`banned_at`, books, screens, Auto-Buy
authors, weekends and her weekends, `book_aliases`) bump a version; the next `member_suggestions()` / `shared_with()`
rebuilds the whole cache once (an advisory lock: one rebuild at a time) and everybody reads it until the next write.
Whole, not per member, because a side depends on everybody (canonical titles, TMDB entries and author keys are
majority votes). The answers are exactly those of before: `matching_cache_test.sql` checks the cache against
`matching_sides()` after every kind of write, the matching suites are unchanged, and every member's suggestions plus
420 `shared_with` pairs on 255 seeded members were byte-identical before and after. `matching_sides()` itself got
faster too: a typed screen title's TMDB entry is found by one join instead of a subquery per title (510 → 82 ms at
255 members). Local timings (the Docker stack on a laptop; bench members with typos, missing authors, screens, authors, weekends,
~450 connections):

| | 100 members, before → after | 250 members, before → after |
|---|---|---|
| `member_suggestions()` | 482 → 34 ms | 578 → 93 ms |
| `shared_with()` | 455 → 0.5 ms | 506 → 0.4 ms |
| first call after a write (rebuild included) | — → 84 ms | — → 175 ms |

What remains per call is `matching_compare()` against every member (~60 ms of the 93 at 250) and the visibility
filter (~25 ms). A migration that changes what a side is made of bumps the version
(`update public.matching_cache_state set version = version + 1 where singleton`).

Rarity of a thing shared by `n` of `N` members: `ln(N/n) / ln(N/2)`, floored at 0.15 — 1 when only
two have it, ~0.4 when a fifth of everyone has it.

**Combining.** `score = (Σ w·s + K·prior) / (Σ w + K)` over the fields both filled in, with `K = 4`
and `prior = 0.18` (≈ the community mean). The prior is the cold-start guard: a pair with only
genres + distance + age known cannot beat a pair that shares books and a weekend on one lucky
overlap; as more fields are known, the prior's pull fades.

**Reasons** are produced alongside, each with a strength, sorted strongest first. The UI shows the
top 2–4; „strong“ (≥ 0.9) are a shared book, a shared weekend, a shared dislike, a shared SuB, the
same city.

## What it gives — the distribution

Unordered pairs: 1 225. (Histograms from `report.txt`.)

**A. Naive** — Jaccard per field, all fields equal, empty = different. This is what „compare all
fields and give a %“ does by default:

```
min 1 % · p10 6 % · p25 9 % · median 12 % · p75 16 % · p90 21 % · max 39 % · sd 6.0
  0–  5 ████████                                            64
  5– 10 █████████████████████████████████████████████████  399
 10– 15 ██████████████████████████████████████████████████ 407
 15– 20 █████████████████████████                          206
 20– 25 ████████████                                        95
 25– 30 █████                                               38
 30– 35 ██                                                  13
 35– 40                                                      3
```

Everyone is „12 %“. Worse than the feared 40–60 %: not only bunched, also *low*. Empty optional
fields count as disagreement, three-item lists rarely overlap, and Jaccard punishes every unshared
item.

**C. The proposal** (weighted, rarity, empty = unknown, prior):

```
min 4 % · p10 7 % · p25 12 % · median 17 % · p75 24 % · p90 31 % · max 56 % · sd 8.8
  0–  5 █                                                    6
  5– 10 ██████████████████████████████████████████████     228
 10– 15 █████████████████████████████████████████████████  243
 15– 20 ██████████████████████████████████████████████████ 247
 20– 25 ████████████████████████████████████████████       217
 25– 30 ██████████████████████████████                     148
 30– 35 ██████████████████                                  88
 35– 40 ██████                                              29
 40– 45 ██                                                  12
 45– 50 █                                                    6
 55– 60                                                      1
```

The spread is better (sd 8.8 vs 6.0, a real tail of good pairs), and **the order is useful**:
everyone has a clear head of her list (on average: best 41 %, 5th best 30 %, median 18 %). But as an
absolute number it is still low — the honest truth is that two random readers share little.

**Turning it into something a member sees** (`displayFor`):

| Display | How | On the fake data | Verdict |
|---|---|---|---|
| Raw % | score × 100 | median 17 %, best 56 % | Reads as „you don't fit“. No. |
| Stretched % | median → 50 %, community best → ~95 % | 10–80 %, peak at 50–60 % | Looks like a dating app, means „rank“, not „percent“. Possible, not recommended. |
| Words | from the reasons: ≥2 strong (or 1 strong + 3 any) = „Viel gemeinsam“, 1 strong or 2 any = „Einiges“, 1 any = „Etwas“, none = „Noch nicht viel bekannt“ | 17 % / 38 % / 27 % / 18 % | Usable as a sort and a section label; tells nothing new next to the reasons. |
| **Reasons only** | top 2–4 sentences | 82 % of pairs have at least one | **Recommended.** The ranking stays internal (order of a list, who gets the weekly suggestion). |

## Does it find the right people?

- **Sanity check:** 26 % of everyone's top 3 share her hidden persona; by chance it would be 17 %.
  Above chance, not dramatic — the personas are deliberately blended, and books, weekends and
  places cut across tastes. On real profiles, shared *books* and *weekends* will carry it.
- **What carries the reasons** (share of ordered pairs with that reason): genres 61 %, weekends 28 %,
  drinks 13 %, hobbies 10 %, books 10 % (exact Top-3 title 6 %), emojis 9 %, Nicht meins 8 %,
  nearness 6 %, language 5 %, Serien 4 %, SuB 3 %, Gesprächsstoff 1 %. Genres are everywhere and
  weak; that is why they weigh 3 but rarely make a „strong“ reason.
- **Cold start:** members with only the required fields still get a useful head of list (avg. best
  40 %, same as full profiles) — books, genres and weekends are required or come from the invite.
  What they lose is variety: on average 17 members with a strong reason instead of 22.
- **The best pair** (fake): Hannah → Laura, 56 %: same Top-3 book (*Das lyrische Stenogrammheft*),
  same weekend (*Ein Austen-Herbst im Schwarzwald*), identical genres, both read mixed languages,
  both tea. Exactly the kind of pair a human would also put together.

## Lesezirkel candidates

24 books are loved (Top 3) or waiting (SuB) by 3+ members. The biggest are SuB-driven: *Ein wenig
Leben* (2 love it, 4 on the SuB), *Babel* (1 + 4), *Die Säulen der Erde* (1 + 4), *Anna Karenina*
(0 + 4). The SuB-Leichen turn out to be the best group glue.

## Things to settle before building

- **Where it runs.** Everything it reads is visible to her anyway (profile gate), so it could run in
  the browser on the profiles she may see. A Postgres function (`kindred(p_id)` returning reasons
  as keys, not sentences) is simpler to keep consistent, cheap at 50 members (1 225 pairs), and
  keeps the weekly job server-side. Recommended.
- **Reasons as data, sentences as copy.** The sketch writes German sentences; the app should return
  `{kind: 'book', title}` / `{kind: 'weekend', title}` and let `app/copy/` say it (house rule: copy
  lives in one place).
- **Titles.** Done (test round 4): see „Same book: typos and translations“ above.
- **Host and hidden admin** out of the pool; blocked/banned excluded via visible_between.
- **The knobs** (weights, prior, distance scale) are guesses that look right on fake data; one look
  at the real distribution (aggregates only, by the Orga) would be the honest calibration.
