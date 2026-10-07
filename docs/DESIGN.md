# Trappist — Design Guideline

> Cool paper, navy ink, one periwinkle accent. A printed invitation, not an interface.
> People are the hero.

The design is **V4 "Feinschliff"**, chosen out of the playground on the `proto/design-playground`
branch (`/prototype-c?v=v4`, `web/app/components/proto-c/`). That prototype stays the **visual
reference** for screens this app has not built yet; this file is the rule. Where they disagree,
this file wins.

Lineage: structure and rhythm from `betterreads` (iOS-native chrome, 8pt grid, squircle cards);
palette, typography and ornaments from the bookretreats fair flyer, so the app feels like the
retreats. Deliberately **less glass, fewer layers, fewer effects** than betterreads.

> **Moving to layout C (port plan, docs/design-variants on the prototype branch).** Since step 2
> the colours, type and shared components are Libellus' design system: `design/tokens.json` (two
> colour themes, **Papier** — the default — and **Blau**, Bookretreats' own palette; only colours
> change between them), Geist / Geist Mono / Newsreader instead of Poppins / Lora, and the shared
> UI layer `web/layers/ui` (its README is the contract and the list of `Ui*` components). Screens
> not ported yet keep their structure and wear the new colours and type through the legacy role
> names in tokens.json. This guideline is rewritten for layout C in step 8; where it disagrees
> with tokens.json or the layer's README, those win.

## 1. Principles

1. **Faces first.** Avatars and names are the most important pixels on every screen. Chrome recedes.
2. **Paper, not glass.** Surfaces are matte and opaque. Exactly one element may be translucent: the
   floating tab bar. Nothing else blurs.
3. **One accent.** A single navy-periwinkle for primary actions. No secondary colored buttons, no
   gradients, no colored badges beyond unread/error.
4. **The flyer's hand, used sparingly.** Italic serif titles, ✦ list markers, the ruled field label,
   the bow. Each has exactly one job; an ornament that decorates is a bug.
5. **Native where it counts.** Navigation, sheets, keyboards, haptics, text sizes follow the
   platform. Custom only for the map and avatars.
6. **Calm motion.** Arrive slow, leave fast; nothing bounces outside the named exceptions (docs/MOTION.md).
7. **Light only** for v1. Dark mode is a later milestone — tokens are named so it can be added
   without a redesign.

## 2. Color

The **Bookretreats** palette: cool paper, pale periwinkle, navy ink. `design/tokens.json` is the
single source; the hex below is what it holds.

### Surfaces (cool off-white; hierarchy by value shift, never by border)
| Token | Hex | Use |
|---|---|---|
| `surface` | `#F7F9FC` | Screen background |
| `surfaceLowest` | `#FFFFFF` | Cards, tiles, sheets, inputs |
| `surfaceLow` | `#F0F3F9` | Grouped list background, chips at rest |
| `surfaceContainer` | `#E7ECF5` | Pressed state, dividers-as-bands |
| `surfaceHigh` | `#DDE3EE` | Skeletons, disabled fills |

### Ink
| Token | Hex | Use |
|---|---|---|
| `ink` | `#262A3A` | Primary text (no pure black) |
| `inkMuted` | `#545A6C` | Secondary text, captions, section labels |
| `inkFaint` | `#79839D` | Placeholders, tertiary, disabled labels |
| `outline` | `#B6BDCE` | Hairlines only where a value shift is not enough |

### Accent
| Token | Hex | Use |
|---|---|---|
| `accent` | `#3E5081` | Primary buttons, field labels, active tab, links, own map ring |
| `onAccent` | `#FFFFFF` | Text on accent (7.9:1) |
| `accentSoft` | `#DCE6F2` | Selected chip fill, request tile, the callout bar's ground, the bow |
| `onAccentSoft` | `#32384C` | Text on accentSoft |

### Semantic and map
| Token | Hex | Use |
|---|---|---|
| `success` / `successSoft` | `#4A6361` / `#CDE8E5` | Connected state, delivered ticks. Low volume |
| `error` / `errorSoft` | `#BA1A1A` / `#FFDAD6` | Validation sentences, error banner, destructive |
| `mapWater` | `#D5E2F2` | Water on the map; land is `surface` |

### Avatar fallback palette
Six warm, desaturated fills for initials avatars, picked deterministically from the member id:
`#D4ADA1 #E1C299 #A0BAB7 #CFC5B8 #E7BDB1 #C9B8A8` with `ink` initials. They are the one warm note
in a cool app, on purpose: faces.

Rules: no gradients, no pure black, no colored text except links and field labels in `accent` and
errors in `error`.

## 3. Typography

**Lora** for names, screen titles and headings — always *italic* — and for the one quoted passage,
where it is upright. **Poppins** for everything a member operates: prose, labels, buttons, numbers.

| Role | Family | Size / Line | Weight | Tracking |
|---|---|---|---|---|
| `display` | Lora italic | 34 / 40 | 500 | −0.3 |
| `title` | Lora italic | 24 / 32 | 500 | 0 |
| `heading` | Lora italic | 20 / 28 | 500 | 0 |
| `quote` | Lora upright | 17 / 26 | 400 | 0 |
| `body` | Poppins | 17 / 24 | 400 | 0 |
| `label` | Poppins | 15 / 20 | 500 | 0 |
| `caption` | Poppins | 13 / 18 | 400 (600 as a section label) | 0 |
| `overline` | Poppins | 12 / 16 | 600 | +1.6, uppercase |

- Serif only for names, titles, headings and the `quote`. Everything interactive is Poppins.
- Sizes are tokens in rem, so they follow the browser's font-size setting. Respect Dynamic Type up
  to 1.3×; layouts must not clip.
- Numbers (age, counts, code cells) use tabular figures.
- Fonts are self-hosted via Fontsource, **latin subset only**: Lora 400/400i/500/500i, Poppins
  400/500/600. Nothing else is precached.

### Field label vs. section label
The ruled label is a form signal, and loses its meaning if it marks everything.

- **Field label** (`FieldLabel`) — the question a control answers: the e-mail field, the invite code,
  the code cells, a chip group that asks something. `overline` in `accent`, uppercase, flanked by a
  short rule on the left and a full rule on the right. It is a real `<label for>` when it belongs to
  one control.
- **Section label** (`SectionLabel`) — everything else: Gespräche, Top 3, Wochenenden, Konto.
  `caption` semibold in `inkMuted`, sentence case, no rules, no uppercase.

## 4. Spacing, radius, elevation

**8pt rhythm** (`4` base): `xs 4 · sm 8 · md 16 · lg 24 · xl 32 · xxl 48`. Screen margin `20`.
Card padding `16`. List row height `56` min. Field height `52`, button height `50`.

**Radius**: `sm 8 · md 12 · lg 16 · xl 24 · pill 999`. Cards `lg`, tiles `xl`, inputs and code cells
`md`, chips/buttons `pill`, sheets `xl` top corners. Continuous (squircle) corners where the
platform supports them.

**Strokes**: `hairline 0.5` for a resting edge, `focus 1.5` for a focused or wrong field, `caret 2`.
No other line weights.

**Elevation**: two levels only.
- Resting cards and tiles: `surfaceLowest` + a `hairline` `outline` at 50 % + `0 4 20 ink/6%`.
- Floating chrome (tab bar, floating chips): `0 6 24 ink/10%`.
No other shadows. No inner highlights. No borders on buttons.

## 5. Chrome

- **Tab bar**: floating pill, inset 16 from the edges and the safe area, `surfaceLowest` at 92 % over
  a 12pt blur — the *only* translucent surface in the app. Three items: Karte · Inbox · Profil.
  Active: `accent` icon and label; inactive: `inkFaint`. Unread dot in `accent` on Inbox.
- **Navigation bar**: large title on root tabs (Lora italic), inline title with a back chevron on
  pushed screens. Opaque `surface`, hairline on scroll only.
- **Sheets**: native bottom sheets, grabber visible, detents `medium` and `large`. A sheet with
  actions has a **fixed action footer**: the actions sit at the bottom of the screen (sheet width, the
  sheet's surface, a hairline on top, the safe area below) and stand still while the sheet moves
  between its detents underneath — pulling it up pulls the content out from behind the footer, with
  the finger; the content is always there, right under the head, and leaves room for the footer at
  its end. Footer and sheet come in and leave together; dragged below `medium` towards closing, the
  footer goes down with the sheet. `medium` is no fraction of the screen: it is **header + action,
  no content** — exactly as tall as the grabber, the head and the footer, so the first tile lies just
  behind the footer and not even its top edge shows. The profile sheet opens at `medium` and carries
  a **screen's `surface`**, not `surfaceLowest`, so the white tiles on it still read.
- **Icons**: one monochrome 24pt line set, weight regular (SF Symbols on iOS, Material Symbols
  Rounded on Android). No emoji, no second icon style.

## 6. Components

**Avatar** — circle, sizes `24 32 40 56 96`. Photo or initials in Lora. On the map: `40` with a 2pt
`surfaceLowest` ring; your own marker gets an extra `accent` ring. Clusters: the same circle with the
count on `accentSoft`.

**Button** — four tones, no borders, pill.
- Primary: `accent` fill, `onAccent` label, height 50, full width in forms.
- Secondary: `surfaceLow` fill, `ink` label.
- Tertiary: text only in `accent`, height 44 — the quiet actions ("Andere E-Mail", resend).
- Destructive: text only in `error`, always isolated at the bottom of a screen.
- States: pressed = "Andrücken": scale 0.97, 1 px down and the 8 % ink overlay (filled tones) over
  `quick`, settling back over `standard`; held at least `quick` so a fast tap still shows (Reduce
  Motion: the ink only); disabled = `surfaceHigh` fill / `inkFaint` label, and text-only
  tones just go `inkFaint`. Busy replaces the label with a spinner and blocks the tap; the width does
  not change.

**Input** — `surfaceLowest`, radius `md`, height 52, `hairline` `outline` border, 16 horizontal
padding, the **field label** above, error text below in `caption`/`error`. Focus and error turn the
border into `focus` weight in `accent` / `error`. No floating labels.

**Code input** — six `md` cells over **one** transparent field with `autocomplete="one-time-code"`.
Six real inputs break iOS autofill and paste. The cell the next digit lands in shows a `caret`-wide
bar in `accent`, and only while the field has the keyboard.

**Checkbox** — the native control restyled: 22, radius `sm`, `focus`-weight `outline` border, filled
`accent` with a white check when ticked. The whole 44-high row is the touch target.

**Chip** — pill, height 44, `surfaceLow`/`inkMuted` at rest, `accentSoft`/`onAccentSoft` selected,
`label` text. Single- and multi-select look identical.

**Card** — resting elevation, `lg`, `card` padding. For grouped content and list rows; rows are
separated by a `surfaceLow` band, not by dividers. Chevron in `inkFaint` on navigation rows.

**Tile** — the Bento unit, radius `xl`: `plain` is a resting card, `accent` the `accentSoft` fill the
requests tile uses, `quiet` a flat `surfaceLow` block. Tiles carry the Inbox and the profile.

**✦ list** — every list of things a member wrote (books, genres, steps) is led by the sparkle in
`accent`, centred in the first line box. Never numbers, never bullets.

**✦ on connect** — the one other place the sparkle may appear, sanctioned on its own: when a
connection is asked for or answered, the connect pill gives off a short burst of ✦ ("Funkeln",
MOTION.md) in `accent` and `accentSoft` — seven when she asks, three when a yes arrives — which rise,
settle and go out within 1.5 s and are gone from the page afterwards. Never at rest, never under
Reduce Motion, never on any other button. Everywhere else the rule stands: ✦ leads a list, nothing
more.

**Callout** — a quoted passage. Plain `body` prose by default. **Only "Über mich"** gets the
emphasised form: a 4pt `accent` bar, `accentSoft` ground, text in the upright serif `quote`.

**Bow** — the flyer's ornament. **Exactly two places inside the app**: on the B of the wordmark on the
sign-in screen, and on the profile wizard's done screen. Nowhere else in the app, ever. Outside the app it
belongs to the brand (below): the app icon and the wordmark carry it, so does everything made from them
(the link preview, the install guide's cover).

**Brand** — the name, the icon and the wordmark; the masters and how they were chosen live in
[docs/brand/](brand/README.md).
- **Name.** The public name is **Bookretreats** (in full "Bookretreats with Nina"). "Trappist" is only the
  repo's and the code's name (identifiers, storage keys, test ids) and never appears where a member sees
  it: screens, titles, the manifest, mails, notifications, file names, the guide. The home-screen label is
  "Bookretreats".
- **Icon** (`docs/brand/bookretreats-icon.svg`, variant 4a): the Lora italic B in `accent` on `surface`,
  the bow on its top left corner like a hair bow (`accentSoft` fill, `accent` line). The PNGs in
  `web/public/` are generated from it (`node ../docs/brand/app-icons.mjs` from `web/`); never edit them
  by hand. The maskable icon keeps the motif inside the central 80 % circle.
- **Wordmark** (`docs/brand/bookretreats-wordmark.svg`): "Bookretreats" in Lora italic 500 in `ink`, the
  same bow on its B, "with Nina" under it in the `overline` style in `accent`. Outlined, no font needed. In
  the app (the way in: sign-in, sign-up, code) the word is the SVG, drawn inline in the theme's ink with the bow
  in its accent-soft, and "with Nina" is set as text under it, so it stays legible.

**Error banner** — a sentence that belongs to the whole form, not to one field (the request failed,
the config is missing): `errorSoft` ground, radius `md`, centred `caption` in `ink`, above the form.
A sentence about one field sits under that field instead.

**Empty state** — a 48pt monochrome line icon, a `heading` line, one `body` sentence, optionally one
primary action. Never more.

**Chat bubble** — own: `accent` / `onAccent`, radius `bubble` with a 4pt tail corner; other:
`surfaceLow` / `ink`. Max width 78 %. Timestamps in `caption` on long-press only.

## 7. Profile and Inbox

**Profile — "Kacheln" (decided).** "Mein Profil" and the profile sheet draw the **same body** out of
one component; only the frame differs. The tiles, in order:

1. **Wochenenden** — section label, the count right-aligned in `caption`/`inkFaint`, the titles below.
2. **Lieblingsgenres** (up to three, a ✦ list) and **Nicht meins** side by side, two tiles in one row.
3. **Top 3** — a ✦ list of "Titel — Autorin".
4. **Über mich** — the emphasised callout, the one place the serif quote and the accent bar appear.

"Mein Profil" adds the head with the avatar and "Bearbeiten", and the Einstellungen row below. The
sheet adds the grabber, the ⋯ menu and the pinned action area.

**Alternative: "A Offen".** The same content with no containers at all — hairlines and whitespace do
the grouping. Documented and kept switchable with one prop; not the default.

**Connect actions** live in the **pinned bottom area of the profile sheet**, unboxed — never as a
card in the content. The states: `Verbinden` (primary) → `Angefragt` (secondary, with the hint
sentence, tap to withdraw via confirm) → `Annehmen` / `Ablehnen` (primary + tertiary pair) →
`Nachricht` (primary). `Verbinden`, `Angefragt` and `Nachricht` are one pill whose state changes
with "Funkeln" (MOTION.md); the question and the incoming pair crossfade over it.

**Inbox — Bento.** Two summary tiles at the top (what is unread, who is waiting — the second in the
`accent` tone with the requesters' avatars stacked), then the first open request in full so it can be
answered without a tap, then the conversations as compact tiles.

## 8. Map

MapLibre style tuned to the palette: land `surface`, water `mapWater`, roads off below zoom 9, labels
in `inkMuted`, borders `outline`. No POIs. Markers are avatars only. The map runs edge to edge, up
under the status bar. **Filter chips float at the top, over the map, no band**: each chip on its own
`surfaceLowest` (selected: `accentSoft`) with the chrome shadow, in one row inset from the edges that
scrolls sideways, under the safe area; no blur (the tab bar stays the only translucent surface).
Place names never lie under a marker or under the chips: they are left out there.

## 9. Language & tone (UI copy)

- **German**, informal **du**. English secondary.
- Warm, short, no exclamation marks, no emoji in system copy. Sentences, not fragments, for empty
  states and errors.
- Verbs on buttons: "Verbinden", "Annehmen", "Ablehnen", "Nachricht", "Nummer teilen", "Speichern".
- Never "User"; say "Mitglied". Never "Match". Weekends are "Wochenenden". The organizer is referred
  to by name (configurable), not "Admin".
- Errors say what happened and what to do: "Keine Verbindung. Wir versuchen es gleich noch einmal."

## 10. Accessibility

- Contrast ≥ 4.5:1 for text; `inkFaint` only for placeholders and non-essential labels.
- Touch targets ≥ 44×44, including the quiet text buttons.
- Every field label is a real label; the sentence under a field is announced with it.
- The italic serif is for headings and the one quote, never for running prose or for a control.
- Every avatar marker has an accessibility label "Name, Stadt".
- The map has a list alternative: Inbox → "Alle Mitglieder" for screen-reader users.

## 11. Don'ts

- No glass beyond the tab bar, no gradients, no glow, no inner highlights.
- No bow outside its two places. No ✦ as decoration (the connect burst, §6, is the one exception). No ruled label above anything that is not a
  form question. No callout bar outside "Über mich".
- No dashed borders, no pinstripes — those belong to the rejected "Briefpapier" variant.
- No more than one accent color on a screen; no colored avatar rings except the own-marker ring.
- No hex values or arbitrary pixels in a component: if a value is missing, it becomes a token.
- No custom tab bar animations, no morphing pills, no dark mode in v1.
- No illustrations with people; use faces from the community instead.
