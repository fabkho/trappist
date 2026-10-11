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
| Nicht meins | 2 | Shared dislikes, saturated | „Ihr konntet beide nichts mit ‚Ulysses‘ anfangen.“ |
| SuB-Leichen | 1.5 | Shared unread books, saturated | „‚Krieg und Frieden‘ liegt bei euch beiden ungelesen. Zusammen lesen?“ |
| Serien & Filme | 1.5 | Shared titles, saturated | „Ihr schaut beide gern ‚Gilmore Girls‘.“ |
| Hobbys | 1.25 | Dice, weighted by rarity | „Ihr mögt beide Wandern.“ |
| Lesesprache | 1 | same 1 · one „gemischt“ 0.5 · de/en 0 | only for en / gemischt: „Ihr lest beide am liebsten auf Englisch.“ |
| Distance | 1.5 | `e^(−km/150)` (same city ≈ 1, Hamburg–Berlin 0.18) | same city, or under 60 km rounded to 5 km |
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
- **Titles.** Folding (case, punctuation, articles, umlauts) catches typos, not translations. See
  ideas.md §4.
- **Host and hidden admin** out of the pool; blocked/banned excluded via visible_between.
- **The knobs** (weights, prior, distance scale) are guesses that look right on fake data; one look
  at the real distribution (aggregates only, by the Orga) would be the honest calibration.
