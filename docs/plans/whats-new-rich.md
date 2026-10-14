# Was ist neu, reicher — a prototype and the decision it asks for

Prototype branch `fabkho/whats-new-rich-2` (rebased onto `main` after the 1.21.0 release; PR, **not to be
merged**): the sheet as it could be, built against the shipped 1.21.0 note. What is real, what is a
stand-in and what it would cost to productionise is below; the recommendation is
[Option A](#option-a--a-line-under-the-bullet-recommended).

## The decision

Two questions, and the owner decides both. Everything else in this file is the reasoning for them.

1. **The note format.** How does `app/content/whats-new/<version>.md` grow from a flat bullet list
   into per-item blocks — a heading, a picture, one sentence — while **every existing note file keeps
   working unchanged** and the rules in `utils/whatsNew.ts` (and `tests/whats-new.test.ts`, which reads
   the real files) stay intact? Options A, B and C below.
2. **The pictures.** Where does the art come from, and how many items earn one? The prototype's answer
   (and the owner's own correction while building it): **a picture is for what a member has to *see* —
   a gesture, a thread of answers. A cue, a hint, a limit, a fix stay a sentence.** In 1.21.0 that is
   two items of the seven the shipped 1.21.0 note has.

| | Format | Art | Verdict |
|---|---|---|---|
| **A** | `title:` / `art:` on indented lines under the bullet | an app-owned inline drawing, named by the note | **Recommended, and built** |
| **B** | a `##` heading block per item, no bullets | same | Rejected: an old app shows no note at all |
| **C** | one folder per version, one file per item | same | Rejected for now: more work for the author, no gain for the member |
| (D) | A, plus a playable drawing (`action:`) | a small demo you can try in the item | Sketched, not built — see [Option D](#option-d--something-to-try-not-built) |

## Where it is today

- `utils/whatsNew.ts` reads one file per release: an optional `---` block with `date:`, then the
  bullets. `parseNote` keeps the bullet texts (`items: string[]`) and nothing else; `releaseNotes`
  picks the note of `version.txt`'s version (else the newest older one); `whatsNewOnStart` decides
  whether the sheet opens by itself. `nuxt.config.ts` reads `version.txt` and the folder at build
  time, so one note ends up in the bundle.
- `ShellWhatsNewSheet.vue` is one `UiSheet`: a mono version line, then a dotted list of five to eight
  plain bullets.
- The notes are hand-written German ("du"), one file per release a member notices; the rules are in
  `app/content/whats-new/README.md`.
- The pipeline is full of items that are **about gestures and pictures**: chat replies (built, #232),
  Feed comments (1.21.0), Feed photos (F3) and polls (F4), voice messages, GIFs, reactions, the book
  sheet. For those a sentence is the weakest possible carrier, and the sheet becomes a wall of text.

## Option A — a line under the bullet (recommended)

```md
- Neu im Feed: Kommentare. Schreib unter einen Beitrag, antworte auf Kommentare, …
  title: Kommentare im Feed
  art: feed-comments
- Lange Beiträge enden in der Liste jetzt mit „… mehr“: Ein Tipp darauf zeigt den ganzen Text.
```

- **What the member sees:** the same list, with the same dot and the same sentences. Two of the eight
  items of 1.21.0 are taller: a serif heading, a drawing in an inset panel, the sentence under it, and
  then the next bullet. The other six are byte for byte what they are today.
- **What the format needs:** two lines, indented under a bullet. `parseNote` grows by a regex and a
  second array (`blocks`, the same bullets with `title` and `art` filled in) and returns `blocks` only
  when at least one item has one — so a note that is a plain list produces exactly today's object
  (`toEqual({ version, date, items })` still holds, and `items` stays `string[]` for every consumer).
  `releaseNotes` and `whatsNewOnStart` are untouched. A note may name a picture this build does not
  have: nothing is drawn.
- **How it degrades:** three ways, all calm. (1) An app that knows nothing about the keys — an older
  build, a native port that has not been taught, an old cached bundle — reads the bullets and skips the
  indented lines, because a parser that only knows `- ` never saw them: **the note files of the past
  and of the future are the same file**. (2) A typo in an `art:` name draws nothing; the sentence and
  every item after it stay. (3) Without a note at all, nothing changes (`whatsNew.none`).
- **What it costs:** ~35 lines in `utils/whatsNew.ts` (mostly the comment that explains the contract),
  ~60 lines of tests, ~15 lines in the sheet, one component per picture. The two drawings of the
  prototype are ~5 kB of JS+CSS in the bundle (inline SVG and keyframes, no images, no dependency);
  the demo words in `copy/settings.ts` are ~1 kB of that and would go once real notes exist. Reading
  cost for the author: two extra lines per item that earns them, none for the rest.
- **Verdict:** the smallest change that answers the brief, and the only one where "every existing note
  file keeps working unchanged" is literally true in both directions.

## Option B — a `##` block per item, no bullets

```md
## Kommentare im Feed
art: feed-comments
Schreib unter einen Beitrag, antworte auf Kommentare, …
```

- **What the member sees:** the same sheet, with headings instead of dots (`title` and the block's
  first line), and a picture per item.
- **What the format needs:** a real block parser (`##` starts an item, the lines under it are its
  keys), and `items` would have to be **synthesised** from the blocks so the flat list still has
  something to show. That is a rewrite of `parseNote` and of what a note *is*, not an extension.
- **How it degrades:** badly at the far end. A file in this form has no bullets at all, so **an app
  that only knows bullets reads no note** and shows "Zu dieser Version gibt es noch keine
  Neuigkeiten." — worse than a plain list. Keeping bullets alongside the blocks would work, and is
  duplicate content in every file.
- **What it costs:** more than A everywhere (parser, the tests that pin the flat shape, the README),
  plus the loss of the one property the owner asked for.
- **Verdict:** rejected. It buys a nicer authoring shape at the price of the compatibility rule.

## Option C — one folder per version, one file per item

`app/content/whats-new/1.21.0/01-kommentare.md` … with frontmatter (`title`, `art`, `order`).

- **What the member sees:** the same sheet as A. Nothing better, nothing worse.
- **What the format needs:** `nuxt.config.ts` reads a directory (a file per version *or* a folder),
  `parseNote` gains a frontmatter reader next to the bullet reader, and the order comes from the file
  name. Every release becomes five to eight files instead of one.
- **How it degrades:** the same as A at the member's end (the build flattens the folder into the same
  `items` + `blocks`), so the member-facing risk is nil — the cost is all on the author and the build.
- **What it costs:** more code in the build, more files per release, a new rule in the README, and the
  `tests/whats-new.test.ts` block that reads the real files has to learn two shapes. It pays off only
  if a note item ever needs a **real asset of its own** (a photo, a video, a per-item text file) — and
  that is what Option A's `art:` name can grow into without changing the file shape.
- **Verdict:** not now. The right move if and when a note item needs a file that is not text.

## What the prototype builds (Option A, with the drawings)

Files, all additive:

| File | What it is |
|---|---|
| `web/app/utils/whatsNew.ts` | `WhatsNewItem`, the two keys, `blocks` on a rich note. `items` unchanged. |
| `web/tests/whats-new.test.ts` | the rich form, the fallback, the unknown-key cases, the picture names in the real files |
| `web/app/utils/whatsNewArt.ts` | the names of the pictures this build draws (the whole contract) |
| `web/app/components/whats-new/Art.vue` | the inset panel and the name → component map; an unknown name draws nothing |
| `web/app/components/whats-new/art/ChatReply.vue` | the swipe right, the quote over the field, the answer that carries it, the tap that jumps back (a loop) |
| `web/app/components/whats-new/art/FeedComments.vue` | a post as its raised card, a comment, a reply one level in with „@Name“ in the accent |
| `web/app/components/shell/ShellWhatsNewSheet.vue` | heading, drawing, sentence; the plain list otherwise |
| `web/app/content/whats-new/1.21.0.md` | the note, with `title:`/`art:` on the two items that earn them |
| `docs/parity.md`, `README.md` (the note files) | what the member sees, and the new lines for the author |

**Which items got a picture, and which did not** (the owner's calibration, 2026-10-14):

- **Feed comments with replies** — yes: the release's headline feature, and the shape (a card, a
  comment, a reply one level in) is the thing itself.
- **Chat replies** — yes, and with motion: swipe right, the quote bar over the field, the quote inside
  the answer, the jump back. 1.21.0 shipped with the reply itself (#235), so the drawing now hangs on the
  sentence that release wrote („Neu im Chat: Antworten. Wisch bei einer Nachricht nach rechts …") — the
  prototype first carried this item as a Vorschau, and the shipped note replaced that wording.
- **„… mehr“ cue, spam-folder hint, the Feed's notification switches, the contact-request limit, the
  sheet fix** — no picture. They are sentences; a drawing beside them is noise in a sheet a member
  reads once. This is the interesting half of the owner's correction: the format *can* decorate every
  item, and the notes should not.

## The drawings: where the art comes from

- **Inline, in the app, by name.** `art: chat-reply` names a Vue component that draws the feature out
  of the app's own shapes, tokens, type and icons (`UiAvatar`, `UiIcon`, `surface-raised`, `edge-faint`,
  `shadow-raised`, `accent`, `accentInk`, `fill`, the serif). No image file, no new dependency, no
  Lottie, no external host, nothing from the owner's data — **and no real member in it**: the faces are
  initials, the words are invented (`copy/settings.ts` → `whatsNew.demo`), and where the app has the
  words for what the picture shows, the picture uses those („Antworten“ is `copy/feed.ts`, the
  composer's field is `copy/chat.ts`).
- **Why not an `<img>`/SVG file per item:** a loop inside an `<img>`-embedded SVG cannot be paused, so
  it would keep moving for someone who asked for less motion. Inline is what makes Reduce Motion work.
  A still could live as a file later (a `MediaViewer`-style asset), and Option C's folder is where it
  would go.
- **Why not a real screenshot:** the honest picture of a chat reply is a chat with a real conversation
  in it, and that is member data. A mock drawn in the design language is allowed to be wrong in ways a
  screenshot of production cannot be.
- **What is a stand-in (say it plainly):** the drawings are **drawn at `caption`/`footnote` size**, not
  at the size the screens really use, so an item stays the height of a glance; the `reply` arrow is
  drawn inline in `ChatReply.vue` because the icon lands with #232 (added to `UiIcon`); the panels are
  not tappable (tapping the drawing does nothing); and `FeedComments.vue` mirrors the shapes of
  `FeedPostCard`/`FeedCommentItem` without sharing their code — a production version should borrow the
  real components with demo data instead of redrawing them.

## Accessibility and both themes

- The panel is `aria-hidden`: the sentence carries the item, and a drawn mock read out loud is noise.
  The scroll region stays a Tab stop (`scrollable-region-focusable`), and nothing in a drawing is a
  control.
- The loop runs on the app's own loop tokens (`--duration-wave` / `--ease-wave`, 1600 ms) and the
  global Reduce Motion rule stops it at once; each scene keeps a **still that shows the same thing**
  (the bubble where the finger left it, the arrow lit, the quote marked), so the picture does not lose
  its point without motion.
- Both rooms are the same component: Blau and Papier differ in colour only, and the drawings use role
  names (`surface-raised`, `fill`, `ink-faint`, `accent-soft`), never a value.
- Keyboard: `Fertig` (Esc, the scrim, the system Back) as today; the sheet's content adds no control.

## What productionising it costs

Rough, and honest about what is unknown:

| Piece | Work |
|---|---|
| The format, parser, tests, README | **done here** (~1–2 h); refactoring into the note parser of a native port is the same shape |
| The sheet (`title`, panel, sentence) | **done here** (~1 h) |
| One drawing (a scene like `ChatReply`) | **~2–4 h each** for the ones that exist to copy (a post, a comment thread, a swipe). F3 photos and F4 polls need a drawn photo grid and a drawn poll; voice messages need a drawn waveform; a *new* kind of screen (the book sheet) is a day |
| The set of drawings for the next two releases | 4–6 drawings ≈ **2–3 days**, and it is design work, not typing: someone has to decide what a drawing *says* |
| Where the drawings live | they are code, so they ship with the app and grow with it (2 drawings ≈ 5 kB; ten ≈ 25 kB). Nothing is fetched, nothing breaks offline |
| Note authoring | the same file, two extra lines per picture: an editor needs to know the names, so the README's list stays the contract |
| iOS/native | a picture set drawn in SwiftUI is a second implementation of the same drawings; a native port can also show none (Option A degrades to the sentence). Worth a decision before the port |
| Tests | the unit tests here; one Playwright step already clicks the sheet. A visual check of a drawing is not automatable — a drawing is judged by eye, in both themes |

## Option D — something to try (not built)

The brief asked for "maybe something you can try right there", and the format has room for it: a third
key, `action:` (the label of the one thing the picture can do), with the drawing holding a small demo —
the „… mehr“ cue expanding a demo post in place, the blink of the quote jumping. The prototype had both
(**a playable** `feed-more` scene with a quiet button under it, ~60 lines) and the owner cut it while
reviewing: the cue is a trivial thing nobody needs a demo of, and a second button in a note a member
reads once is a control for its own sake. The key is not in the parser; if a future item genuinely
needs a demo (a poll you vote in? a swipe you try?), it is the same two lines of parser plus a scene
that exposes the state — **do not build a demo for an item whose sentence already says it all.**

## What the prototype deliberately leaves out

- **No rewrite of the note machinery.** `items`, `releaseNotes`, `whatsNewOnStart`, the storage key,
  the update rules and every existing note file are untouched; the sheet falls back to the dotted list.
- **No new pictures beyond the two** (F3/F4/voice/GIF/book sheet are in the proposal as work, not in
  the prototype), and **no `action:`** (Option D).
- **`version.txt` is not touched.** `main` is 1.21.0 (the release landed), so the build embeds the
  1.21.0 note by itself and the release PR keeps owning that file. The prototype first bumped it locally,
  before the release existed; that line is gone from the branch.
- **The 1.22.0 candidate note** (`app/content/whats-new/1.22.0.md`) is the same seven sentences as
  1.21.0 with the same two drawings, so a build of 1.22.0 opens the illustrated sheet by itself
  (`whatsNewOnStart` only auto-opens a note of exactly the version the build *is*). It carries no new
  claims and it is the owner's/coordinator's call whether it stays: the next release (Feed photos,
  polls) should really get its own note, and until then 1.22.0 stays quiet without the file.
- No new npm dependency, no token change (`node design/build.mjs --check` stays green), no change to
  `app/assets/css` or the layer, no new `Ui*` component (the drawings are app components).

## Open questions for the owner

1. **One picture per feature, or one picture per release?** Two of seven items is a list with two
   lamps; a single picture at the top (the release's one big thing) is another way to answer the same
   need. Cheap to try: the second is a note with one item.
2. **Who draws them, and how close to the real screen may a drawing be?** The prototype's drawings are
   recognisable but not pixel-true; a member who updates and then looks for the drawing's exact bubble
   will find a similar one. Is that fine, or should the drawings be diagrams (an arrow, a finger, a
   folder) rather than little screens?
3. **Motion: a loop, or a loop you start?** The prototype loops the swipe on its own (1600 ms, once
   per turn). Calmer would be a still with a play button (Option D's `action:`), at the cost of the
   member having to press something to see the one thing the item is about.
4. **Does the native port draw them again in SwiftUI, or show the sentence?** This decides whether the
   picture set is a design asset or app code.

## How to look at the prototype

```sh
cd web && pnpm dev                     # or the branch's own port: PORT=3103
# Einstellungen → unten „Version 1.21.0 · Was ist neu“
```

- `pnpm exec vitest run --project unit tests/whats-new.test.ts` — the format and the fallback.
- `pnpm test` — the whole unit and stack suite. The e2e diet removed the sheet's own step from
  `e2e/settings.spec.ts` (parity: "no e2e flow"); the shot script below still drives the sheet end to
  end in a browser.
- `pnpm exec playwright test -c playwright.guide.config.ts whats-new-shots` — the shots
  (`WHATS_NEW_SHOTS=<dir>`), and `whats-new-motion-shots` for the frames of the loop.
- With `version.txt` at `1.22.0` (locally, uncommitted) the same script shoots the 1.22.0 candidate note,
  which is the only way to see it: the sheet only opens a note of the version the build *is*.
