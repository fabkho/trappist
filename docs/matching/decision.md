# Matching — decision

Decided by Fabian in the design round. This is the input for the implementation task: a **first
minimal version**. Confirmed by Fabian: variant B named „Friends“, no number, the host is never
suggested, opt-out on by default, the high-fit push as a separate follow-up task.
Background: [ideas.md](ideas.md), [scoring.md](scoring.md), prototype:
[prototypes/g-friends.html](prototypes/g-friends.html) (all variants: [prototypes/index.html](prototypes/index.html)).

## Chosen direction: Variant B, the tab „Friends“

The Inbox tab becomes **„Friends“**. The name is English in the German UI too (an exception to
DESIGN.md §9 „German, du“, made on purpose). It stays the second of three tabs (Karte · Friends ·
Profil), with the people icon, and it is the one place for everything between members:

1. **Übersicht** — the two summary tiles as today (unread; requests waiting, `accent` tone).
2. **Anfragen an dich** — every incoming request, each with **1–2 reasons** („Was euch verbindet“)
   above Annehmen / Ablehnen. The reasons help her say yes.
3. **Von dir angefragt** — her outgoing requests, compact rows with „Angefragt“.
4. **Gespräche** — as today.
5. **Vielleicht passt ihr zusammen** — up to six suggestions in a horizontal row: face, name, city,
   two reasons, „Ansehen“ (opens the profile sheet). Only members she is not connected with and has
   no open request with. Under the conversations on purpose: chats come first.
6. **Alle Mitglieder** — the existing list alternative (DESIGN.md §10).

And on the **profile sheet** (from the map, a request, a suggestion): the tile **„Was euch
verbindet“** above the profile body — up to four reasons as a ✦ list, plus at most one
„Gesprächsstoff“ line. With nothing in common: „Noch nicht viel. Vielleicht findet ihr es im
Gespräch heraus.“ (quiet tile).

**No number.** Members see reasons, never a percentage or a „Viel gemeinsam“ label. The score only
orders the suggestions (scoring.md: as a number it reads low and bunched, median 17 %).

## Follow-up task (separate): push for a very high fit

Fabian liked the push from Prototype E. A follow-up task, after the Friends tab ships:

- When two members newly reach a **very high fit** — e.g. a new member completes her profile, or a
  profile edit adds a shared book — send a push: „**Ida und du habt viel gemeinsam** · Ihr liebt
  beide ‚Altes Land‘.“ Tapping opens Ida's profile sheet (sketch: `g-friends.html?push=1`).
- „Very high“ = strong reasons, not a raw score: e.g. ≥ 2 strong reasons (shared Top-3 book, shared
  weekend, shared „Nicht meins“, shared SuB, same city), or the pair is in both members' top 3.
- At most one such push per member per week; never twice for the same pair; never for connected
  members, open requests, blocks, bans, the host or the hidden admin.
- Its own switch in the notification settings (next to requests / messages / accepts), on by
  default like the others, respecting `notification_prefs`.
- Whether both members get it or only the one who did *not* trigger it: open (see below).

## Data needed

Nothing new is stored for the first step; matching reads only public profile fields, already
behind the profile gate (since r10 the database keeps what it derives from them, each member's side, in a cache it
rebuilds after every change: `20270402120000_matching_cache.sql`; derived, not new data):

| Field | Source | Role |
|---|---|---|
| Top 3, Nicht meins, SuB-Leichen | `books` (kind top / hate / sub) | strongest signal; titles folded (case, punctuation, articles, umlauts) and author as a fallback |
| Weekends | `profile_weekends` | strong („Ihr wart beide bei …“) |
| Genres (+ own word) | `profiles.genres`, `genre_other` | weighted by rarity |
| Serien & Filme, Lesesprache, Drinks, Hobbys, Emojis | `profiles` („Mehr über dich“) | small weights, nice sentences |
| City, pin — and a second place since r10 (`city2/lat2/lng2`) | `profiles.city/lat/lng` (jittered) | same city over both places, or under 60 km rounded to 5 km, over the nearest of the up-to-four pairs |
| Age | from `birth_date` | small weight, **never a reason**; may be dropped |

Suggested shape: a `security definer` Postgres function, e.g. `member_suggestions()` → the caller's
top six (`member_id`, `reasons jsonb`) and `shared_with(p_id)` → the reasons for one member (for the
sheet and the request tiles). Reasons come back as **data** (`{"kind":"book","title":"Altes Land"}`,
`{"kind":"weekend","title":"…"}`, `{"kind":"city","city":"Köln"}`), and `app/copy/` turns them into
sentences. Weights and the prior as in `score.mjs`; at ~50 members (≈1 200 pairs) computing on
request is cheap, no table needed. A table (`member_fit`, refreshed on profile change) only becomes
useful for the follow-up push, to detect a pair that *newly* became very high.

## Privacy and tone

- Only fields both may already see (profile gate, `member_visible`); never Instagram/Goodreads,
  phone, date of birth, Orga data, reports.
- Excluded from suggestions and reasons: blocked (either way), banned, the hidden admin, **the host**
  (she is at every weekend and fits everyone by weekends), members without a complete profile.
- No ranking is visible: suggestions are six faces, not a list with a top and a bottom; no number
  anywhere; nothing tells her how she ranks for someone else.
- **Opt-out** in Einstellungen: „In Vorschlägen erscheinen“ (on by default). Off = she is in nobody's
  suggestions and nobody gets a push about her; she still sees reasons on sheets (they are made of
  what both can see anyway).
- Age is never a reason; distance only as same city / „etwa 30 km“, never finer than 5 km.
- „Gesprächsstoff“ (she loves what you could not stand) is playful copy and never lowers the order.
- Never the word „Match“ (DESIGN.md §9) — in copy, pushes, code comments meant for members.

## Docs to update with the implementation

SPEC.md §4.4 and §6 (tab name, sections), docs/DESIGN.md §5 (tab bar: Karte · Friends · Profil),
§7 (Inbox → Friends, the suggestion row, the „Was euch verbindet“ tile), §9 (the „Friends“
exception), docs/parity.md (the Inbox screen), the guide (docs/guide/anleitung.md) where it says
„Inbox“. Route `/inbox` may stay as the path or become `/friends` (open).

## Answered (Fabian, 2026-10-06)

1. **Route:** move to `/friends`, with `/inbox` (and `/inbox/<id>`) redirecting there, so existing push
   deep links and bookmarks keep working.
2. **Follow-up push:** only the member who did *not* cause the new fit (e.g. the long-time member
   when a newcomer completes her profile).
3. **Age:** dropped from the score entirely.
4. **Titles across languages:** a work id does **not** solve it. Checked against Open Library: „Pride
   and Prejudice“ (`/works/OL66554W`) and „Stolz und Vorurteil“ (`/works/OL41655717W`, and a second
   one) are separate works, and so are „I Am Legend“ / „Ich bin Legende“ and „Der Zauberberg“ /
   „The Magic Mountain“; even one language often has several works. Apple Books has no work grouping
   at all. So: the **author** is the bridge (folded author names: „Ihr mögt beide Jane Austen“ as a
   reason, weaker than the same book). A cross-language link (e.g. Wikidata's work item, which carries
   labels in both languages) stays a later idea, not part of this version.
5. **Calibration:** two weeks after go-live, one look at the real distribution (aggregates only, no
   names), then tune the weights.
