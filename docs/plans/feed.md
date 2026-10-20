# Feed (r10-feed-plan)

Phase 1: plan and mock only, no app code. Mock: [`docs/design-sketches/feed.html`](../design-sketches/feed.html)
(renders: `~/orca/specs/trappist/shots/fabkho-r10-feed-plan/`, `node docs/design-sketches/feed-shots.mjs <out>` after
`node web/scripts/design-sketches.mjs feed`). Request: Nina, via the owner. Owner decisions of 2026-10-13 are marked
**(owner)**; the answers of the same day to the plan's questions are in [Owner answers](#owner-answers-2026-10-13).

## What it is

A fourth member tab, **Feed** (Karte · Friends · **Feed** · Profil, + Orga for admins; the app still starts on the
map) **(owner)**. Members post; uses: a buddy-read call, what I'm reading, say hello, let others vote on the next read.

| Kind | What it holds | Wave |
|---|---|---|
| `text` | her words (≤ 2000) | F1 |
| `image` | 1–4 photos + an optional caption | F3 |
| `book` | one book from the book search (title, author, our stored cover) + a status (`reading` „Lese gerade“, `finished` „Gerade beendet“, `next` „Lese ich als Nächstes“, `buddy` „Wer liest mit?“) + optional words | F3 |
| `poll` | a question, 2–6 options (free text or a book from the search, with cover), single or multi select, optional end time | F4 |

Rules **(owner)**: newest first, always; filter „Alle“ (default) / „Nur Freunde“; visibility per post „Alle“ (every
registered member of every Volume, never the public web) / „Nur Freunde“ (the author's accepted connections),
**enforced by RLS**; reactions = the chat's six; polls show results only after you voted, only the creator sees who
voted what; the Orga (admins; the host is always one) pins announcements; Orga hides/deletes any post; report like the chat.

**Editing (owner, decided 2026-10-13):** post text (incl. a caption and a book post's words) and comments are editable
any time and then carry a visible „bearbeitet“; images are not editable (delete the post instead); a poll's question and
options are locked once the first vote exists (end time: may be set earlier / the poll ended early, never extended
after the first vote). Kind and visibility are not editable (a visibility change would re-expose or hide comments
written for another audience; delete and post again).

**Comments: nested, one reply level (Instagram)** — decided, because it stays simple: one nullable `parent_id` that
must point at a top-level comment of the same post (a check in the insert function + a trigger), no recursion, no
tree queries; a reply to a reply attaches to the same top-level comment and starts with „@Name“ (the UI prefills it,
nothing stored beyond the text). The UI is one list with an indent; replies under a comment show the first one and
„n weitere Antworten“. Flat would save maybe half a day and loses the „Antwort an …“ thread that buddy-read calls need.

## Data model

All new tables: RLS on, `revoke all … from anon, authenticated`, then column-level grants only where members write
directly. Members are `profiles` (complete). Times `timestamptz default now()`.

### `feed_posts` (F1; columns for later kinds added by their wave's migration)

| Column | Type | Notes |
|---|---|---|
| `id` | uuid pk | `gen_random_uuid()` |
| `author_id` | uuid not null → `profiles` on delete cascade | |
| `kind` | text not null | check in (`text`,`image`,`book`,`poll`); F1 allows `text` only, each wave widens the check |
| `visibility` | text not null | check in (`all`,`friends`) |
| `body` | text | ≤ 2000, trimmed; required (1–2000) for `text`; optional for `image`/`book`; null for `poll` (question lives in `feed_polls`) |
| `client_id` | uuid not null | idempotent create (like `send_message`): unique (`author_id`, `client_id`) |
| `created_at` | timestamptz | the feed's order key |
| `edited_at` | timestamptz | set by trigger when `body` changes → „bearbeitet“ |
| `pinned_at`, `pinned_by` | timestamptz, uuid → `auth.users` on delete set null | at most one pinned post (partial unique index `where pinned_at is not null` on a constant expression `((true))`) |
| `hidden_at`, `hidden_by`, `hidden_reason` | timestamptz, uuid, text ≤ 500 | Orga moderation |
| `book_title`, `book_author`, `book_cover`, `book_status` | text, text, text (path in bucket `covers`), text | F3; shape check: `kind='book'` ⇔ `book_title is not null`; status in (`reading`,`finished`,`next`,`buddy`) |

Indexes: `(created_at desc, id desc)` (keyset), `(author_id, created_at desc)`, partial `(pinned_at) where pinned_at is not null`.

### `feed_post_images` (F3)
`post_id` → `feed_posts` on delete cascade, `position` smallint 0–3, `path` text unique (bucket `feed-media`),
`width`, `height` (1–10000), `media_kind` (`image` | `gif` for an animated GIF from the gallery). pk (`post_id`, `position`).

### `feed_reactions` (F1) — the chat's reactions, reused
`post_id` → `feed_posts` cascade, `account_id` → `accounts` cascade, `emoji`, `created_at`; pk (`post_id`, `account_id`)
(one per member, picking another replaces hers, the same again takes it back: exactly `message_reactions`).
The six emoji are kept in **one place**: a new SQL function `public.reaction_emojis()` (immutable, `{❤️,😂,😮,😢,🔥,📚}`)
used by the new check `emoji = any(public.reaction_emojis())`; `message_reactions_emoji_known` stays as it is (no
rewrite of a working constraint) and a pgTAP case asserts both sets are equal. Web: `REACTIONS` moves from
`data/chat.ts` to `data/reactions.ts` (re-exported from chat.ts). Comments get **no reactions in v1** (unanswered; proposal stands).

### `feed_comments` (F2)
`id`, `post_id` → `feed_posts` cascade, `author_id` → `profiles` **on delete set null**, `parent_id` → `feed_comments`
cascade (null = top level), `body` ≤ 1000 (null only for a tombstone), `media_url` (F3, a KLIPY GIF, same host check as
`messages.media_url`), `client_id`, `created_at`, `edited_at`, `deleted_at`, `hidden_at`, `hidden_by`.
- One reply level: trigger `feed_comments_one_level` refuses a `parent_id` whose row has a `parent_id`, or belongs to
  another post (`feed_comment_parent_invalid`).
- Delete: a comment **without** replies is deleted; **with** replies it becomes a tombstone (`deleted_at`, body and
  media null, author kept for the Orga's log) and reads „Kommentar gelöscht“, so the replies keep their place. Her
  account's deletion does the same (`profiles_before_delete` extended: tombstone with author null, or delete).
- Index `(post_id, created_at)`, `(parent_id)`, `(author_id)`.

### `feed_polls`, `feed_poll_options`, `feed_poll_votes` (F4)
- `feed_polls`: `post_id` pk → `feed_posts` cascade, `question` 1–300, `multi` boolean, `ends_at` (null = open until the
  creator ends it; else `> created_at + 5 min`, `≤ created_at + 30 days`), `closed_at` (set when it ended: by time via
  cron or by the creator), `ended_pushed_at`.
- `feed_poll_options`: `id`, `post_id` cascade, `position` 0–5, `label` 1–120 **or** `book_title`/`book_author`/
  `book_cover` (a check: label xor book_title); unique (`post_id`, `position`); 2–6 per poll (checked in `create_post`).
- `feed_poll_votes`: `option_id` → options cascade, `post_id` (denormalised for the indexes and RLS), `voter_id` →
  `accounts` cascade, `created_at`; pk (`option_id`, `voter_id`); index (`post_id`, `voter_id`).
- Lock: trigger on `feed_polls` / `feed_poll_options` update/delete/insert refuses once a vote exists
  (`feed_poll_locked`), except `ends_at` moved earlier and `closed_at`.
- A vote is **final** (Instagram story polls; no take-back, no change) and only while open; single select = exactly
  one option, multi = 1..n options in one call.

### Reports (F1, extends `reports`)
`alter table reports add column post_id uuid references feed_posts on delete set null, add column comment_id uuid
references feed_comments on delete set null, add column excerpt text` (≤ 2000: the reported text at report time, so the
Orga can still judge after the author deleted or edited it). `reported_id` = the author. Check: at most one of
`conversation_id` / `post_id` / `comment_id`. Same reasons, same 5 per 24 h shared with `report_member`.

### Storage: bucket `feed-media` (F3)
Private (friends-only posts), `2 MB`, `image/jpeg`, `image/webp`, `image/gif`; path `{author}/{uuid}.{jpg|gif}`.
- **insert**: own folder only (`split_part(name,'/',1) = auth.uid()`), caller a complete, non-banned, non-hidden member.
- **select**: `feed_media_readable(name)`: her own object, or an object referenced by `feed_post_images.path` of a post
  `feed_post_visible()` for the caller, or (Orga) of a post with an open report.
- **delete**: own folder (account deletion through the Storage API before `delete_my_account()`, like `my_chat_media()`;
  new `my_feed_media()`).
- Orphans (uploaded, never posted) and objects of deleted posts/accounts: trigger `feed_post_images_trash` writes the
  path into `chat_media_trash` (generalised with a `bucket` column, default `chat-media`) and the existing Edge Function
  `chat-media-sweep` deletes it; an uploaded object no post references after 24 h is swept like the chat's.
- Signed URLs (15 min) as in the chat. Images are never public: the bucket is private like `chat-media`, unlike `covers`.

### Migrations (one per wave, timestamps after the latest existing one, currently `20270323120000`)
1. `<ts>_feed.sql` (F1): `feed_posts` (text only), `feed_reactions`, `reaction_emojis()`, visibility helpers, RLS,
   RPCs, pin/hide/delete, reports columns + `report_feed_item`, `admin_report` / `admin_reports` extended, realtime
   `feed.new`, `export_my_data` (latest definition: `20270318120000_profile_fields_autobuy_authors.sql`, re-check by grep),
   `admin_log` actions.
2. `<ts>_feed_comments_push.sql` (F2): `feed_comments`, `notification_prefs` columns, `get/set_notification_prefs` drop +
   recreate, `push_events` kind check + `post_id`/`comment_id` columns, `push_wanted`/`push_enqueue` extended, triggers,
   export.
3. `<ts>_feed_media_books.sql` (F3): `kind` check += `image`,`book`; book columns; `feed_post_images`; bucket + policies;
   trash/sweep; comment GIFs; `my_feed_media()`; export.
4. `<ts>_feed_polls.sql` (F4): poll tables, lock trigger, `vote`, results, voters, cron `feed-polls-close`, export.

## Who sees what (RLS)

One helper decides, everything asks it:

```sql
-- security definer, stable, search_path = public, pg_catalog; granted to authenticated
public.feed_post_visible(p_post uuid) returns boolean:
  exists (select 1 from feed_posts p where p.id = p_post and (
       p.author_id = auth.uid()                                    -- her own, hidden ones included
    or (    p.hidden_at is null
        and public.member_visible(p.author_id)                     -- viewer complete + not banned; author complete,
                                                                   -- not banned, not hidden; no block either way
        and (p.visibility = 'all' or public.feed_friends(auth.uid(), p.author_id)))))
public.feed_friends(a, b): exists accepted `connections` row of the unordered pair.
```

- **„Alle“** = every member who passes `member_visible` (all Volumes; there is no Volume scope) — never `anon`: no grant,
  no policy for anon, and the bucket is private. **„Nur Freunde“** = accepted connection, evaluated **at read time**:
  a later friend sees older friends-only posts (Facebook's behaviour), a block hides everything both ways at once.
- **Blocks**: either direction → her posts, comments, reactions and votes vanish for the other (each child table's
  policy asks `member_visible(<its author>)` on top of `feed_post_visible(post_id)`), so a third member's post shows
  each of them without the other's comments and counts. A blocked member cannot comment on, react to or vote in a post
  whose author she blocked or who blocked her (the write needs visibility).
- **Bans**: banned author → everything of hers disappears; unban brings it back (as everywhere). Banned viewer reads
  nothing (`member_visible` is false for her).
- **Hidden admin** (`accounts.hidden`): cannot post, comment, react or vote (`feed_author_hidden`, like
  `connection_requester_hidden`). A post, a comment and a vote are refused by the function that writes them; a
  reaction is written straight into the table, so the policy refuses it (`feed_may_react`) and the client names
  the same rule itself (stores/feed.ts reads her hidden flag). She still reads the feed and moderates.
- **Incomplete profile**: the tab is locked like Karte/Friends (`ShellGate kind="feed"`), and RLS refuses anyway.
- **Moderated (`hidden_at`)**: invisible to everybody but the author, who sees it greyed with „Von der Orga
  ausgeblendet“ and can only delete it.
- **Orga**: reads „Alle“ posts as a member does (if her account has a profile). She **never** browses friends-only posts
  she is not a friend for; a **reported** post or comment reaches her through `admin_report(id)` (the item, its images,
  the excerpt), logged. Same principle as chats (no message is ever readable for the Orga).
- **Poll results**: `feed_poll_votes` select policy = own votes, or the post's author (`voter list`). Counts come only
  from `feed_poll_results(post)` (security definer): returns null counts unless the caller voted, is the author, or the
  poll is closed (owner: once a poll is closed everyone sees the result; else a vote for „the next read“ never tells the
  non-voters what won).
- **Writes**: `feed_posts`, `feed_comments`, poll tables: no direct insert/update/delete grant; only the RPCs below
  (they validate shapes across tables). `feed_reactions`: direct like `message_reactions` (column grants `post_id,
  account_id, emoji`, policies `account_id = auth.uid() and feed_post_visible(post_id) and not hidden caller`).

## RPCs (all `security definer`, `set search_path = public, pg_catalog`, revoke public/anon, grant authenticated)

| Function | Wave | What |
|---|---|---|
| `feed_page(p_filter text default 'all', p_before timestamptz default null, p_before_id uuid default null, p_limit int default 20)` | F1 | **security invoker** (RLS does the filtering): posts newest first, keyset `(created_at, id) < (p_before, p_before_id)`, `friends` = author is a friend or herself; each row: post, author name/avatar/updated_at, `my_reaction`, `reactions` (emoji → count, visible reactors only), `comment_count`, `images[]`, book, `poll` summary (via `feed_poll_results`), `pinned`, `can_edit`. Limit capped at 50. |
| `feed_pinned()` | F1 | the one pinned post if visible (or null) |
| `feed_post(p_id)` | F1 | one post (detail page, push tap); `feed_post_unavailable` if not visible (same sentence as a missing one) |
| `create_post(p_client_id, p_kind, p_visibility, p_body, p_images jsonb, p_book jsonb, p_poll jsonb)` | F1 (+F3/F4) | idempotent on `client_id`; refuses `feed_author_hidden`, `feed_rate_limited` (20 posts / 24 h), shapes; images: each path in her folder, uploaded, unused; book: cover path from the function `books` (`{store: source}`), or null |
| `edit_post(p_id, p_body)` | F1 | own, not hidden by the Orga; `body` only; poll question via `edit_poll` (F4, refused once voted) |
| `delete_post(p_id)` | F1 | own (or Orga, logged); cascades; images to trash |
| `set_post_reaction(p_post, p_emoji)` | F1 | optional convenience; the store may write the table directly as the chat does |
| `post_reactions(p_post)` | F1 | who reacted with what (faces, filtered by blocks); everyone who sees the post. Since r10 security definer over the set-based `feed_reactions_readable` (post and viewer checked once, reactors by joins), not the policy per row |
| `pin_post(p_id)`, `unpin_post(p_id)` | F1 | `require_admin()` (the Orga; the host is always an admin, `SPEC.md` §3); only `visibility='all'` and not hidden (`feed_pin_needs_all`); pinning replaces the previous pin; logged in `admin_log` |
| `admin_hide_post(p_id, p_reason)`, `admin_unhide_post(p_id)`, `admin_delete_post(p_id)`, same three for comments | F1/F2 | `require_admin()`; logged |
| `report_feed_item(p_post, p_comment, p_reason, p_note)` | F1/F2 | as `report_member`, stores the excerpt, shares the 5/24 h limit |
| `feed_comments(p_post)` | F2 | top-level comments oldest first, each with up to its replies (oldest first), tombstones, `can_edit`; visible authors only |
| `add_comment(p_post, p_parent, p_body, p_media_url, p_client_id)`, `edit_comment(p_id, p_body)`, `delete_comment(p_id)` | F2 | rate 100 / 24 h; post author may delete any comment on her post |
| `vote(p_post, p_option_ids uuid[])` | F4 | final; `feed_poll_closed`, `feed_poll_voted`, `feed_poll_single` |
| `feed_poll_results(p_post)` | F4 | `{total, voted, my_options[], options:[{id, count}] or null}` |
| `feed_poll_voters(p_post)` | F4 | author only: option → [{id, name, avatar}] |
| `end_poll(p_post)` | F4 | author: `closed_at = now()`, push „Umfrage beendet“ |
| `my_feed_media()` | F3 | her objects in `feed-media` for the account deletion |

Errors are keys the app words in `app/copy/feed.ts` (pattern: `translateChatError`).

## Pagination

Keyset on `(created_at desc, id desc)`, 20 per page, infinite scroll with a sentinel (`IntersectionObserver`), the
pinned post fetched once on its own and drawn above the list (not part of the pages, so the order of the stream stays
pure newest-first). Pull to refresh = reload page 1. Comments: all of a post at once (a post with > 200 comments is not
a realistic case for ~50 members; cap at 500 and say so).

## Realtime

Minimal and cheap, the tables stay the source of truth:
- `feed.new` `{post_id, author_id, visibility}` to each member who may see it (trigger `feed_posts_broadcast` loops the
  ≈50 members' private topics `member:<id>`, skipping blocked/banned and, for `friends`, non-friends). The app shows a
  pill „Neue Beiträge“ at the top of the Feed (no auto-insert under her thumb); tap → reload page 1.
- `feed.comment` `{post_id}` to the post's author and to members who commented on it (F2), so an open detail page
  refetches its comments.
- No live reactions or poll counts (refetched on focus, on return to the page, and after her own action).
- Same authorization as today (only her own topic; no insert policy).

## Push (F2; poll ended F4)

New kinds in `push_events.kind`, `notification_prefs` columns, `push_wanted` cases, `functions/push/payload.ts` copy,
`push-sw.js` taps. Never the text of a post or comment (the privacy policy's promise): name + kind only.

| Kind | To whom | Default | Title / body | Tap | Tag |
|---|---|---|---|---|---|
| `feed_comment` | post author (not herself) | **on** | „Neuer Kommentar“ / „Anna hat deinen Beitrag kommentiert.“ | `/feed/<post>` | `post:<post>` |
| `feed_reply` | the top-level comment's author (and the @-named reply author's, once) | **on** | „Neue Antwort“ / „Anna hat dir geantwortet.“ | `/feed/<post>` | `post:<post>` |
| `feed_reaction` | post author | **off** | „Neue Reaktion“ / „Anna hat auf deinen Beitrag reagiert.“ | `/feed/<post>` | `react:<post>` (replaces) |
| `feed_poll_ended` | creator + voters | **on** | „Umfrage beendet“ / „Das Ergebnis von Evas Umfrage steht fest.“ | `/feed/<post>` | `poll:<post>` |
| `feed_pinned` | every member who may see it (≈50) | **on** | „Neue Ankündigung“ / „Nina hat etwas angepinnt.“ | `/feed/<post>` | `pinned` |
| `feed_friend_post` | the author's friends (friends- or all-posts) | **off** | „Neuer Beitrag“ / „Anna hat etwas gepostet.“ | `/feed/<post>` | `friend-post` |

Rationale for the defaults: on for what is *about her* (her post, her comment, her poll) and for the Orga's rare
announcements; off for the noisy ones (reactions, every post of every friend). One reaction push per post per hour at
most (checked in `push_enqueue` against `push_events`). The poll-ended push comes from a pg_cron job every 5 min
(`feed-polls-close`: sets `closed_at`, enqueues once via `ended_pushed_at`).
Einstellungen: a new group „Feed“ under Benachrichtigungen with the six switches (mock f1); the footnote as today.

## Moderation

- **Report** (any member, on a post or comment she sees, from its „⋯“): the chat's report sheet (`SafetyReportSheet`)
  with a `target` (`member` | `post` | `comment`); title „Beitrag melden“ / „Kommentar melden“; same reasons, note, thanks
  step with the offer to block the author.
- **Orga → Meldungen**: a report row says „Beitrag“ / „Kommentar“; the detail page shows the item (text, images,
  excerpt if changed or deleted) with actions „Ausblenden“, „Löschen“, „Erledigt“ and, as today, ban.
- **In the feed**: the Orga's „⋯“ adds Anpinnen / Lösen, Ausblenden, Löschen (mock g1). Hidden posts stay for the
  author with the note; `admin_log` records pin, unpin, hide, unhide, delete (with the author's name).
- Members: delete any comment under their own post. Block from a post's „⋯“ (the existing block flow).

## UI

- **Tab**: `ShellTabBar` gains `feed` (new `UiIcon` `feed`, additive, the base's Storybook), route `/feed`, locked until the
  profile is complete. Five tabs for admins (Karte · Friends · Feed · Profil · Orga): today's 72 pt tabs make a
  360 pt bar, too wide for 390 pt with the margins, so five tabs take ~62 pt each (`UiTabBar`, measure on a device); an accent dot on Feed only while an unseen pinned announcement exists
  (`localStorage` per device; owner: yes).
- **Pages**: `/feed` (list), `/feed/<id>` (pushed detail with comments; push taps land here), no composer page (the composer is a sheet). Store `stores/feed.ts`, data `data/feed.ts`, copy `copy/feed.ts`, components in `components/feed/`.
- **Card** (mock a1/a2, **variant A, owner**): `bg-surface-raised rounded-lg` + hairline + `shadow-raised`, face
  (`MemberAvatar` 36) + name in the serif italic + mono meta („vor 3 Std · Nur Freunde · bearbeitet“, globe / people
  icon), body in the serif (`callout`), reactions as quiet chips (hers in `accentSoft`), comment count, a heart button
  that opens the chat's reaction capsule (`ChatReactionBar`, generalised to `ReactionBar`). Variant B (b1): no cards,
  hairlines, Geist body.
- **Pinned card**: Libellus' lit card (`UiAmbient shape="card"`, Home's reading card) with the pools from the accent
  instead of a cover. DESIGN.md says „no gradients“ and sets `--opacity-glow` 0 in both themes, so this needs (1) a named
  exception in DESIGN.md §11 (like the ✦ burst: „the pinned announcement's light, one card, never elsewhere“), (2) a new
  themed token `opacityAnnounce` (≈ 0.9) and two themed pool colours (`announcePoolA/B`: Papier amber, Blau periwinkle;
  the mock uses the accent, which reads grey-blue in Blau — tune), (3) `UiAmbient` additive prop `strength` (the
  opacity variable, default `--opacity-glow`) and `pool` colours — both listed in the base's Storybook.
- **Poll** (a2, c1): options as hairline rows (radio / square for multi), „Abstimmen“ (`UiButton sm primary`); after: a
  bar per option (`fillStrong`, hers `accentSoft` with a check), percent in mono, total „14 Stimmen · endet Fr, 18:00“.
  The creator taps the total → `UiSheet` „Wer hat was gewählt?“ with the lock note.
- **Book post**: a `fill` card inside with `UiCover md` (our stored copy), title in the serif, author, a status badge.
- **Comments** (d1): one list, replies indented one level, „Antworten“, „bearbeitet“, tombstones; a glass composer bar
  at the bottom (the chat composer's pattern, text + GIF in F3), reply mode „Antwort an Dana ×“.
- **Composer**: **A, a `UiSheet` (e1), owner** — not the page (e2); the poll's fields scroll inside the sheet, which
  rides on the keyboard, and the book search palette rises over it: kind pills, text area in the serif, „Wer sieht
  das?“ always visible with the sentence what it means; default visibility = her last choice (device), first time „Alle“.
  Poll: question field, options (free text or „Buch suchen“ → the existing `BookSearchPalette`), „Mehrere Antworten“
  switch, „Endet“ (`UiDateRow` + time), the lock note. Draft kept in `data/draft.ts` like the chat's.
- **Motion**: list items with `UiListMotion`; the new-posts pill rises with `standard`; no new expressive motion.
- Every interactive element `data-testid="feed.<element>"`; parity entries per screen.

## Reuse check

| From | What | How |
|---|---|---|
| Chat | reactions set + `ChatReactionBar` | set via `reaction_emojis()` / `data/reactions.ts`; bar generalised to `components/reactions/ReactionBar.vue` (chat keeps using it) |
| Chat | photo pipeline `data/chatPhoto.ts` (1600 px, JPEG ≤ 2 MB, EXIF stripped, GIF kept) | reused as is (rename to `data/photo.ts`, re-export); same `PhotoError` copy |
| Chat | private bucket + signed URLs + sweep (`chat-media`, `chat_media_trash`, function `chat-media-sweep`) | same pattern for `feed-media`; the trash table and the function take a bucket |
| Chat | GIF picker `ChatGifPicker` + `data/klipy.ts` + KLIPY URL check | in comments (F3), unchanged |
| Chat | `UiMediaViewer` (photo full screen) | post images |
| Chat / safety | `SafetyReportSheet`, `report_member` limit, reasons, thank-you + block offer | `target` prop; `report_feed_item` |
| Push | `push_events`, `push_wanted`, `push_enqueue`, function `push`, `push-sw.js`, Einstellungen switches | new kinds, columns, copy |
| Profile | `BookSearchPalette` + function `books` (`{store}` → `covers` path) | book post and book poll options |
| Orga | `admin_log`, Meldungen pages, `require_admin` | report targets, moderation actions |
| Libellus | `UiAmbient shape="card"` on `bg-surface-raised rounded-lg shadow-raised edge-faint` (`components/home/ReadingCard.vue`) | the pinned card (accent pools, see UI) |
| Libellus | `UiCover`, `UiPill`, `UiSegmented`, `UiSheet`, `UiTextArea`, `UiSkeleton`, `UiListMotion`, `UiEmptyState` | as everywhere |
| Libellus | feed / post / comment components | **none exist** (checked `~/code/libellus/web/app/components`: home, library, profile, sharing, …); the post card is new, in the app (`components/feed/`), not the layer |

## Datenschutz (`web/app/content/legal/datenschutz.md`)

- „Welche Daten wir speichern“: new item **Beiträge im Feed**: Text, Fotos (wie im Chat verkleinert, ohne Metadaten),
  Bücher mit Titelbild, Umfragen mit deinen Stimmen, Kommentare, Reaktionen, wann bearbeitet; wen du sichtbar gemacht
  hast („Alle“ / „Nur Freunde“).
- „Wer deine Daten sieht“: **Feed**: „Alle“ = alle Mitglieder (nie öffentlich im Netz), „Nur Freunde“ = deine
  Verbindungen; Kommentare und Reaktionen sieht, wer den Beitrag sieht; bei einer Umfrage sehen die anderen nur
  Zahlen, wer was gewählt hat, sieht nur, wer sie gestellt hat. **Die Orga**: sieht „Alle“-Beiträge wie jedes Mitglied,
  einen gemeldeten Beitrag oder Kommentar (auch „Nur Freunde“) mit dem Text zur Zeit der Meldung; sie kann Beiträge
  anpinnen, ausblenden und löschen.
- „Wie lange“: Beiträge, Fotos, Kommentare (mit Antworten: „Kommentar gelöscht“), Reaktionen und Stimmen gehen mit dem
  Konto; Fotos gelöschter Beiträge spätestens nach einer Stunde.
- „Push“: the new kinds (name + kind only). „Deine Rechte“: the export lists posts, comments, reactions, votes.
- `export_my_data`: `feed_posts` (with images' paths, book, poll with options and counts), `feed_comments`,
  `feed_reactions` (with the post's time and author name), `feed_poll_votes` (post + option label/title),
  `notification_prefs` feed keys. Built on the latest definition each wave.
- „Was ist neu“ entry per wave (F1 at least).

## Waves (effort = one worker incl. pgTAP, Vitest, docs, one e2e)

| Wave | Scope | Effort |
|---|---|---|
| **F1** | tab + `/feed` + `/feed/<id>`, text posts, visibility + RLS, filter, keyset pages, reactions, edit („bearbeitet“), delete, report post, pinned card (+ token/`UiAmbient` change, DESIGN exception), Orga pin/hide/delete + Meldungen, `feed.new` pill, export, Datenschutz, composer (text only) | **L, ~4–5 d** |
| **F2** | comments with one reply level, tombstones, report comment, push kinds + Einstellungen group + payload/sw, `feed.comment` | **M–L, ~3–4 d** |
| **F3** | image posts (bucket, upload pipeline, viewer, sweep), book posts (search palette, status), GIFs in comments | **M, ~3 d** |
| **F4** | polls (free text + book options), results gate, voter sheet, lock, end time, cron + push | **M–L, ~3 d** |

Each wave is one PR (migration + pgTAP / data + store / UI / docs as separate commits).

## Test plan

- **pgTAP** (`supabase/tests/`): `feed_test.sql` (F1) — visibility matrix: `all` / `friends` × friend / not / self ×
  block either way × banned author / viewer × hidden admin author × incomplete viewer × moderated (author sees, others
  not) × anon refused; keyset order and `friends` filter; `create_post` idempotency, rate limit, shapes; edit sets
  `edited_at`, refused on others; pin only moderator, only `all`, single pin; hide/delete only admin, logged; reactions
  as `message_reactions_test.sql` + `reaction_emojis()` equals the message set; reports with post target, limit shared,
  excerpt; `export_my_data` keys. `feed_comments_test.sql` (F2) — one level, parent same post, tombstone vs delete,
  block hides third-party comments, post author deletes; `feed_push_test.sql` — each kind, defaults, switches, blocks,
  the hourly reaction cap. `feed_media_test.sql` (F3) — storage policies (own folder, readable only via a visible post,
  friends-only images unreadable to non-friends), trash on delete, book shape. `feed_polls_test.sql` (F4) — results
  null before vote / for others, creator sees voters, voters don't, lock after first vote, single vs multi, final vote,
  closed refuses, cron closes once. Update `account_deletion_test.sql`, `data_export_test.sql`, `realtime_test.sql`,
  `push_test.sql` plan counts.
- **Vitest**: data mappers (`data/feed.ts`: snake → camel, images, poll summary), store (filter switch, pagination
  cursor, optimistic reaction and rollback, new-posts pill, edit/delete), copy shape (`satisfies Record<FeedError,
  string>`), push payload for the new kinds (`push-payload.test.ts`), `push-sw` tap URLs, component tests (post card
  states: own / friend-only / edited / hidden / pinned; poll before / after / creator; comment tree), route guard
  (`/feed` locked when incomplete), `motion.test.ts` / `ui-layer.test.ts` stay green with the new token.
- **e2e** (no `feed.spec.ts` any more: the e2e diet of `docs/plans/ci-cost.md` removed it, F1's visibility, pin and report are `feed_test.sql`, `feed.test.ts` and `feed-store.test.ts`; a later wave adds a step to an existing flow only when no cheaper test can guard it, never a spec file). What the journey was, per wave:
  F1 Anna posts „Nur Freunde“ → her connected Berit sees it and reacts, unconnected Clara does not; the host pins an
  „Alle“ post, Clara sees the pinned card. F2 Berit comments, Anna replies → the reply sits under it. F3 Anna posts a
  photo (EXIF-free on the stored object, as `chat-media.spec.ts` checks). F4 Clara votes → sees the result; Anna opens
  „Wer hat was gewählt?“.
- Gates per PR: `pnpm --dir web build`, `node design/build.mjs --check`, whole Vitest, full `pnpm e2e` with a distinct
  `TEST_DOMAIN`, screenshots 390×844 Papier + Blau.

## Docs to update when building

SPEC.md (new §4.7 Feed, §5 data model, §6 navigation, tab bar in §4), `docs/parity.md` (Feed, Beitrag, Verfassen,
Umfrage, push table, Einstellungen, Tab bar, Meldungen), `docs/DESIGN.md` (§5 tab bar, §6 Feed card, §11 the pinned
light exception), `web/layers/ui/README.md` (`UiAmbient` props, icons `feed`, `pin`, `poll`, `image`), `web/AGENTS.md`
(e2e flow count), Datenschutz, Was ist neu.

## Owner answers (2026-10-13)

1. Post card: **A, cards** (mock a1/a2).
2. Composer: **A, sheet** (mock e1); no `/feed/neu` page.
3. A poll vote is **final** (no change, no take-back).
4. Once a poll is closed, **everyone sees the result**.
5. Reactions on comments: not answered; **none in v1** (proposal), easy to add later (`feed_comment_reactions`, same shape).
6. Pinning: **admins only** (the host is always an admin: `accounts.is_host` requires `role = 'admin'`, `SPEC.md` §3),
   **one pinned post at a time**, a new pin replaces the previous one.
7. Push defaults **as proposed** (on: comments, replies, poll ended, announcements; off: reactions, friends' posts).
8. **Up to 4 photos** per post.
9. Accent dot on the Feed tab **only for an unseen pinned announcement**.

### Additions (owner, 2026-10-13, after the answers)

10. **The comment input (F2) reuses the chat's floating composer design** (`ChatComposer`: the glass bar over the
    content, the round send button, the keyboard riding), not a new field: reply mode „Antwort an Dana ×“ sits on it,
    the GIF button comes in F3. The comment screen keeps the mock's d1 layout, the bar is the chat's.
11. **Polls are commentable like every post.** Comments hang on a post, never on a kind: `feed_comments.post_id` →
    `feed_posts` with no check on `kind`, and the comment functions (`add_comment`, `feed_comments`, the report, the
    push) ask `feed_post_visible(post_id)` only. F1's tables already allow it: `feed_posts.kind` is a check that each
    wave widens, nothing in `feed_posts`, `feed_post_visible` or the reads refers to a kind's comments, and a poll's
    detail page (`/feed/<id>`) is the same page with the comments under the poll.

## Wave F2 as built (2026-10-14)

Comments, push and the Einstellungen group, as the plan defines them, with these decisions made while building (all small):

- **`add_comment(p_post, p_parent, p_body, p_client_id, p_reply_to)`**: the GIF parameter waits for F3. A reply to a reply passes the
  top-level comment as `p_parent` and the reply as `p_reply_to`; the UI prefills „@Name“, and the database also keeps `reply_to_id`
  (the plan said nothing beyond the text is stored): without it nobody could be told that a reply answers *hers*, only the
  author of the top-level comment.
- **No table access at all** for `feed_comments` (not even a select policy): `feed_comments(p_post)` is SECURITY DEFINER over the internal
  `feed_comments_readable` (the post's visibility, then the author's: blocks, bans, hidden admins; a reply needs a parent she may read).
  A comment the Orga hid is a line „Von der Orga ausgeblendet“ for everybody but its author, who reads her text with the note.
- **Comment push**: the post's author hears of *top-level* comments (replies are reached by `feed_reply` for the people they answer);
  the author of the comment answered and of the reply it answers hear of a reply, each once. `feed_reaction` is capped at one per post and
  hour in `feed_reactions_push`. `feed_pinned` goes out in `pin_post` to every member who may read the post, `feed_friend_post` to
  the author's friends on every new post, `feed_poll_ended` has its column, switch and copy now and fires with F4.
- **`push_wanted` and `push_enqueue`** take the post: a Feed push is only for a recipient who may still read it (`feed_visible_to`, the
  same rule as `feed_post_visible` for another member), asked again when it is sent.
- **Reports**: `reports.item_kind` (`post` | `comment`) outlives the item, so the queue can say „Kommentar“ after it was deleted; existing rows were set to `post`.
- **The comment bar** is `ChatComposer` itself (a `comment` mode with its own words and test ids), not a copy: one place for the capsule's look and
  behaviour. The post page leaves the tab layout for the chat's fixed screen on the keyboard (a bar and a tab bar cannot float in the same place).

## Wave F3 as built (2026-10-14): photos and GIFs in comments

Photo posts and GIFs in comments, as the plan defines them; the **book posts of F3 are not part of this wave** (the dispatch was „images“)
and come in their own. Decisions made while building:

- **Photos**: up to four per post, never editable (the caption is); the chat's pipeline (`data/photo.ts`, `chatPhoto.ts` re-exports it) and
  its error sentences; bucket `feed-media` (`{author}/{uuid}.ext`, 2 MB, JPEG/WebP/GIF), private. **Signed URLs, not a public policy**: the
  policy answers per object through `feed_post_visible()` (own object, an object of a visible post, the Orga an object of a post with an
  open report) and the app asks `createSignedUrls` (15 min, renewed after ten minutes and when an image fails). A public bucket like
  `covers` could not hold „Nur Freunde“: a URL, once known, would open for everybody for ever.
- **Table**: `feed_post_images` with no grant, read through the security-definer `feed_post_images(post)` that `feed_post` (security invoker)
  carries as `images`; `create_post` took a fifth parameter `p_images` (the other kinds' parameters come with their waves).
- **Deleting**: a deleted post (hers, the Orga's, her account's cascade) queues its files in `chat_media_trash` (a `bucket` column) and the
  Edge Function `chat-media-sweep` takes both buckets; an upload no post points at goes after 24 h. **Hiding** (Orga) does not delete: the
  post comes back with „Wieder einblenden“, and the files are unreadable for everybody but the author while it is hidden.
- **Grid**: one photo in its own proportions (4:5 … 16:9), two side by side, one large + two, two by two; the mock's „1/3“ counter on one
  frame is replaced by the grid the dispatch asked for. A tap opens `UiMediaViewer` (growing out of the tile; the layer's morph now takes the
  origin's own corner radius); one photo at a time (no swiping between them).
- **Composer**: the kind pills Text / Foto in the sheet; photos are made ready on pick, uploaded when she shares (a photo that is up is not
  uploaded again on a retry); a photo post's words are a caption, optional.
- **Account deletion**: `my_feed_media()`; the data layer removes her photos before `delete_my_account()` as for the chat's.
- **GIFs in comments**: `feed_comments.media_url/width/height` (KLIPY's address, the chat's host check), `add_comment(…, p_media_url, p_media_width,
  p_media_height)`; the bar's „GIF“ chip opens the chat's picker; a comment keeps one of words and GIF when edited. Not stored in our storage.
- **e2e**: no `feed.spec.ts` any more (the diet): the photo post is one more step of `chat-media.spec.ts` (the same pipeline, the EXIF check on the
  stored object); the rules are `feed_media_test.sql` and `feed_comment_gifs_test.sql`, the layer `feed-photos.test.ts`, the grid `feed-image-grid.test.ts`.

## Wave F4 as built (2026-10-14): polls

Polls as the plan and the owner's answers define them (result only after the vote or once closed, only the creator sees who voted what, final vote, lock
after the first vote, 2–6 answers of words or books, single or multi select, optional end, commentable). Decisions made while building:

- **Closing: the clock decides, the job only tells.** A poll is closed from `ends_at` on: `feed_poll`, `vote` and `edit_poll` ask `ends_at <= now()`, so nobody ever
  reads or votes on a poll the job has not reached. The pg_cron job `feed-polls-close` (every 5 minutes, plain SQL: no Edge Function, pg_net or Vault) sets `closed_at
  = ends_at` and enqueues „Umfrage beendet“ once (`ended_pushed_at`). Close-on-read alone could not push (nobody is there at that moment), a cron alone would show a stale
  poll for up to five minutes; both together cost one function. `end_poll` (the creator, now) pushes at once.
- **Push**: to everybody who voted, and to the creator only when the poll ended by its end time (she knows when she ended it herself). The actor is the creator, so
  `push_wanted` lets this one kind reach its own actor, and `push_delivery` says `own`; the copy needs no genitive: „Die Umfrage von Eva ist beendet. Das Ergebnis steht fest.“ /
  „Deine Umfrage ist beendet. Das Ergebnis steht fest.“
- **The creator sees the result always** (the plan's rule) and may vote herself; the voter list is hers only. „Stimmen“ in the total is the number of **voters** (a
  multi-select poll's percentages are shares of the voters and add up to more than 100).
- **Locked, in the database.** Triggers on `feed_polls` and `feed_poll_options` refuse a change of question, single/multi or any option once a vote exists (a cascade is
  not a change: the trigger lets a post's, poll's or account's deletion through by trigger depth); the end may then only come earlier (a first end where there was none
  counts as earlier). `edit_poll(post, question, ends_at)` is the one writer; the UI changes the question and the end only: the answers are not editable even before the first vote
  (delete and ask again), the plan's „edit_poll“ names question and end, not options.
- **Book answers**: the book search's palette over the composer sheet; our server keeps the picked cover first (`books` function, as a profile list does, 6 s at most) and
  the path goes into the option (`^books/<hash>.ext`); a cover that could not be kept leaves the book with the cloth. A title typed in the search is a book with only a title.
- **Votes of blocked or banned members** are not counted for the one who blocked (the Feed's rule everywhere); a third member counts both.
- **Reports**: a reported poll's excerpt, and the text the Orga reads, is the question and the answers (`feed_poll_text`); the export lists her polls (answers and how many
  chose each, never who) and her votes.
- **A pinned poll** is drawn as an ordinary poll card first in the list: the lit announcement card has a headline, a poll has an interaction.
- **e2e**: none added. The rules are `feed_polls_test.sql` (102 cases), the calls and the store `web/tests/feed-polls.test.ts`, the helpers `feed-poll-pure.test.ts`.
- **Shared local stack**: another branch's `profile_second_location` migration (kept local on main, #259) redefines `export_my_data` on the shared database; the poll export
  is verified against this migration's own definition. Whichever of the two merges later rebuilds `export_my_data` from the other — both are on main now, and the
  second place's file (`20270426120000_profile_second_location.sql`, last of the three that rebuild it) is built from the latest of them, so the polls stay in.

## Book posts as built (2026-10-15)

Prototype first (three ideas as real components on a dev route, shots in `~/orca/specs/trappist/shots/fabkho-r10-feed-book/`), then the owner chose **all three**:
„Lese gerade / Gerade beendet“ (idea a + d merged: one kind, a status), „Wer liest mit?“ (b) and „Stelle“ (c). Decisions made while building:

- **A satellite table, like polls**: `feed_book_posts` holds the book and the status's fields (the plan's `book_title … book_status` columns on `feed_posts` were not built: five kinds of fields would have made `feed_posts` a
  grab bag). Check constraints tie every field to its status (a page only while reading, stars only when finished, a start day only for a call, a passage only for a quote), so no later function can break the shapes.
- **Five statuses, not four**: the plan's four plus `quote`. A passage is a book post of status `quote`, not a kind of its own, so the book sheet, the shelf hint, reports and the export treat it like the others.
- **The page is optional, the total too**: the book search does not know a book's page count, so she types the page she is on and, if she likes, of how many; only with both the card draws the bar (`UiProgress`, as Libellus' reading card).
- **Stars are text** (`★★★★☆` in the accent), as the owner asked; Libellus' `UiStars` (quarter stars) is not taken, there is no star token.
- **Joins**: `feed_book_joins` (no grant, no policy), written only by `join_book_read` / `leave_book_read`; idempotent; not on her own call; the count, the first three faces and her own part come with the post (`feed_book`), the full list from
  `feed_book_joiners`. Members she may not see (block, ban) are not counted. **No push** for a join and no group chat yet (the sheet says it comes later); both are small follow-ups on `feed_book_joins`.
- **The shelf hint is client-side**: `shelfHint` compares title (and author, when both have one; case, accents, punctuation and the order of an author's name folded) with her own SuB and Lieblingsbücher on her phone; „Nicht meins“ is never hinted;
  nothing about her shelf is sent.
- **The book sheet is the profile's** (`ProfileBookSheet`): cover, Klappentext, „In <App> öffnen“; the post keeps the ISBN and Klappentext the search had, and our copy of the cover (`books` function, 6 s at most, as for a poll's book answer).
- **Libellus**: taken over from its ReadingCard: the cover large at the left, the serif title, the author, the hairline `UiProgress`; from its covers the blurred copy behind a cover (`--blur-halo`) as the ground of a passage, under a veil of the card's
  own colour so the ink reads in both themes. Deviates: no lamp glow (`--opacity-glow` is 0 here), stars as text, a chip for the status.
- **Reports and the Orga**: the excerpt and the text she reads are the book, the passage, the verdict and the words (`feed_book_text`); the export lists her book posts and the calls she joined; Datenschutz says so.
- **e2e**: none added. The rules are `feed_book_posts_test.sql` (85 cases), the calls and the store `web/tests/feed-book.test.ts`, the helpers `feed-book-pure.test.ts`; the screens are `scripts/feed-book-shots.spec.ts`.
- **Shared local stack**: the migration is `20270420120000_feed_book_posts.sql`; it rebuilds `feed_post` (from the set-based reactions migration), `create_post`, `report_feed_item`, `admin_report` and `export_my_data` (from the polls migration)
  (so polls stay in `feed_post` and the export); `feed_post` is rebuilt from #268's set-based definition (`feed_reaction_summary`), so the migration runs after `20270401120000_feed_reactions_set_based.sql`.
