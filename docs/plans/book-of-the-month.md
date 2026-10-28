# Buch des Monats: one shared list a month (plan)

Plan only, nothing built. Request: a member, through Nina (2026-10): „Wie wäre es, wenn wir alle einmal im Monat in eine gemeinsame Liste
unser liebstes Buch des Monats aufschreiben könnten? Um das ‚Bookretreat-Buch des Monats‘ zu sehen oder auch Leute mit ähnlichem Geschmack oder
Inspiration für neue Bücher zu finden.“ Read with SPEC.md §4.5 (the three piles), §4.7 (Feed, book posts, polls), §7 (book search, covers),
[groups.md](groups.md) (the Orga's numbers-only stance, D25 for the base), [docs/matching/scoring.md](../matching/scoring.md) (when two titles are one book).

**Words used here.** A **pick** (Wahl) is the one book a member names for a month. The **month's list** is every pick of that month.
The **Buch des Monats** is the book named most once the month is over. Months are Berlin months (`Europe/Berlin`).

## Open questions

All of them are at the end, under [Fragen an den Owner](#fragen-an-den-owner), each with the plan's default. The body is written as if he says „y“.

## The recommendation in five sentences

Each member names one book a month (from the book search, with our stored cover, and an optional sentence why), can change it until the month
ends, and sees everybody's picks live, grouped by book, most named first. The Feed carries one quiet strip that leads to the page
`/feed/buch-des-monats`; no new tab, no Feed post. On the 1st an hourly job freezes last month's count: the book named by most members (at least
two) is the „Buch des Monats Oktober“, a tie shares the title, and one push says so. From any pick she opens the book sheet she knows (Klappentext,
„In <App> öffnen“) with a new „Auf meinen SuB“, and the page shows her, only her, up to three members who chose like her. Everything is visible to
members by the app's usual rule (finished profile, no block, no ban, no hidden admin); the Orga sees numbers only.

## What exists and is reused

| Piece | Where | Used for |
|---|---|---|
| Book search (Apple Books + Open Library through the Edge Function `books`) | `components/wizard/BookSearchPalette.vue` on `UiSearchPalette`, `data/bookSearch.ts` | picking the book; „„…“ so eintragen“ stays possible |
| Cover pipeline (our copy in the public bucket `covers`) | `keepCover(source)` in `data/feed.ts` / `data/profile.ts`, function `{store}` | the pick's cover; no phone ever asks Apple |
| ISBN and Klappentext from the pick | `BookSuggestion` → `feed_book_posts.book_isbn/blurb` pattern | the book sheet's text and „In <App> öffnen“ |
| Book sheet | `components/profile/BookSheet.vue`, `data/bookLinks.ts` | tap on a book; gains „Auf meinen SuB“ |
| Shelf hint („Steht auch auf deinem SuB“ / „Eines deiner Lieblingsbücher“) | Feed book posts, computed on her phone | under a book in the list |
| One book = one key (folding, `book_aliases`, trigram per author) | `matching_fold`, `matching_author_key`, `20270311120000_matching_titles.sql` | grouping picks of the same book |
| SuB-Leichen (`books.kind = 'sub'`, ≤ 10) | `set_books`, Mein Profil's „+“ | „Auf meinen SuB“ |
| Visibility (`member_visible`, `visible_between`, set-based readers like `feed_reactions_readable`) | Feed migrations | who sees which pick |
| Push pipeline (`push_enqueue` set-based, `{event_ids}`, `push_wanted`, `notification_prefs`, payload copy) | G5, `supabase/functions/push/payload.ts` | reminder and result |
| pg_cron (`feed-polls-close` pattern; reads ask the clock themselves) | `20270331120000_feed_polls.sql` | closing a month |
| Reports with an excerpt (`report_feed_item`, `item_kind`) and the Orga's hide | Feed F2 | a pick's sentence or a typed title |
| Orga figures (`OrgaGroupStats`, `admin_group_stats()`) | Orga Übersicht | the same block for picks |
| Base: `UiCover`, `UiAvatarStack`, `UiSheet`, `UiRowGroup`/`UiRow`, `UiEmptyState`, `UiSwitchRow`, `UiTextArea`, `UiButton` | `@fabkho/ui` v0.10.0 | every screen here; **no new base component expected** (if a cover fan for the strip turns out generic, it goes to the base first, D25) |

## Where it lives

- **Not a tab.** Members have four tabs, admins five (`tabCompact`); a monthly list does not earn one. There is no „Lesen“ tab (`lesen.vue` is a buddy read).
- **The Feed** is where the community's books already are. One **strip** under the pinned card (first in the list without one), in both
  „Alle“ and „Nur Freunde“: a raised row with up to three covers fanned (the most named), the eyebrow „BUCH DES MONATS · OKTOBER“ and one line:
  „12 haben gewählt · Deins fehlt noch“ / „Du hast ‚Effi Briest‘ gewählt“ / „Sei die Erste“. In the first seven days of a month it shows last month's
  result instead („Buch des Monats September: ‚Altes Land‘“, the winner's cover) with „Oktober: jetzt eintragen“. A tap opens the page. Not a post:
  no reactions, no comments, never pinned.
- **The page** `/feed/buch-des-monats` (`?monat=2026-09` for a past month; a static route beats `[id]`). Top bar „Feed“ back, title „Buch des Monats“.
- **Her profile** shows nothing in the first release; her picks as a shelf is W7, if wanted (Frage 13).

## What a member sees

**The current month** (mobile first, one column, mock in W1):

1. Head: eyebrow „OKTOBER · NOCH 5 TAGE“ (mono), the serif title „Buch des Monats“. Her pick as a row (cover `sm`, title, author, her sentence in the
   serif italic, „Ändern“) or, without one, the one primary button „Dein Buch eintragen“ and „Welches Buch hat dir diesen Monat am besten gefallen?“.
2. „Bisher genannt“ (eyebrow, „12 Mitglieder“ at the right): one row per book, most named first, then newest: cover `sm`, title in the serif, author,
   „3×“ in mono, the pickers' faces (`UiAvatarStack`, three and „+2“), the shelf hint under it. Her own book carries „Auch deins“ in accent ink.
   A tap opens the **book's sheet**: the book (cover `xl`, Klappentext, „In <App> öffnen“, **„Auf meinen SuB“**) and „Genannt von“: one row per member
   (face, name, her sentence), a tap opens her member sheet (Verbinden is there, as everywhere).
3. „Ähnlicher Geschmack“ (only with something to say; § Similar taste).
4. „Frühere Monate“: one row per closed month, „September · ‚Altes Land‘ · 5×“ (or „Gleich beliebt: …“ / „Kein klarer Favorit“) → `?monat=`.
5. Empty month: `UiEmptyState` „Noch hat niemand gewählt.“ / „Fang du an: Welches Buch war dein liebstes im Oktober?“ / „Dein Buch eintragen“.

**The pick sheet** (`UiSheet` „Dein Buch des Monats“, action „Eintragen“ / „Sichern“ top right): the book as a row with „Ändern“ or „Buch suchen“
(the `BookSearchPalette` over the sheet; a pick takes title, author, cover source, ISBN, Klappentext; „so eintragen“ a title only), „Warum? (optional)“
(`UiTextArea`, 140, counter), the note „Alle Mitglieder sehen dein Buch. Ändern kannst du es bis zum 31. Oktober.“; for an existing pick a quiet
„Doch keins“ (danger, `UiConfirm`).

**A closed month**: the head says „Buch des Monats September“; the winner as a raised card (cover `lg`, title, author, „von 5 Mitgliedern genannt“).
A tie (2–3 books): the covers side by side, „Gleich beliebt“. No winner: „Diesen Monat hatte jede ihr eigenes Lieblingsbuch.“ Then the month's
list, read-only. Members who were banned or deleted since are gone from the list; the frozen count stays (it names nobody).

**Accessibility (WCAG 2.2 AA):** every row is one button named in words („Effi Briest von Theodor Fontane, 3-mal genannt, von Lena, Sofia und
Greta“); faces are `aria-hidden` inside it; „3×“ reads „3-mal“; the strip is a link named with its line; 44 px targets, text at 200 % reflows
without cutting; the countdown is text, never a ring; the sheet's counter is announced politely at 20 left; Reduce Motion stops the fan's arrival.

## The monthly cycle

- **Open**: from the 1st, 00:00, to the last day, 23:59:59 Berlin. **One pick per member and month**, any book she liked best this month (the app
  does not check when she read it).
- **Change** any time while open (book or sentence); **„Doch keins“** removes it. After the end nothing changes; a past month cannot be filled in.
- **Who may pick:** a finished profile, not banned, not an admin with a hidden profile (as for posting).
- **The end**: reads ask the clock (like polls), so the month is closed at 00:00 sharp. The hourly job `book_month_tick()` then freezes it once
  (`book_month_results`): every pick of members not banned and not hidden then, grouped by book key, counted.
- **The Buch des Monats** is the book with the most picks, **at least two**. **A tie shares the title** (two or three books, „Gleich beliebt“);
  more than three tied at the top, or no book with two picks: no title, the list stands alone. No tie-breaker by time (earliest would reward
  speed, not taste).
- **First month** is the month W4 ships; nothing back-filled.

## Visibility

- **A pick is seen by every member who may see its author** (`member_visible` both ways: finished profile, no block either way, not banned, not a
  hidden admin). No „Nur Freunde“: the month's list is the community's, and a friends-only pick would make the shared count a riddle.
- **Live counts are per viewer** (a book's „3×“ counts the picks she may see, like poll counts and joiners). **The frozen result is global** (the
  same title for everybody); it carries a count and covers, never names, so a blocked member's pick inside it says nothing about her.
- **A block** hides both ways at once; an unblock brings the picks back. **A ban** takes her picks out of every list at once and out of the count of
  a month still open; a month already frozen keeps its number. **A hidden admin** neither picks nor shows.
- **Her sentence** is the only free text; report and Orga hide as for a Feed comment (below).

## Similar taste, without the creepy feel

Section „Ähnlicher Geschmack“ on the page, **only for her** (the note „Nur du siehst das.“), up to three members, only members she may see and is
not yet connected with or asked (as „Vielleicht passt ihr zusammen“ leaves them out). Reasons, strongest first, one line each, worded about the
other member like matching's `aboutHer`:

- „hat wie du schon zweimal dasselbe Buch gewählt“ (two or more shared picks, any months),
- „hat diesen Monat auch ‚Effi Briest‘ gewählt“,
- „mag auch Bücher von Jane Austen“ (same author this month or her pick's author among the other's picks).

A tap opens the member sheet; „Verbinden“ is there, nothing new. Never a score, never a ranking, never „Match“, no push to the other member, nothing
stored: computed per call (`book_month_similar()`), so it disappears with a block. With no reason the section is not there (no „Niemand wie du“).

## Inspiration: „Auf meinen SuB“

In the book sheet (and so everywhere the sheet opens: this page, Feed book posts, a member's Lieblingsbücher): **„Auf meinen SuB“** adds the book
to her SuB-Leichen with title, author, our cover, ISBN and Klappentext (new `add_sub_book`, appending at the end). Already there (same book key):
the button reads „Steht auf deinem SuB“, disabled with that text. Full (10): „Dein SuB ist voll (10 Bücher).“ with „SuB bearbeiten“ → Profil
bearbeiten. A small check flies to the Profil tab (MOTION.md's existing „flight“, none under Reduce Motion). Not on her own pick, not for „Nicht meins“.

## Notifications

One new group in Einstellungen, eyebrow „Buch des Monats“, two `UiSwitchRow`s, **both on**:

| Kind | To whom | When | Title | Body | Tap | Tag |
|---|---|---|---|---|---|---|
| `book_month_reminder` | finished, not banned, not hidden, a device, **no pick this month**, switch „Erinnerung“ on | once a month, 3 days before the end, 18:00 Berlin | „Buch des Monats“ | „Noch 3 Tage: Welches Buch war dein liebstes im Oktober?“ | `/feed/buch-des-monats` | `book-month` |
| `book_month_result` | the same members (with or without a pick), switch „Ergebnis“ on | the 1st, 10:00 Berlin, **only with a winner** | „Buch des Monats Oktober“ | „‚Effi Briest‘, von 5 Mitgliedern genannt.“ · tie: „‚Effi Briest‘ und ‚Altes Land‘, gleich beliebt.“ | `/feed/buch-des-monats?monat=2026-10` | `book-month` |

No actor, so no block check; one set-based insert and one function call per send (`{event_ids}`, G5). No push when somebody picks, or picks the same
book as her: the page is enough, and a „Lena hat auch …“ push would be exactly the creepy kind. The tick stamps `reminded_at` / `result_pushed_at`,
so a late or repeated run sends nothing twice; a month that ships after its reminder day sends none.

## Orga

Übersicht gains a block „Buch des Monats“ like „Gruppen“ (`admin_book_month_stats()`): four figures, not links — „Genannt im Oktober“ (picks so
far), „Verschiedene Bücher“, „Mitgemacht im September“, and the last winner's title with its count (members see it anyway). **Never who picked
what**, no list, no member page entry. A reported pick reaches Meldungen like a Feed comment: the book and the sentence as the excerpt at report time
and now, the reported member as every report names her; the Orga hides the pick („Ausblenden“: out of every list and every open count, logged in the
Protokoll, the author sees it greyed with the sentence „Die Orga hat dein Buch des Monats ausgeblendet.“ and may name another book) or shows it again.

## Datenschutz

A new paragraph (W8, before release): what is stored (month, book, cover copy, ISBN, Klappentext, her optional sentence), who sees it (every member
by the usual rule; the Orga only numbers, and a reported pick's text), that the month's result keeps only counts and books after she leaves,
that „Ähnlicher Geschmack“ is computed and never stored, the two pushes and their switches, the export (her picks) and the deletion (her picks
go with her account; frozen counts stay). The book search's existing sentence covers the search.

## Data model

Migration `…_book_month.sql`; `set lock_timeout = '3s'` at the top (it touches `reports`, `push_events`, `notification_prefs`).

```
book_month_picks   month date (the 1st, Berlin), member_id → profiles cascade, title 1–200, author ≤ 80, cover (path in `covers`),
                   isbn, blurb ≤ 2000, note ≤ 140, book_key, author_key (trigger: matching_fold / book_aliases / matching_author_key),
                   created_at, updated_at, hidden_at, hidden_by        -- pk (month, member_id); index (month, book_key)
book_month_results month pk, closed_at, pick_count, member_count, winners jsonb ([{title, author, cover, count}], 0–3),
                   reminded_at, result_pushed_at
notification_prefs (+) book_month_reminder, book_month_result (default true)
push_events.kind   (+) 'book_month_reminder' | 'book_month_result'
reports            (+) item_kind 'book_pick', pick_month (with reported_id = the member), excerpt
```

RLS on both new tables, **no grant, no policy**: every read and write is a security-definer function (the Feed's pattern). Grouping key: a
trigram merge of two typed titles by the same author (scoring.md's ≥ 0.6) is done by the read, not stored, so a fix to `book_aliases` regroups at once.

**RPCs**

| Function | Who | What |
|---|---|---|
| `book_month(p_month date default null)` | member | one call per page: month, `closes_at`, `closed`, my pick, `pick_count`, books (title, author, cover, count, first three pickers, `mine`), winners (closed), the list of closed months with winners |
| `book_month_pickers(p_month, p_book_key)` | member | the book's sheet: every visible picker (id, name, face, note) |
| `book_month_strip()` | member | the strip: current count, her pick, three covers, and last month's winners during days 1–7 |
| `set_book_month_pick(title, author, cover, isbn, blurb, note)` | member | upsert for the open month; `book_month_closed`, `book_month_profile` (unfinished, hidden), `book_month_invalid`, a cover only from `covers` |
| `clear_book_month_pick()` | member | deletes hers for the open month |
| `book_month_similar()` | member | up to three (member, reason, book or author), set-based, visible and unconnected only |
| `add_sub_book(title, author, cover, isbn, blurb)` | member | appends to `books` kind `sub`; `books_sub_full`, idempotent on the book key |
| `report_book_pick(member, month, reason, note)` | member | the shared 5 per 24 h |
| `admin_hide_book_pick` / `admin_unhide_book_pick` | admin | logged (`book_pick_hide` / `_unhide`) |
| `admin_book_month_stats()` | admin | the four figures |
| `book_month_tick()` | pg_cron hourly (`book-month-tick`, `7 * * * *`) | freeze closed months, the reminder, the result push; idempotent |

Readers are set-based (`book_month_picks_readable(month)`: the viewer's side once, authors filtered by joins as `feed_reactions_readable` does),
one call per screen, so 50 members × a month's picks cost nothing on Micro. `export_my_data` lists her picks; `profiles_before_delete` needs nothing
(cascade). `push_wanted` / `push_delivery` gain the two kinds (no actor; switch, device, finished, not banned).

**pgTAP** (`supabase/tests/book_month_test.sql`): one pick per month, change and clear, refused when closed (clock mocked), unfinished/hidden/banned
refused; visibility per viewer (block both ways, ban, hidden admin, unfinished); per-viewer counts vs. the global freeze; grouping (case, umlauts,
alias, same-author typo, different authors never merged); winner rules (min 2, tie of 2 and 3, four tied = none); freeze once; reminder only without
a pick, once; result only with a winner, once; switches; `book_month_similar` (never herself, never connected, never blocked); `add_sub_book`
(append, full, idempotent); report + hide + unhide + log; Orga stats name nobody; export; deletion. Plus `audit_advisors_test.sql` (indexes,
`search_path`) and `push_test.sql` unchanged otherwise.

## Work packages

Each one PR (migration + pgTAP / data + store / UI / docs as commits), `pnpm --dir web build` and the touched Vitest files run locally, **no e2e**
(every rule is pgTAP, every screen state Vitest; no Actions run by hand). Tier = the coordinator's tiers (hard / normal / simple).

| # | Package | Tests | Size | Tier |
|---|---|---|---|---|
| **W1** | **Mock**: `docs/design-sketches/book-of-the-month.html` + phone PNGs (strip in both states, open month with and without her pick, pick sheet, book sheet with „Auf meinen SuB“, closed month: winner, tie, none; Orga block), both themes. Owner looks before W4 | renders | S, ~0.5 d | normal |
| **W2** | **Database**: tables, key trigger, the member RPCs, readers, `book_month_tick()` freeze, `add_sub_book`, export, cron | pgTAP above (all but push/report) | M, ~1.5 d | hard |
| **W3** | **Push and switches**: two kinds, prefs, `push_wanted`/`push_delivery`, tick's reminder and result, `payload.ts` copy, Einstellungen group | pgTAP push cases; Vitest payload, settings | S, ~1 d | normal |
| **W4** | **Web, the page**: `data/bookMonth.ts`, `stores/bookMonth.ts`, `copy/bookMonth.ts`, the strip in the Feed, `/feed/buch-des-monats` (open, closed, empty, error, skeleton), pick sheet on `BookSearchPalette` + `keepCover`, the book's sheet, parity entry | Vitest store, mappers, strip and page states, axe-style label checks | M, ~2 d | normal |
| **W5** | **Inspiration and taste**: „Auf meinen SuB“ in `BookSheet` (everywhere), „Ähnlicher Geschmack“, „Frühere Monate“ | Vitest sheet states (there, full, own), section wording | S, ~1 d | normal |
| **W6** | **Moderation and Orga**: `report_book_pick`, hide/unhide, Meldungen row and detail, the author's greyed pick, Übersicht block | pgTAP report/hide/stats; Vitest Orga block | S, ~1 d | normal |
| **W7** | *(Frage 13)* **Profile shelf** „Bücher des Monats“ (her last 12 picks, `ProfileShelf`, via `member_profile`) | pgTAP visibility; Vitest body | S, ~0.5 d | normal |
| **W8** | **Docs and words**: SPEC §4.7 and §5, parity (page, strip, sheets, push table, Einstellungen, Orga, Meldungen), Datenschutz, „Was ist neu“ note, the Guide if it lists Feed features | — | S, ~0.5 d | simple |

**Order:** W1 ∥ W2 → W3 ∥ W4 → W5, W6 → W8 → release (W2–W6, W8 together). W7 after, if wanted. ~8 worker days.

## Risks

- **One book, many spellings.** Editions, translations and typed titles split a book's votes. Mitigated by matching's folding, aliases and the
  same-author trigram; the search makes most picks identical anyway. A missed pair is fixed by one `book_aliases` row, no deploy (scoring.md).
- **A thin month.** Ten members, ten different books: no winner. The page says so warmly and the list is still the inspiration; the minimum of two
  keeps a single vote from being „the Buch des Monats“.
- **Pressure and comparison.** No streaks, no „X hat noch nicht gewählt“, no member counts on anybody's profile, one reminder a month and only
  without a pick, both switches off in one tap.
- **Bandwagon** from live counts: accepted for a reading circle (seeing what others loved is the point); Frage 6 hides counts until the end if the
  owner prefers.
- **A free-typed title or sentence that hurts**: report and hide, as for Feed comments.
- **Time zones**: all month math in `Europe/Berlin` in the database (`(now() at time zone 'Europe/Berlin')::date`); the phone only shows it.
- **Database CPU**: one set-based read per screen; similar taste reads one month's and one member's picks. Negligible.

## Follow-ups (not in this plan)

- „Wer liest mit?“ from the winner: the composer with the book prefilled.
- Picks as a matching reason in „Vielleicht passt ihr zusammen“ (Frage 14).
- A year's review in December („Eure Bücher 2027“).

## Fragen an den Owner

Answer „y“ to take every default, or the number and your choice.

1. **Ort:** a strip in the Feed and its own page `/feed/buch-des-monats`; no new tab, no Feed post. *Default: ja.*
2. **Was zählt:** „das Buch, das dir diesen Monat am besten gefallen hat“, any book, no check when she read it. *Default: ja.*
3. **Ändern:** any time until the month ends, and „Doch keins“ removes it. *Default: ja.*
4. **Frist:** the last day, 23:59 Berlin, no grace days into the next month. *Default: ja (alternative: until the 3rd of the next month).*
5. **Gewinner:** most picks, at least two members on the same book; a tie of two or three shares the title; more than three tied, no title. *Default: ja.*
6. **Zahlen live:** everybody sees each book's count during the month, the list sorted by it. *Default: ja (alternative: counts only after the month, like polls).*
7. **Sichtbarkeit:** every member with a finished profile sees every pick (blocks, bans, hidden admins as everywhere), no „Nur Freunde“. *Default: ja.*
8. **Ein Satz „Warum?“** (optional, ≤ 140), reportable, the Orga can hide it. *Default: ja.*
9. **„Ähnlicher Geschmack“:** only she sees it, at most three members she is not connected with, no push to anybody, nothing stored. *Default: ja.*
10. **„Auf meinen SuB“** adds to her SuB-Leichen (≤ 10, visible on her profile), in every book sheet (here, Feed, profiles). The pile is called
    „Gekauft, aber noch nicht gelesen“, so a book she only wants to read stretches it a little. *Default: ja (alternative: a private „Merkliste“,
    a new list and about a day more).*
11. **Erinnerung:** one push 3 days before the month ends, 18:00, only without a pick; switch on by default. *Default: ja.*
12. **Ergebnis-Push:** on the 1st, 10:00, only when there is a winner; switch on by default. *Default: ja.*
13. **Profil:** her picks as a shelf „Bücher des Monats“ on her profile, after the release (W7). *Default: ja.*
14. **Matching:** picks are no reason in „Vielleicht passt ihr zusammen“ for now. *Default: ja (keep out; a follow-up).*
15. **Orga:** four numbers and the last winner, never who; a reported pick shows its text like a Feed report. *Default: ja.*
16. **Name:** „Buch des Monats“ in the app and pushes; „Bookretreats-Buch des Monats“ only in the „Was ist neu“ note. *Default: ja.*
17. **Start:** the first month is the month it ships, nothing filled in backwards. *Default: ja.*
