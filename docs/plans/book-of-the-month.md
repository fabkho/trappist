# Buch des Monats: a Feed post and a month-end question (plan, v2)

Plan only, nothing built. Request: a member, through Nina (2026-10): „Wie wäre es, wenn wir alle einmal im Monat in eine gemeinsame Liste
unser liebstes Buch des Monats aufschreiben könnten? Um das ‚Bookretreat-Buch des Monats‘ zu sehen oder auch Leute mit ähnlichem Geschmack oder
Inspiration für neue Bücher zu finden.“ The owner's shape (2026-10-30), which replaces v1 (own page, Feed strip, monthly winner): **a Feed post**,
a „fancy book post“ built on the Feed's book posts (r10-feed-book), and **a question in the last days of a month** that leads to it.
Read with SPEC.md §4.7 (Feed, book posts), [feed.md](feed.md), docs/parity.md („Feed“, „Lesestand teilen“), docs/DESIGN.md (§6 Feed card, §11).

**Words used here.** A **Buch-des-Monats-Beitrag** (BdM post) is a book post with a month: her favourite book of that month, her stars and a short
„Warum“. The **window** is the last three days of a month (29.–31. Oktober; 26.–28. Februar, 27.–29. in a leap year). Months are Berlin months.

Everything the owner should decide is at the end, under [Fragen an den Owner](#fragen-an-den-owner), each with a default. The body is written as if
he says „y“.

## In five sentences

In the window, when she opens the app, one calm sheet asks „Dein Buch des Monats?“ and offers her own recent book posts as one-tap picks, plus the
book search. She gives stars and one or two sentences why, and it is posted to the Feed for all members as a book post marked „Buch des Monats ·
Oktober“, drawn distinct from a normal book post. The question comes at most once a day and never again once she posted or said „Diesen Monat
nicht“; it never stacks on another start sheet and there is no grace into the next month. A tap on the mark opens „Bücher des Monats Oktober“: every
book of the month once, most named first, with the faces. Reactions, comments, reports, blocks and the Orga's hide are the Feed's, unchanged.

## Mock-ups (choose one per row)

PNGs in [book-of-the-month/](book-of-the-month/) (390 × 844 @2x, Papier and Blau; source `docs/design-sketches/book-of-the-month.html`, rendered
by `book-of-the-month-shots.mjs`).

| | A | B | C |
|---|---|---|---|
| **The question** | `prompt-a-*`: bottom sheet, her last three book covers as one-tap picks + „Suchen“; „Später“, „Diesen Monat nicht“ | `prompt-b-*`: full screen, a fan of three covers others chose, large serif „Der Oktober ist fast vorbei.“, faces „Mira, Lena und 9 weitere haben schon geteilt“ | `prompt-c-*`: no interruption; a lit banner above the Feed's posts for the window, „Buch auswählen“ / „Diesen Monat nicht“ / ✕ |
| **Sharing** | `composer-a-*`: one sheet: book row, five stars, „Warum dieses Buch?“ (280), note | `composer-b1-*`, `composer-b2-*`: two steps: „Welches Buch war es?“ (her posts first, then the search), then cover `xl`, stars, „Warum empfiehlst du es?“ | — |
| **The post** | `post-a-*`: the normal card with an `accentSoft` band on top, „Buch des Monats · Oktober“, „Alle 12 ›“ | `post-b-*`: the card on `accentSoft` (a lit card), the mark as a chip, cover 116 px centred, stars, the Warum in serif italic | `post-c-*`: editorial: kicker „Miras Buch des Monats · Oktober“, the Warum as a large serif pull quote, the book row under a hairline, the byline at the foot |
| **The month** | `month-list-*` (D, core, one variant): sheet „Bücher des Monats“, one row per book, faces and „3×“, „Auch deins“ | | |

Each post variant stands above a normal „Gerade beendet“ post for contrast. All stay inside DESIGN.md: tokens only, one accent, no gradient, no
glow (the pinned card keeps the only light), no ✦ and no bow; the mark's icon is a new rosette on the 24-grid (`award`), the one new glyph.
**Defaults: question A, sharing A, post C** (reasons in Fragen 1–3).

## What exists and is reused

| Piece | Where | Used for |
|---|---|---|
| Book posts (`feed_posts.kind = 'book'`, `feed_book_posts`, status `finished`: `rating` 1–5, `verdict`) | `20270420120000_feed_book_posts.sql`, `create_post(… p_book)`, `feed_book(post)` | the post itself: a BdM post **is** a `finished` book post with a month |
| Composer fields, book search, cover pipeline | `components/book/BookFields.vue`, `wizard/BookSearchPalette.vue`, `keepCover` in `data/feed.ts` | the sharing sheet (the book row, the stars radiogroup) |
| The card | `FeedPostCard.vue`, `book/BookReadingCard.vue` | the highlighted card is a variant of these, props only |
| Book sheet | `profile/BookSheet.vue` | a tap on the cover, as for every book post |
| Start sheets | `ShellUpdateSheet` (app.vue), `ShellWhatsNewSheet` (`useWhatsNew().check()` in `layouts/tabs.vue`), the group invitation (`feed.chatPrompt`, from a push) | the order rule below |
| Feed moderation | `report_feed_item`, the Orga's hide, `delete_post`, blocks | nothing new: it is a Feed post |
| One book = one key | `matching_fold`, `matching_author_key`, `book_aliases` | grouping the month's books |
| Base | `UiSheet`, `UiCover`, `UiAvatarStack`, `UiTextArea`, `UiButton`, `UiRow` (`@fabkho/ui`) | every screen; no new base component |

## The question

**Who:** a member with a finished profile, not banned, not hidden (who may post at all), the Feed not locked.

**When it may appear** (all of these):

1. Berlin today is in the window of this month.
2. She has no BdM post this month (deleted ones do not count) and has not said „Diesen Monat nicht“ this month (both from the database).
3. Not already shown today on this device (`bookretreats.bookMonth.shown` = the Berlin date) — „Später“ therefore means „morgen wieder“; at most
   three times a month.
4. **An opening of the app:** a cold start, or back in the foreground after 60 min or more.
5. On a tab's root (Karte, Friends, Feed, Profil, Orga), not on a pushed screen (chat, post page, wizard), **not when the start came from a push
   or a deep link** (she came for something else).
6. **No other start sheet this opening.** Order, one at most: ① „Neue Version verfügbar“ (update) → ② „Was ist neu“ → ③ the group invitation of a
   push → ④ Buch des Monats. If ①–③ showed, ④ waits for the next opening. The push offer and the install hint are inline cards (Inbox, wizard's
   done screen), never sheets, so they do not compete. A pure function `startSheet(now, state)` in `utils/startSheets.ts` decides, Vitest-tested.
7. 1.2 s after the tab is painted, never while the keyboard is up or another sheet is open.

**Its words** (prompt A; du, warm, short, no exclamation mark):

- eyebrow „OKTOBER · NOCH 3 TAGE“ („NOCH 2 TAGE“, „NUR NOCH HEUTE“), title „Dein Buch des Monats“,
- „Der Oktober ist fast vorbei. Welches Buch hat dich diesen Monat am meisten begeistert? Empfiehl es den anderen.“
- „Zuletzt bei dir im Feed“: up to three covers of her own book posts of the last 60 days (any status; one tap = that book prefilled), then
  „Suchen“ (the book search); without posts only the search button „Buch auswählen“.
- „Später“ (plain) and „Diesen Monat nicht“ (plain, faint). A swipe down, the scrim, Escape = „Später“.

**After the window** (the 1st of the next month): nothing. No question, no BdM post for the past month (no grace, Frage 5). The banner of variant C,
if chosen, disappears with the window.

**Other way in:** in the window, the composer's book kind has a sixth status pill „Buch des Monats“ (only while she has none this month), which
turns the fields into the sharing sheet's. Outside the window the pill is not there.

## Sharing (composer A)

`UiSheet` „Buch des Monats“, „Abbrechen“ / „Teilen“: the line „Dein Buch des Monats Oktober. Es steht im Feed, hervorgehoben, für alle
Mitglieder.“; **Buch** (the row with „Ändern“, or „Buch suchen“; „so eintragen“ keeps working, without cover); **Deine Bewertung** (the five stars
of `BookFields`, **required**: „Teilen“ stays off without them); **Warum dieses Buch?** (`UiTextArea` in the serif, **required**, 1–280, counter,
placeholder „Was hat dich gepackt? Ein, zwei Sätze für die anderen.“); the note „Das Buch und die Sterne bleiben, wie sie sind; dein ‚Warum‘ kannst
du später bearbeiten. Ein anderes Buch: löschen und bis 31. Oktober neu teilen.“ No „Wer sieht das?“: always „Alle“. Errors German, under the
fields (`book_month_closed` „Der Oktober ist vorbei. Im nächsten Monat fragen wir wieder.“, `book_month_taken` „Du hast dein Buch des Monats
Oktober schon geteilt.“).

## In the Feed

- Chronological like every post, in „Alle“ (and in „Nur Freunde“ when the author is her friend, as for any „Alle“ post). Never pinned by itself.
- The card (variant C): the mark „Miras Buch des Monats · Oktober“ (eyebrow, `accentInk`, rosette), the Warum as the serif pull quote, the book row
  (cover `md`, title, author, stars), the byline (face, name, time) and the reactions at the foot; `edge` instead of the faint hairline. The month
  in the mark is the post's own month, so an old post keeps saying „Oktober“.
- **A tap on the mark** opens „Bücher des Monats Oktober“; on the cover/title the book sheet; on the quote the post page; the face her member sheet.
- **VoiceOver:** the article is labelled „Buch des Monats Oktober von Mira“; the book button reads „Die sieben Männer der Evelyn Hugo, Taylor
  Jenkins Reid, 5 von 5 Sternen, Buch öffnen“; the mark „Alle Bücher des Monats Oktober anzeigen“. Stars stay text with `role="img"` (as now).
  Contrast AA in both themes (`accentInk` on `surfaceRaised` / `accentSoft` measured in W2); 44 px targets; 200 % text reflows (the pull quote
  wraps, never truncates in the list beyond six lines + „… mehr“).
- **Old app versions** (a PWA not yet updated) draw it as a normal „Gerade beendet“ post with stars and her words: nothing breaks.

## The month's books (core)

Sheet „Bücher des Monats“ (mock D): eyebrow „OKTOBER · NOCH 3 TAGE“ or, after the month, „OKTOBER“; „14 Mitglieder haben ihr Buch des Monats
geteilt, 11 verschiedene Bücher.“; one row per book (cover `sm`, title, author, `UiAvatarStack` of up to three, „3×“), most named first, then newest;
hers says „Auch deins“. A row with one post opens that post; with several, the row expands to the posts' authors and their first line, each a link.
Counts are per viewer (only posts she may read). No winner, no freeze, no ranking push: the list is the inspiration; the most named book is simply
first. Months reachable: the post's own (from its mark).

## Data model (delta on the Feed)

Migration `…_book_month.sql`, starting `set lock_timeout = '3s'; set statement_timeout = '60s';` (`feed_posts` is hot, an index is built).

```
feed_posts         (+) book_month date        -- the 1st of the Berlin month; null for every other post
                   check: book_month is null or (kind = 'book' and visibility = 'all' and extract(day from book_month) = 1)
                   unique index feed_posts_one_book_month on (author_id, book_month) where book_month is not null
                   index (book_month, created_at) where book_month is not null and hidden_at is null   -- the month's list
feed_book_posts    unchanged: a BdM post is status 'finished' with rating (required by create_post for a month), verdict null;
                   the Warum is the post's body (≤ 280 for a month post, checked in create_post and edit_post)
book_month_skips   member_id → profiles on delete cascade, month date, created_at; pk (member_id, month)   -- „Diesen Monat nicht“
```

RLS on `book_month_skips` with **no grant and no policy** (security-definer functions only, the Feed's pattern). `feed_posts` keeps its policy.

**RPCs**

| Function | Who | What |
|---|---|---|
| `create_post(…, p_book)` | member | `p_book.month = true` makes it a BdM post: server sets `book_month` to the current Berlin month; refuses `book_month_closed` (outside the window), `book_month_taken` (one already), `book_month_invalid` (no stars, status ≠ finished, body empty or > 280, visibility friends) |
| `edit_post` | member | for a month post the body stays 1–280 |
| `feed_book(post)` (latest definition) | member | adds `month` (date or null), so `feed_page`, `feed_post`, `feed_pinned` carry it without a change of their own |
| `book_month_state()` | member | for the question, called only when the phone thinks it is the window: `{month, window_open, closes_on, posted_id, skipped, recent: [≤ 3 of her book posts of 60 days: title, author, cover, isbn, blurb]}`; one call per opening |
| `skip_book_month()` | member | inserts the skip for the current month (idempotent; refused outside the window) |
| `book_month_books(p_month date)` | member | the sheet: per book (folded title + author key, alias-aware, computed in the read) `title, author, cover, count, mine, posts: [{id, author_id, name, face, first line}]` and the totals; set-based reader as `feed_reactions_readable` (visible authors, not hidden, `visibility = 'all'`) |

`export_my_data` adds her skips (her BdM posts are already in it as posts). Account deletion: cascade. No push in the core.

**pgTAP** (`supabase/tests/book_month_test.sql`; clock mocked): window edges (28./29. Okt, 31. 23:59 / 1. 00:00, Feb 26–28, leap year 27–29);
one per month, a second refused, after `delete_post` allowed again; friends refused; stars required; body 0 / 281 refused, `edit_post` to 281
refused; unfinished, hidden, banned refused (create_post's own rules stay); no grace on the 1st; `book_month_state` (posted, skipped, recent ≤ 3, only
hers); `skip_book_month` idempotent, refused outside the window, never visible to others; `book_month_books` per viewer (block both ways, ban,
hidden admin, Orga-hidden post out, unfinished author out), grouping (case, umlauts, `book_aliases`, same author typo, different authors never
merged), `mine`; `feed_book` returns `month`; export; deletion. `feed_book_posts_test.sql` and `audit_advisors_test.sql` (indexes, `search_path`)
stay green.

## Core and add-ons

**Core (one release):** the column and rules, the question (one variant), the sharing sheet, the highlighted card, the month's books sheet, docs.

**Optional add-ons** (each its own PR, after the release, if wanted):

| # | Add-on | Note |
|---|---|---|
| O1 | **Erinnerung per Push** on the last day, 18:00 Berlin, only without a BdM post or skip; switch „Buch des Monats“ in Einstellungen (on) | `push_events.kind` + `book_month_reminder`, `notification_prefs`, `book_month_tick()` on pg_cron, `payload.ts`; pgTAP once-only |
| O2 | **Monatsrückblick-Karte** on the 1st–3rd above the Feed's posts (not a post, like the pinned card's place): „Die Bücher des Monats Oktober: 14 Mitglieder, 11 Bücher, am häufigsten ‚Evelyn Hugo‘ (3×)“ → the sheet | reads `book_month_books` once; no push |
| O3 | **„Auf meinen SuB“** in the book sheet (everywhere): appends to SuB-Leichen (≤ 10) | v1's `add_sub_book`; Frage 15 |
| O4 | **Ähnlicher Geschmack** in the month sheet, only for her: up to three unconnected members with the same book or author this month | computed per call, nothing stored, no push (v1's rules) |
| O5 | **Orga: numbers only** in Übersicht: BdM posts this month, distinct books, last month's most named. Never who skipped | `admin_book_month_stats()` |
| O6 | **Profile shelf** „Bücher des Monats“ (her last 12) | via `member_profile` |
| — | *Not recommended:* a Feed filter „Buch des Monats“ (a third segment for a few posts a month; the sheet covers it), a winner title and result push (v1; the list's first row says it without a contest) | |

Dropped from v1: the page `/feed/buch-des-monats`, the strip, `book_month_picks` / `book_month_results`, the freeze, the result push, the pick's
own report and hide (the Feed's cover it).

## Datenschutz

One sentence in the Feed paragraph (W5): a BdM post is a Feed post for all members; „Diesen Monat nicht“ is stored as the month only, seen by no
one, exported, deleted with the account.

## Work packages

Each one PR (migration + pgTAP / data + store / UI / docs as commits); `pnpm --dir web build` and the touched Vitest files locally; **no e2e**
(the rules are pgTAP, the start-sheet order and the window are a pure function in Vitest, the card states are component tests). Tiers as the
coordinator's.

| # | Package | Tests | Size | Tier |
|---|---|---|---|---|
| **W1** | **Database**: `book_month` column, checks, indexes, `create_post` / `edit_post` / `feed_book` rebuilt from their latest definitions, `book_month_skips`, `book_month_state`, `skip_book_month`, `book_month_books`, export | pgTAP above | M, ~1 d | hard |
| **W2** | **The card**: the chosen variant in `FeedPostCard` / a props-only `BookMonthCard`, `copy/bookMonth.ts`, mapper `month` in `data/feed.ts`, VoiceOver names, contrast check in both themes, the `award` icon in the app's icon set | component tests (mark, quote, stars, labels), mapper | S, ~0.5 d | normal |
| **W3** | **Question and sharing**: `utils/startSheets.ts` (window in Berlin, once a day, after other sheets, not after a push/deep link), the sheet, `stores/bookMonth.ts`, `data/bookMonth.ts`, the sharing sheet on `BookFields` + `BookSearchPalette` + `keepCover`, the composer's sixth pill in the window | Vitest table tests for `startSheet` (dates incl. Feb, leap year, DST change on 25.10.), store, sheet states | M, ~1.5 d | normal |
| **W4** | **Bücher des Monats** sheet from the mark: rows, expand, states (loading, error, one book, empty after deletions) | component tests, data mapper | S, ~0.5 d | normal |
| **W5** | **Docs and words**: SPEC §4.7, parity (Feed card, the question, the sheet, start-sheet order), DESIGN §6 (the BdM card as a named exception of the Feed card), Datenschutz sentence, „Was ist neu“ note | — | S, ~0.5 d | simple |

**Order:** W1 → W2 ∥ W3 ∥ W4 → W5 → release (all together). ~4 worker days. Add-ons O1–O6 after, ~0.5–1 d each. Ship before the 26th of a month
so the first window is not cut short (or the first window is simply the month after).

## Risks

- **Nagging.** At most three appearances, never over another sheet, never after a push, one tap ends it for the month on every device. O1's push
  doubles the pressure: off the core on purpose.
- **A quiet Feed of BdM posts at the end of the month** (30 posts in three days). Accepted: it is the point; the card is shorter in variant C than
  in B. If it crowds, O2 plus a collapsed „12 weitere Bücher des Monats“ group is the follow-up.
- **Time zones and DST:** month and window from `(now() at time zone 'Europe/Berlin')::date` in the database; the phone computes the window only to
  skip the call, the database decides.
- **One book, many spellings** in the month's list: matching's folding and aliases; one `book_aliases` row fixes a missed pair without a deploy.
- **Database CPU:** `book_month_state` only in the window and once per opening; the sheet one set-based read on demand. Negligible on Micro.

## Fragen an den Owner

Answer „y“ to take every default, or the number and your choice.

1. **Die Frage — Variante:** A (Sheet mit ihren letzten Büchern), B (ganzer Bildschirm) oder C (Banner im Feed, keine Unterbrechung)? *Default: A —
   one tap from her own covers, an interruption as small as „Was ist neu“; C if no interruption at all is wanted.*
2. **Teilen — Variante:** A (ein Sheet) oder B (zwei Schritte mit großem Cover)? *Default: A — the Feed's composer pattern, one screen.*
3. **Der Beitrag — Variante:** A (Band oben), B (getönte Karte, großes Cover) oder C (Editorial mit ihrem Warum als Zitat)? *Default: C — her words
   lead (faces and words first), distinct without a tinted surface, the shortest of the three; B if the cover should carry it.*
4. **Fenster:** the last three days of the month (question and posting). *Default: ja (alternative: the last seven days).*
5. **Keine Nachfrist:** on the 1st nothing about last month. *Default: ja (alternative: until the 2nd, 23:59).*
6. **Einmal pro Monat:** one BdM post per member and month; another book = delete and post again, in the window. *Default: ja.*
7. **Sterne Pflicht**, **Warum Pflicht** (1–280, editable afterwards). *Default: ja, beides (alternative: Warum optional).*
8. **Immer „Alle“:** a BdM post is never friends-only. *Default: ja.*
9. **„Später“** = again tomorrow (at most three times); **„Diesen Monat nicht“** = silence until next month on all her devices. *Default: ja.*
10. **Reihenfolge der Start-Sheets:** Update → Was ist neu → Gruppenchat-Einladung → Buch des Monats, only one per opening, never after a push.
    *Default: ja.*
11. **Zweiter Weg:** the composer's „Buch des Monats“ pill in the window. *Default: ja.*
12. **„Bücher des Monats“-Sheet** from the mark is core. *Default: ja.*
13. **Push-Erinnerung (O1)** on the last day, 18:00. *Default: nein in the first release (the question is enough); later if participation is low.*
14. **Monatsrückblick-Karte (O2)** on the 1st–3rd. *Default: ja, as the first add-on after the release.*
15. **„Auf meinen SuB“ (O3), Ähnlicher Geschmack (O4), Orga-Zahlen (O5), Profil-Regal (O6):** later, one by one. *Default: ja, after O2, in this
    order.*
16. **Name:** „Buch des Monats“ in the app; „Bookretreats-Buch des Monats“ only in the „Was ist neu“ note. *Default: ja.*
17. **Start:** the first window is the first one after the release; nothing back-filled. *Default: ja.*
