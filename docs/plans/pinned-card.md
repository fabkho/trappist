# Pinned announcement card: ideas (phase 1, prototype only)

Mock: `docs/plans/pinned-card/pinned-card-mock.html` (self-contained, real tokens and fonts; `?theme=papier|blau`, `?solo=1&idea=a..e&state=collapsed|long&freeze=1`).
Rebuild from `web/`: `node ../docs/plans/pinned-card/build.mjs`. No production code changed. Shots: `web/test-results/shots/fabkho-r10-pinned-card/`.

Libellus has no ticket or letter card; only the lit card (`UiAmbient shape="card"`) exists there and is what (a) and (e) keep.
Every idea is the one lit-or-special card on the Feed (DESIGN.md §11 allows exactly one exception: any of (b)–(d) needs that rule extended).

| Idea | Look | Needs beyond today's post | Effort |
|---|---|---|---|
| (a) Refined | Softer ambient (62 %), Nina's avatar + „Ankündigung von Nina“, serif `title` headline, pin in a circle | nothing | S |
| (b) Brief von Nina | Paper texture, slight tilt, wavy lower edge, stamp „Post von Nina“, signature „– Nina“ | nothing (signature = author name) | M: texture asset, §11 exception |
| (c) Ticket | Perforation, date block, title, place, „Dabei!“ / „Mehr erfahren“ | date (start/end), place, CTA type; „Dabei!“ = RSVP table + RLS + pgTAP + Datenschutz + `export_my_data` | L (M without RSVP, CTA as link) |
| (d) Cover banner | Header image (Volume cover or F3 photo) over the text | first photo exists (F3); optional Volume cover as source | S–M |
| (e) Glint | Current card plus one light streak on appear, pool breathes twice, tab dot pulses; Reduce Motion: static | nothing | S, motion tokens only |

Mock shortcuts (not for production): literal px in the notch mask, a CSS `filter` for the drop shadow, placeholder cover.
Open: owner picks one or more; (c) and (d) can share a „rich announcement“ with optional date/place/image fields.
