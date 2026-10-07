# Design round 2026-10 — decision

**Decision (owner, 2026-10-07): Bookretreats takes layout C, Libellus' design language all in,
as its design.** It is ported into the real app in steps ([port-plan.md](port-plan.md)); this
branch (`fabkho/bookretreats-design`) stays as the prototype and reference and is **not merged**.

## How we got here

1. Four **looks** over today's components (`?theme=`: Heute, Feiner, Briefpapier, Libellus):
   colour and type alone did not change enough.
2. **Layout B** (`?layout=b`), the owner's pick from the sketches (`layout-sketches/`): today's
   palette with a new structure — profile as a bookcase, iOS grouped settings, the chat as a
   stage with floating glass chrome.
3. **Layout C** (`?layout=c`): Libellus' whole language — its tokens, Geist / Geist Mono /
   Newsreader, glass chrome floating over the page, hairline rows, covers as objects, the
   serif for what people write. Built for Friends, chat, Karte, Mein Profil, the profile sheet,
   Profil bearbeiten, Einstellungen, sign-in / verify and the Orga's Übersicht. **Chosen.**

Reference shots of C: `layout-c.png` (all screens in a row) and `layout-c-<screen>.png`.

## What is decided

| Topic | Decision |
|---|---|
| Design language | Layout C: Libellus' tokens, type, chrome, rows, sheets, motion (see port-plan step 3). |
| Themes | Two colour themes on the same layout: **Papier** (Libellus light, default) and **Blau** (Bookretreats' own palette: cool paper, navy ink, periwinkle). A switch stays in the app; more themes (dark?) maybe later. Only colours change between themes, never layout. |
| Layout B, the four looks, the picker | Dropped. They live on in this branch only. |
| Profile | The head of option 4 (`layout-sketches/c-profil.png`): centred face, name, „age · town“ in mono, emojis large, her words in the serif italic. Below it a facts sheet (Liest, Trinkt, Hobbys, Dabei, Instagram, Goodreads), then „Was euch verbindet“ (sheet only), one shelf „Ihre / Deine Bücher“ (Top 3 then SuB, each labelled), Serien & Filme as posters, Nicht meins. **No counts, nothing said twice.** |
| Navigation | Tabs: Karte · Friends · Profil (· Orga for admins). No avatar in a header. Back buttons go **up** to the parent screen, never back through history. |
| Friends | The requests flow as built (first request as a lit card with „Was euch verbindet“, the rest as rows, „Von dir angefragt“ as one row of faces that unfolds animated), conversations, suggestions „Vielleicht passt ihr zusammen“ as a cover shelf with faces. |
| Chat | Floating glass chrome; the composer is a glass pill with field + send; Foto, GIF and Nummer teilen float **above** it as glass pills and stay while typing. |
| Shared UI | A Nuxt layer for the base components and the design system, built **inside this repo** first, shaped so it can move to its own package and Libellus can adopt it later. Libellus is not touched now. (Issue #70.) |
| E2E tests | Trimmed to the critical journeys while porting; the rest move to Vitest or go (port-plan step 1). |

## Still open (ask the owner before the step that needs it)

1. **Lichtscheine** — Libellus' soft cover-coloured glow (`CAmbient`) behind the profile head, on
   the first request card, on „Was euch verbindet“ and the Orga's birthday card. The owner
   rejected gradient cards in B. Keep in C or drop?
2. **Map band** — the owner sees a lighter band behind the weekend chips on the map in C. Not
   reproducible headless; the band element has no background. Needs a look in his browser.
3. **Theme switch placement** — now at the end of Mein Profil („Konto“ group). Owner said „in
   the settings“: move to Einstellungen („Darstellung“)?
4. **Tab transitions** — Libellus has none between tabs (instant, kept alive); the prototype
   crossfades. Follow Libellus?
5. **Springs on the map** — Bookretreats' marker drop / avatar pop use springs; Libellus forbids
   overshoot. Keep the map's springs as the one exception, or settle them too?
6. **Orga figures** — the Orga Übersicht keeps counts (15 Mitglieder, 16 neu, …) as Libellus'
   figure cells. Fine there?

## Follow-ups outside the design

- **Covers stored with the book.** The prototype looks covers up in the browser
  (`b/kit/covers.ts`, Apple Books → Open Library → Apple TV / Wikipedia for screens). Production:
  a `cover` column on `books` (and on screens), filled by the `books` Edge Function when a member
  picks a suggestion, plus a one-off backfill. C's shelves need it to look like the prototype.
- **„Was euch verbindet“ from the backend.** `b/kit/reasons.ts` computes it in the browser; it
  stands in for `shared_with()` of the matching task (branch `fabkho/bookretreats-matching`).
- **Shared layer extraction** (issue #70): once the layer is stable in Bookretreats, move it to
  its own package and migrate Libellus onto it.
