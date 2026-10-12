# Profile fields, round 8: Lese-Format, Auto-Buy-Autor:innen, Haustiere, SuB-Höhe

Build plan for four new **optional** profile fields (owner's decisions, test round 8). No code yet: the mock is
[`docs/design-sketches/profil-felder-r8.html`](../design-sketches/profil-felder-r8.html) (renders:
`~/orca/specs/trappist/shots/fabkho-r8-fields-mock/`). Every field is optional: none is part of "profile complete"
(`profile_missing()` stays as it is), the onboarding does not grow (they live in the last wizard step, „Mehr über
dich“, which has „Überspringen“), and an empty field is *unknown* in matching, never *different*.

| Field | Shape | Where it shows | Matching |
|---|---|---|---|
| Lese-Format | multi-select: Print/Buch · eBook · Hörbuch | wizard, Profil bearbeiten, profile (FORMAT) | no |
| Auto-Buy-Autor:innen | up to 10 authors, picked by search (Open Library) or typed | wizard, Profil bearbeiten (+ palette), profile (AUTO-BUY) | **yes**, a reason |
| Haustiere | multi-select 🐶 🐱 🐰 🐦 🐠 🐴 🦎 + „Keine“ | wizard, Profil bearbeiten, profile (HAUSTIERE) | no |
| SuB-Höhe | one range (<20 · 20–50 · 50–100 · 100–200 · 200+), optional exact number | wizard, Profil bearbeiten, profile (SUB) | no |

Decisions I took where the brief was silent (say if you want them different): the exact SuB number is visible to
others like every other „Mehr über dich“ field; „Keine“ excludes the animals; at most **10** authors (the book lists'
limit); the new rows sit next to their neighbours (SuB-Höhe under SuB-Leichen, Lese-Format under Lesesprache,
Haustiere under Hobbys) instead of a new section; on the profile they are rows of the existing facts list, not a new
component. Only the authors count in matching (the brief); pets/format/SuB-Höhe could join later as a small reason
(„Ihr habt beide eine Katze“), see "Not done on purpose".

## 1. Data model

**Three plain columns + one table**, the way `hobbies`/`reading_language` (columns) and `books`/`screens` (tables)
already split in this schema.

### Columns on `public.profiles` (fixed small lists, no per-item data, read with the profile row)

```sql
alter table public.profiles
  add column reading_formats text[],     -- print | ebook | audio
  add column pets            text[],     -- dog | cat | rabbit | bird | fish | horse | reptile | none
  add column sub_range       text,       -- lt20 | 20_50 | 50_100 | 100_200 | 200plus
  add column sub_count       integer;    -- the exact number, optional
```

- **Keys are English and stable, labels live in the app** (`app/copy/more.ts`: `READING_FORMAT_LABELS`,
  `PET_LABELS` with the emoji), like `READING_LANGUAGE_LABELS`. They are not Orga lists (drinks/hobbies are: the Orga
  can add one; nobody asked for that here), so no `profile_options` rows.
- `reading_formats`: `<@ {print,ebook,audio}`, distinct, at most 3. `pets`: `<@` the eight keys, distinct, and
  `none` only alone (a check through one immutable helper `public.keys_ok(arr, allowed, max)`, used by both).
  `null` and `{}` both mean "not answered"; `{none}` is the answer „Keine“ (so a profile can say "no pets" rather
  than say nothing; the app shows „Keine“ on the profile, nothing for unanswered).
- `sub_range`: one of the five keys. `sub_count`: `0 … 9999`. **The range follows the number in the check
  constraint itself** (`sub_count is null or sub_range is not distinct from case when sub_count < 20 then 'lt20' when
  < 50 then '20_50' … end`), so no writer can store 87 with „200+“; the app sets both (typing a number lights the
  range, as in the mock) and a number alone is refused by the check, never silently fixed. Boundaries are half-open,
  lower inclusive: 20 → „20–50“, 50 → „50–100“. Deleting the number keeps the range; deleting both is „not answered“.
- Why not `sub_count` alone: the range chips are the low-effort path (one tap), the number is the extra; a range is
  also what matching or a future filter would read without bucketing in SQL.
- Same grants as the other „Mehr über dich“ columns (`20270105120000_profile_more.sql`):
  `grant select, update (reading_formats, pets, sub_range, sub_count) on public.profiles to authenticated`; the
  existing profile-gate policies decide whose rows.

### Table `public.autobuy_authors` (identity, order, metadata, a write RPC: the shape of `screens`)

```sql
create table public.autobuy_authors (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles on delete cascade,
  position   smallint not null,                 -- 1 … 10, her order
  name       text not null,                     -- as shown: 1 … 120 chars
  ol_key     text,                              -- 'OL7825177A', null for a name typed as it is
  top_work   text,                              -- the best-known work when she picked (subtitle in the palette), ≤ 200
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint autobuy_position_range check (position between 1 and 10),
  constraint autobuy_name_len check (char_length(name) between 1 and 120),
  constraint autobuy_ol_key_shape check (ol_key is null or ol_key ~ '^OL[0-9]{1,12}A$'),
  constraint autobuy_one_per_slot unique (profile_id, position)
);
```

- **Why a table:** an author is an identity (`ol_key` + `name`), not just a word; there is an order; a row carries
  metadata (`top_work`); matching joins on it and the community's rarity counts it. A `text[]` of names would lose the
  key, a `jsonb` column has no constraints and needs the same write RPC anyway. `screens` is the precedent line by
  line (own-rows RLS, no write grants, replaced a list at a time, `on delete cascade`).
- **Identity = Open Library key + name.** A picked author stores both (`OL…A`, the name Open Library shows); a
  typed one stores the name and `ol_key null`. The *name as shown* is what other members read; the key is for
  telling two same-named authors apart in the palette and for matching (section 4). The key is not a secret and not
  shown; a link to `openlibrary.org/authors/<key>` is a possible later extra, not part of this.
- **Duplicates:** the same author twice in one list (same OL key, or the same `matching_author_key(name)`, which
  already folds "Hoover, Colleen" = "Colleen Hoover") raises `autobuy_duplicate` in the RPC.
- **Write path:** `public.set_autobuy_authors(p_items jsonb)` (security definer, `[{name, ol_key?, top_work?}]` in
  order, 0–10, atomic replace; errors `autobuy_items_invalid`, `autobuy_too_many`, `autobuy_duplicate`), the only way
  a member writes rows (no insert/update/delete grant). It goes through the save queue like `set_screens`
  (`app/data/saveQueue.ts`), so editing never waits for the network. Empty list is allowed (field stays optional).
- No legacy, no backfill, nothing to expand-contract: all four are new.

## 2. RLS and who sees what

- **`autobuy_authors`:** RLS on, `revoke all`, `grant select to authenticated`, policy
  `profile_id = auth.uid()` (own rows only), as `screens`. Other members' lists reach the app only through
  `member_profile()` / `admin_member()` / the matching functions (security definer, behind `member_visible`: blocked,
  banned, hidden and incomplete members stay invisible exactly as for every other field).
- **The four columns:** read by others only through `member_profile()` (never a direct select of someone else's
  row, same as hobbies); the Orga through `admin_member()`.
- **`member_profile()`** (`returns table`, so drop + create with the same grants, as the screens migration did) gains
  `reading_formats text[]`, `pets text[]`, `sub_range text`, `sub_count integer`, `autobuy_authors jsonb`
  (`[{name, ol_key, top_work}]` in order; the key and the top work are returned for the app's dedupe/pre-fill, the
  profile shows only the names). Empty lists / null when not given. Her external links logic is untouched.
- **`admin_member()`** gets the same five (the Orga sees the whole profile).
- **Not visible to anybody but herself and the Orga:** nothing new is private data in the sense of the phone number
  or birthday; these are profile content like hobbies, shown to every member who may see her profile.
- **Matching** reads the lists only inside `matching_sides()` (security definer, filters banned/hidden/incomplete);
  it hands out reasons, never the other member's list as such, exactly like the shared books.

## 3. Open Library author search (the palette's data)

Checked live against `https://openlibrary.org/search/authors.json` (with the `books` function's User-Agent):

- **Fields** per doc: `key` (`OL7315784A`), `name`, `alternate_names`, `birth_date`, `death_date`, `top_work`,
  `work_count`, `top_subjects`, `ratings_*`, `readinglog_count`, `want_to_read_count`, `type`. `&fields=key,name,top_work,
  work_count,readinglog_count` works and keeps the answer small; `limit` is honoured; **no `sort`** parameter.
- **It matches whole words, not prefixes:** `q=colleen hoo` → 0 hits, `q=colleen hoover` → 5. A trailing `*` makes a
  prefix (`colleen hoo*`, `rebecca yar*` work), but a bare short prefix ranks badly (`fitz*` → 6 911 hits, Sebastian
  Fitzek not in the first six; `fitzek` → him first). So the function asks the exact words first and adds the
  prefix variant only when fewer than three useful hits came back (two calls at most, one after the other, the second only when the first answered and found little; a failing or
  429 first call ends it, and a 429 rests Open Library for a minute).
- **Noise to clean up in the function** (observed): duplicate entries for one author (`Colleen Hoover` twice, one with
  0 works), inverted spellings (`Hoover, Colleen`), translators and co-author strings
  (`Pauline Vidal (Traduction) Colleen Hoover`, `Hoover Colleen,Tarryn Fisher`), unrelated people with a similar word.
  Rules: drop `work_count < 2`; fold by `matching_author_key`-like name key and keep the entry with the highest
  `readinglog_count` per name (that is also the canonical key for the pick); order by `readinglog_count` desc (Sarah J.
  Maas 24 880 before Sarah J. Mason 35); at most 8 items.
- **Latency** 0.7–1.6 s per call, like the book search's Open Library leg; the palette shows the usual waiting wave.
- **Rate limit:** Open Library's API guidance is about 1 request/second anonymously and 3/second with an identifying
  User-Agent and contact (the `books` function already sends `Trappist book search (…@web.de)`); there is no key. ~50
  members typing a few names once each, behind the book search's 220 ms debounce and the function's 10-minute answer
  cache (`BOOKS_ANSWER_MS`), stays far under it; a 429/failure returns an empty list and the palette keeps working
  with free text („… so eintragen“), the same contract as the book search ("an empty list when the sources fail").
- **Where:** a new mode of the existing function, `POST {author: "<words>"}` → `{items: [{key, name, top_work,
  works}]}` in `supabase/functions/books/` (the gate `books_allowed()`, CORS, UA, cache, timeout and stub bases
  `BOOKS_OPENLIBRARY_BASE` are all there; a second Edge Function would copy them). Parsing/ranking in `catalog.ts`
  next to `fromOpenLibrary`, pure and unit-testable. No cover storage (authors have no image in the palette; the
  initials avatar `UiAvatar` stands in).
- **Free-text fallback:** the „… so eintragen“ row (as in `BookSearchPalette`) stores the typed name with
  `ol_key null`. The palette also does this when the function answers nothing.

## 4. Matching: a shared auto-buy author is a reason

New field in `matching_side` (composite type: `alter type … add attribute autobuy jsonb` `[{k, name}]`, with
`matching_sides()` re-declared, as the screens migration did) and a branch in `matching_compare()`; `matching_df()`
counts `'a:' || k` for rarity. Rules, in the family of the existing fields:

- **Counts only when both filled it in** (empty = unknown).
- **Author key `k`** (computed in `matching_sides()`, like the book `k`): `'n:' || matching_author_key(name)` (the
  existing helper: words folded and sorted, so „Hoover, Colleen“ = „Colleen Hoover“, a typed name meets a picked one).
  The Open Library key does not decide identity (Open Library has several records of one author and the search hands
  out whichever it ranks first; two members who both picked her need not hold the same key); it only joins spellings:
  the entries that carry one key read as the name most of them have. Two entries are the same author when their `k` is equal.
- **Score:** weight `w = 2.5`; evidence per shared author `0.6 + 0.4·rarity` (rarity from `a:`-df, so a blockbuster
  author everybody has says less than a niche one), scaled by `sqrt(3 / max(3, shorter list))` like the long book
  lists, saturated `1 − e^(−1.4·evidence)`. (Books are 5, weekends/genres 3, Nicht meins 2: a devotion signal, but
  one popular author is easy to share, hence between genres and Nicht meins.)
- **Reason** `{kind: 'autobuy', name}` (the picked spelling, else one without a comma, else the viewer's), strength `1.9 + 0.2·rarity` (a shared book is 2.3 + …, one weekend 1.9), at
  most two of the kind. It **replaces** the book-derived `author` reason ("Ihr mögt beide Jane Austen") for the same
  author, so a pair never reads the same author twice.
- **Copy** (`app/copy/matching.ts`, `ReasonKind` in `app/data/matching.ts`):
  `autobuy: r => Von ${r.name} kauft ihr beide jedes Buch ungesehen` (the tile),
  `ABOUT_HER.autobuy: kauft auch jedes Buch von ${r.name}` (under her name in Friends). No number, never „Match“;
  author names are plain text, not in ‚…‘.
- Pets, format and SuB-Höhe are **not** compared (see "Not done on purpose"). `docs/matching/scoring.md` gets the new
  row; the prototype `score.mjs` is not changed (as in the long-lists change).

## 5. `export_my_data`, the Orga's view, deletion

- **`export_my_data()`**, rebuilt on the latest definition (`20270312120000_screens_tmdb.sql`): the four columns
  inside the existing `profile` object, and a new top-level `autobuy_authors` (`[{position, name, ol_key, top_work}]`)
  next to `screens`. The doc's `format` stays `trappist-export-1` (additive keys). `supabase/tests/data_export_test.sql`
  gets the new assertions (plan count +4).
- **`admin_member()`**: as above.
- **Account deletion:** `autobuy_authors` goes with `profiles on delete cascade`; the columns go with the row.
  `account_deletion_test.sql` gets one assertion for the table.

## 6. Datenschutz (`web/app/content/legal/datenschutz.md`)

Personal data changes, so the text changes (German, „du“; `web/tests/legal.test.ts` keeps its structure checks):

1. In the „Mehr über dich, alles freiwillig“ bullet (line 20), after „deine Hobbys“: „dein Lese-Format (Print, eBook,
   Hörbuch), die Höhe deines SuBs (ein Bereich und, wenn du magst, die genaue Zahl), deine Haustiere und die
   Autor:innen, von denen du jedes Buch ungesehen kaufst (jeweils der Name, bei einer Wahl aus der Suche auch die
   Nummer bei Open Library)“.
2. The legal basis sentence (consent, Art. 6 Abs. 1 lit. a) already covers „alles unter ‚Mehr über dich‘“: no change.
3. Under the services list, the **Buchsuche** bullet (line 57, which already names Open Library) gets a sentence, or a new
   bullet **Autorensuche (Open Library)**: when you type a name in „Auto-Buy-Autor:innen“, our server asks Open
   Library (Internet Archive, San Francisco, USA, non-profit) for matching authors; only the typed words go, from our
   server, without your IP address, name or account; your device never talks to Open Library; stored is what you pick
   (name, Open Library's number for the author, the best-known work).
4. The Orga bullet (line 39) already says the Orga sees „dein Profil (mit ‚Mehr über dich‘ …)“: no change.
5. The file carries no „Stand“ date; the release's member note (the „Neu“ sheet, `useWhatsNew`) says that new optional
   fields exist.

## 7. Migration plan

One migration, expand-only, everything new: `supabase/migrations/<ts>_profile_fields_r8.sql` with `<ts>` after the
latest on `main` at the time (today `20270314120000`; rename on rebase if another worker lands first). Order:

1. `keys_ok()` helper; the four columns, checks, comments, grants.
2. `autobuy_authors` table, RLS, `set_autobuy_authors()`.
3. `member_profile()` (drop + create), `admin_member()`, `export_my_data()` rebuilt from their latest definitions
   (`20270312120000`): copy, add the new keys (the bulk of the file; these are long, review the diff against the
   previous definition rather than the whole text).
4. `matching_side` +`autobuy`, `matching_sides()`, `matching_df()`, `matching_compare()` rebuilt from the latest
   (`20270312120000`, `20270307130000`) with the new branch; `member_suggestions()` / `shared_with()` need no change
   (they call these).
5. Apply with `supabase migration up` (never `db reset`); no data change, no backfill, nothing for the app a member
   still has cached (it ignores unknown fields; `set_*` RPCs are new). Rollback: a down is not kept in this repo; the
   additive change is safe to leave if the UI is reverted.

## 8. App work (for the PRs)

- **Data layer** (`app/data/`, framework-free): `more.ts` (+ `READING_FORMATS`, `PETS`, `SUB_RANGES`, `subRangeOf(n)`,
  `petsValid`), `draft.ts` (`MoreValues` + the four; a draft kept from before has none → defaults, as for `reado`),
  `checks.ts` (`checkMore`: keys, `none` alone, number 0–9999 and range agreement), `profile.ts`/`members.ts` (rows,
  `set_autobuy_authors` through the queue), `authorSearch.ts` (like `bookSearch.ts`: debounce, abort, merge the free-text
  row), `matching.ts` (`autobuy` reason).
- **UI**: `StepMore.vue` gets the four sections at the places in the mock; `profile-edit/` gets the rows and sheets;
  a new `wizard/AuthorRowsInput.vue` (the box of rows + dashed „Autor:in hinzufügen“, ~`ScreenRowsInput`) and
  `wizard/AuthorSearchPalette.vue` (~`ScreenSearchPalette`: avatar rows instead of covers); `ProfileBody.vue` gets the
  four facts rows (`FORMAT`, `SUB`, `AUTO-BUY`, `HAUSTIERE`; a row only when something is there; „Keine“ shows as a
  row, an unanswered field as nothing). Copy in `app/copy/more.ts`, `matching.ts`. Test ids `wizardMore.format.<key>`,
  `wizardMore.pet.<key>`, `wizardMore.subRange.<key>`, `wizardMore.subCount`, `wizardMore.author.*`,
  `profile.format|sub|autobuy|pets`.
- **Layer:** one additive icon `paw` in `UiIcon` (24-grid, hairline; the mock draws it) listed in
  `web/layers/ui/README.md`. Nothing else new: `UiPill` (`radio` for SuB-Höhe), `UiField` (`inputmode="numeric"`),
  `UiRow`/`UiRowGroup`, `UiSheet`, `UiAvatar` are as they are.
- **Docs:** `docs/parity.md` (states, errors, ids per field), SPEC.md §4.2 (the „Mehr über dich“ list), `web/layers/ui/README.md`.

## 9. Test plan

- **pgTAP** `supabase/tests/profile_fields_r8_test.sql`: key/shape checks (unknown format key, duplicate, `none` +
  `dog`, sub number vs range mismatch, 87 ↔ `50_100`, boundaries 19/20/49/50/199/200, 10 000 refused); the table
  (`set_autobuy_authors`: 11 refused, duplicate by key and by folded name refused, bad key shape refused, order kept,
  atomic on error, empty clears); RLS (another member cannot `select` the rows, nor write; `member_profile` shows them
  to a visible member and not for a blocked/banned/hidden/incomplete one; the Orga via `admin_member`); cascade on
  deletion; **matching** (shared picked author → reason `autobuy`; „Hoover, Colleen“ vs „Colleen Hoover“; a typed name
  meets a picked one; both-keyed different keys do not match; one side empty → no field, no reason, score unchanged;
  the book-`author` reason is dropped for the same author; at most two reasons; rarity: a niche author outweighs a
  blockbuster one). Extend `data_export_test.sql` (+4), `account_deletion_test.sql` (+1), `matching_test.sql` (one
  untouched-score regression: members without the field score exactly as before).
- **Vitest** (`web/tests/`): `more.test.ts` (keys, labels, `subRangeOf`), `draft.test.ts` (old draft loads), a
  profile-fields data-layer test against the local stack (round trip of all four through the queue, own + other member),
  `matching-copy.test.ts` (sentences, `aboutHer`), `author-search.test.ts` (catalog parsing against recorded Open
  Library answers: dedupe, noise drop, ranking, `*` fallback, empty on failure; the `books` function with the stub
  `BOOKS_OPENLIBRARY_BASE` for the new mode, gate `books_allowed`), `legal.test.ts` (Datenschutz mentions the new data
  and the author search).
- **e2e**: no new flow (AGENTS.md: a new screen joins an existing one). Add one step to the existing profile-edit /
  wizard flow: tap a format chip, a pet chip, a SuB range and type a number, open the author palette and use the
  free-text row („… so eintragen“, no network), save, see the four rows on Mein Profil. Open Library itself is covered
  by the function test with the stub. Run `pnpm e2e` with a distinct `TEST_DOMAIN`.
- **Design/build gates:** `node design/build.mjs --check`, `pnpm --dir web build`, whole Vitest suite, `pnpm e2e`.
- **Screens:** Playwright shots at 390×844 in Papier and Blau for the PRs (wizard step, edit rows + sheets, palette, both
  profiles), against the real components this time.

## 10. Size and split

About **2 000–2 500 lines**, of which ~60 % is re-declared SQL functions and tests; the new logic is small.

| Part | Lines (≈) |
|---|---|
| Migration (columns, table, RPC; member_profile/admin_member/export/matching re-declared) | 650 |
| `books` function author mode + `catalog.ts` + stub tests | 250 |
| pgTAP (new + extended) | 350 |
| Data layer + copy + Vitest | 450 |
| Vue: `StepMore` sections, edit rows/sheets, `ProfileBody` rows, `AuthorRowsInput`, `AuthorSearchPalette` | 600 |
| Docs (parity, SPEC, README, scoring, Datenschutz) | 150 |

Two PRs, so the cheap and certain part ships first: **A** — the three column fields end to end (migration part 1,
`member_profile`/`admin_member`/`export` additions, chips, rows, profile facts, Datenschutz bullet 1) ≈ 900 lines, one
worker-day; **B** — the authors end to end (table + RPC + matching + function mode + palette + Datenschutz bullets 3,
`scoring.md`) ≈ 1 400 lines, 1–1.5 worker-days, and the only part that talks to Open Library. A has no dependency on B
(the `export`/`member_profile` rebuild in B starts from A's definitions, so B rebases on A).

## 11. Libellus first: what was taken over, where it deviates (owner rule r4)

- **Chips** = Libellus `components/ui/Pill.vue` (hairline pill, ink when pressed), already the layer's `UiPill`: taken
  over unchanged for Lese-Format, SuB-Höhe (`radio`) and Haustiere. Deviation: the animals carry a leading emoji
  (`aria-hidden`; the word stays the label). Libellus' pills have words and a count only.
- **Search palette** = Libellus `components/shell/SearchOverlay.vue` as `BookSearchPalette.vue` already ports it (page
  blurred and veiled behind, card above the keyboard, query row at the bottom with the lamp-coloured glyph, best hit
  next to it, „… so eintragen“, Abbrechen). Deviation: the result row has Libellus' `BookLine` shape with an initials
  avatar (`UiAvatar`) where the cover is, the best-known work as the caption and „47 WERKE“ in the mono line where
  Libellus has the year. **Libellus has no author search**, so the data source is Bookretreats' own.
- **Rows** in Profil bearbeiten = Libellus `Row`/`RowGroup`/`Segmented` (as today); sheets = `UiSheet`; number = `UiField`
  with a mono figure and a unit; the author list = the Buchlisten-Kasten of the wizard (Bookretreats'), with names.
- **Profile** = Bookretreats' `dl.facts` (after Libellus' book-page facts list): four more rows, no new component.
- **New to the layer:** icon `paw` only.

## 12. Not done on purpose / open

- **Pets, format and SuB-Höhe in matching.** Cheap to add later as one small reason each (`pets`: „Ihr habt beide eine
  Katze 🐱“, weight ≈ 0.5, like drinks/emojis); left out because the brief counts only the authors and a pet is not a
  reason to suggest two people.
- **A filter in Friends by format/SuB** is not planned.
- **Open Library as a single point of failure** is acceptable (free text always works, nothing blocks saving); a
  second source (Wikipedia, Apple has no author search) is not worth it for ~50 readers.
- **Author photos/links** (Open Library has `OL…A` pictures) are out; the initials avatar is the design.
- **Decision for the owner:** whether others see the exact SuB number (proposal: yes), and the 10-author limit.
