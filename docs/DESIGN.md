# Bookretreats — Design Guideline

> Warm paper, ink, one accent. A printed invitation, not an interface. People are the hero.

Bookretreats speaks **Libellus' design language** (fabkho/libellus, its `docs/DESIGN.md`): the same
components, tokens, type and motion, in the app's own two colour themes. The design round chose
**layout C** over four variants (decision and port plan: `docs/design-variants/` on the branch
`fabkho/bookretreats-design`), and the app was ported to it screen by screen. This file is the rule
for everything built after the port: what the design wants, the tokens it is made of, the
components and when to use them. Motion has its own file, [MOTION.md](MOTION.md); what each screen
does is [parity.md](parity.md). Where this file and `design/tokens.json` or the base's README
disagree, those win.

The structure comes from Libellus (iOS-native chrome, hairlines, a floating glass tab bar, sheets);
the feeling from the bookretreats fair flyer: the sparkle ✦, the bow, the serif of what people write.

## 1. Principles

1. **Faces first.** Avatars and names are the most important pixels on every screen. Chrome is ink
   and hairlines and recedes.
2. **Hairlines, not boxes.** Edges are half-pixel rings and dividers inset under the text. Cards are
   a slightly raised surface, rows sit in an inset group. Value shift before outline.
3. **One accent, used sparingly.** The accent marks the one thing that is lit right now: the
   current tab's dot, the focused field's rule, a sheet's action, a caret, a switch that is on.
   Never decoration. The primary button is ink, not the accent.
4. **Small, precise type.** Geist for the interface, tabular Geist Mono for figures, dates and the
   small uppercase eyebrows, Newsreader for what people write and for titles.
5. **Floating chrome over the content.** The tab bar is a small glass capsule; round buttons are
   glass; sheets rise over a scrim and the page under them stays where it is. Glass is for floating
   chrome only.
6. **Two rooms, one design.** **Blau** (the default) and **Papier** are the same screens with two
   sets of colour values. Nothing is designed for one theme only, and a component never asks which
   one is on.
7. **The flyer's hand, used sparingly.** The sparkle ✦, the bow, the italic serif name. Each has one
   job; an ornament that decorates is a bug.
8. **Calm motion.** Arrive slow, leave fast; nothing bounces outside the named exceptions.
9. **Native where it counts.** Navigation, sheets, keyboards, haptics and text sizes follow the
   platform. Custom only for the map and the faces.

## 2. Color and themes

### The layer and the tokens

The shared components live in the UI base, `@fabkho/ui` (github.com/fabkho/ui): `Ui*` components,
composables, utilities and the base CSS. Its docs are Storybook (https://fabkho.github.io/ui/) and its
README (the contract: install, tokens, overrides, portable-by-default rules). `web/AGENTS.md` carries the
rules for working on it from this app.

One source for the values, `design/tokens.json`. `node design/build.mjs` writes
`web/app/assets/css/tokens.generated.css` (the Tailwind v4 theme) and the iOS tokens; `--check`
(CI, `docs/CI.md`) fails when they are stale. Never edit the generated files. A value that differs
between themes has `{ "papier": …, "blau": … }`. Tailwind's own palette, radii, shadows, type scale
and easings are switched off: only tokens exist. No hex values or arbitrary pixels in a component:
a missing value becomes a token.

### Themes

- **Blau** is Bookretreats' own palette and the default: cool paper, navy ink, the bow's periwinkle.
- **Papier** is Libellus' light room, the one the switch turns on: warm paper, near-black ink, the
  lamp amber.
- Only colours change between them, never layout. The chosen theme is the attribute
  `html[data-theme]`; the generated CSS holds one block per theme (`[data-theme='papier']`), the
  default (Blau) sits on `:root`.
- The choice is a setting of the device (`bookretreats.theme` in local storage, never in Supabase),
  made in Einstellungen, applied before the first paint, and kept when the member signs out
  (`utils/theme.ts`, framework-free, `tests/theme.test.ts`). The browser chrome and the installed
  app's status bar follow it.
- Decorations are theme properties: **glow and halo are 0 in both themes** (no cover lights the
  room, no gradients, no Lichtschein), set by `--opacity-glow` / `--opacity-halo`. One named exception:
  the Feed's pinned announcement is lit (`--opacity-announce` 0.9, pools `announcePoolA/B`: Papier amber,
  Blau periwinkle; `UiAmbient` `pool` and `strength`), see §11.

### Colour roles

Screens name the role (`bg-surface`, `text-ink-muted`, `shadow-float`), never the value.

| Role | Papier | Blau | Use |
|---|---|---|---|
| `surface` | `#f4f0e9` | `#f7f9fc` | The room: page background |
| `surfaceRaised` | `#fbf9f5` | `#ffffff` | Cards, menus |
| `surfaceSheet` | `#fbf9f5` | `#ffffff` | Bottom sheets (the member sheet too) |
| `surfaceStage` | `#1a1714` | `#1e2232` | Behind a page that steps back under a sheet |
| `glass` | paper 78 % | white 78 % | Floating chrome, always with backdrop blur |
| `fill` / `fillStrong` | ink 5 % / 8.5 % | ink 5 % / 8.5 % | Grouped rows, the avatar, code cells / quiet buttons, pressed rows, placeholders |
| `hairline` / `hairlineStrong` | ink 10 % / 17 % | ink 10 % / 17 % | Dividers and card edges / chrome edges, row dividers |
| `ink` | `#1c1915` | `#262a3a` | Text, icons, the primary button's fill |
| `inkMuted` | 74 % | `#545a6c` | Secondary text |
| `inkFaint` | 62 % | `#79839d` | Meta lines, eyebrows, inactive tabs: the faintest ink for text |
| `inkGhost` | 20 % | 20 % | Chevrons, separators, the grabber, disabled text. Never text that is read |
| `onInk` | `#f8f5ef` | `#ffffff` | Text on an ink fill |
| `accent` | `#b8782a` | `#3e5081` | The one accent (principle 3) |
| `accentInk` | `#845418` | `#32384c` | The accent as small text and the focus ring: a sheet's action, a link |
| `accentSoft` | accent 12 % | `#dce6f2` | Focus halos, the selected row, a lit card, the bow |
| `lampLight` / `lampCone` / `lampGlow` | amber washes | pale blue washes | The lamp of an empty state, the glow behind the wordmark |
| `success` | `#4f7a3c` | `#4a6361` | Confirmations. Low volume |
| `error` / `errorSoft` | `#b03a20` / 10 % | `#ba1a1a` / `#ffdad6` | Errors, destructive actions / an error block's ground |
| `scrim` | warm black 38 % | navy 38 % | Behind a sheet or a dialog |
| `veil` | paper 55 % | paper 55 % | Over a blurred page behind floating chrome |
| `cloth1`–`6`, `clothInk` | (themed) | | Generated covers (`UiCover`), picked by title |
| `mapWater` | `#d9dcd6` | `#d5e2f2` | Water on the map; land is `surface` |
| `mapRoad`, `mapRoadMajor` | `#eae5dc`, `#e1dbd0` | `#ecf0f7`, `#e1e7f1` | Minor and main roads on the map: opaque steps off the land (a translucent road darkens where tiles overlap) |

No name from the earlier system is left in the palette: a screen names one of the roles above. The few legacy
tokens still standing serve the parked iOS type scale and the GIF sheet; they are listed under "Leftovers for
polish" in [parity.md](parity.md).

**Faces.** A member without a photo is `UiAvatar`'s ring with her initials in mono (`MemberAvatar`,
the one component every screen uses: `initialsAvatar` writes the two letters); with a photo, the
photo over them. A member who deleted her account is a neutral outline of a person.

Rules: no gradients, no pure black, no coloured text except `accentInk` for an action or link and
`error` for errors.

## 3. Typography

Families (`design/tokens.json`, latin subsets from Fontsource, only these weights are precached):

- **Geist** — the interface: prose, labels, buttons (300 large figures, 400 text, 500 titles and
  buttons, 600 sheet titles).
- **Geist Mono** — tabular figures, dates, counts, the small uppercase eyebrows (400, 500).
- **Newsreader** — what people write (a bio, a book title, a name) and the titles of empty states
  and sheets (400 and 500, upright and italic). The italic is for a member's name and the one
  quoted passage, never for running prose or a control.

Each `text-*` utility sets size, line height and tracking (and a weight where it has one). Sizes
are in rem, so type follows the browser's text size; layouts must not clip up to 1.3×.

| Token | Size / line | Use |
|---|---|---|
| `wordmark` | 54 / 54 | The wordmark on the way in (serif italic) |
| `figure` | 44 / 44 | A large count (weight 300) |
| `large-title` | 28 / 34 | A tab's title |
| `title` | 24 / 27 | A title under its date |
| `headline` | 24 / 29 | Serif: empty-state titles, a name on a profile |
| `book-title` | 21 / 24 | A book title on a card (serif) |
| `input` | 19 / 24 | What the member types |
| `callout` | 17 / 22 | A list's book title (serif) |
| `body-large` | 16 / 22 | Large buttons |
| `body` | 15 / 20 | The default |
| `subhead` | 14.5 / 21 | Empty-state text, medium buttons |
| `caption` | 13 / 18 | Hints, small buttons |
| `footnote` | 12.5 / 16 | Field labels, errors |
| `meta` | 11 / 14 | Mono meta lines (dates, counts), initials |
| `eyebrow` | 10.5 / 12 | Mono uppercase section labels (`eyebrow` utility) |

Numbers (age, counts, code cells) use tabular figures (`figures`). The map's place names are Geist
as well (the style's glyphs are the app's own font, `components/map/style.ts`).

## 4. Spacing, radius, elevation

**Spacing** (`xxs 2 · xs 4 · sm 8 · ms 12 · inset 14 · md 16 · ml 20 · lg 24 · xl 32 · xxl 48`).
A screen's margin is `screen` (20); rows and cards pad with `inset` (14); the least touch target is
44 (`size-touch`), a large button 50, a row 48.

**Radius**: `sm 8 · md 14` (grouped rows, code cells) `· lg 20` (cards) `· xl 24` (floating panels)
`· sheet 30` (a sheet's top corners) `· tail 6` (a chat bubble's small corner) `· pill`; covers 2.5, 3.5 and 5 by their width.

**Strokes**: `hairline 0.5` for an edge or a divider, `rule 1` for a field's underline, `focus 2`,
icons 1.5 (1.7 bold, the active tab).

**Elevation** is the themed token shadows, tinted with the theme's ink: `raised` (a lit card),
`cover`, `float` (floating chrome), `button` (the primary button), `palette`, `sheet`. No other
shadows, no inner highlights beyond the token, no borders on buttons.

## 5. Chrome

- **Tab bar**: `UiTabBar` (`ShellTabBar`), a floating glass capsule, Karte · Friends · Feed · Profil, and
  Orga for admins (five tabs: each `tabCompact` 62 wide instead of `tab` 72, so the capsule fits 390 pt). The active tab: ink icon at the bold stroke with the accent dot under it;
  inactive: `inkFaint`. Profil is her own face like Instagram's (her photo or initials, `xs`), the
  active state a ring in ink around it instead of the dot; the neutral face before her profile has
  loaded. An accent dot on Friends when something is unread or a request waits, on Feed only while an announcement
  (the pinned post) is unseen on this device. A
  locked tab carries a small lock. It hides on scroll and is the same before and after a push.
- **Pushed screens**: `UiTopBar` (round back button, optional title), then a large title. They
  come and go with the push (MOTION.md, Push). The system Back closes the top sheet before it
  leaves the page.
- **Sheets**: `UiSheet` — grabber, a title row with a text Cancel at the left, the title in the
  middle and the sheet's one action at the right in `accentInk`; swipe down, scrim, Escape and the
  system Back close it; it rides on the keyboard, directly above it with its field and action in
  view, and the page under it holds still (the base's Storybook, the keyboard in `UiSheet`). A field takes at least 16 px
  type where it can: smaller, iOS would zoom the page on focus (the layer stops that on iOS, but a
  native port has no such rule to lean on). A dialog is `UiConfirm`: the question in the
  serif, what is lost beneath it, the destructive action, Cancel. It rises over a scrim above
  everything.
- **The member sheet** is the exception: Bookretreats' profile sheet has two detents (`medium`:
  header and action only; `large`) and a **fixed action footer** that stands still while the sheet
  moves between them. It is built on vaul and sits just under the layer's sheets, so the ⋯ menu
  and the report rise over it.
- **Icons**: `UiIcon`, one monochrome rounded-line set on the 24 grid (Libellus' and the ones
  Bookretreats added, listed in the base's Storybook). No emoji in chrome, no second icon style.

## 6. Components

The kit is the base's; its props and states are in Storybook (https://fabkho.github.io/ui/). How Bookretreats uses it:

- **Button** `UiButton`: `primary` (ink, one per screen), `secondary`, `quiet`, `plain`, `danger`;
  sizes `lg` 50, `md` 40, `sm` 32. Pressed: scale 0.97 over `instant`. Offline: "Offline",
  disabled.
- **Rows** `UiRowGroup` + `UiRow`: icon, label, value, chevron, in an inset group with hairline
  dividers; `tone="danger"`; `UiSwitchRow` for a setting.
- **Field** `UiField` / `UiTextArea`: a small label, the input-size type, one rule under it that
  lights in the accent; the sentence about one field sits under that field. `UiCheckbox` for a
  ticked consent, `UiPill` for a toggle or one of a choice, `UiSegmented` for a few views of one
  list.
- **Empty state** `UiEmptyState`: the lamp over an empty shelf (or an `art` of the app's own), a
  serif headline, one sentence, one way forward. Never more. The locked Karte and Friends are one.
- **Error banner** (`ErrorBanner`): a sentence that belongs to the whole form, not to one field:
  `errorSoft` ground, centred `caption`.
- **Code input** (`CodeInput`): six cells over **one** transparent field with
  `autocomplete="one-time-code"`; the next cell shows a drawn caret in the accent while the field
  has the keyboard. Six real inputs break iOS autofill and paste.
- **Chat**: hers a raised paper card (`surfaceRaised`, hairline, `elevationRaised`), mine `ink` with
  `onInk`; radius `lg`, max width 78 %. The corner towards the speaker's side is small (`tail`, 6)
  on the last message of a run only. Photos and GIFs fill the same shape. A shared phone number is a
  raised card like hers in the thread. Timestamps on long-press only.
  An answer carries the message it answers on top of its own bubble: the accent stripe, the name (her own is "Du")
  and its first words on one or two lines, on a quiet tint (`fill` on the paper card, `onInk` at 10 % on ink). While
  she answers, the same quote stands over the composer as a glass bar with the ✕. A tap on a quote jumps to the
  message and rings it in the accent for a moment (MOTION.md, "Quote").
- **Names over runs, faces** (group chats, docs/plans/groups.md): a run is one member's bubbles in a row. The first bubble of somebody
  else's run carries her first name over it (ink-muted, medium, never coloured; `author` per message for VoiceOver: „Mira: …“); her face
  (`xs`, the base's `UiBubble` `face` slot) sits beside the last bubble of the run. Her own lines carry no name and no face. A member who
  left keeps her name on her old lines; a blocked, banned or deleted one is not named („Ehemaliges Mitglied“, „Gelöschtes Mitglied“).
- **Group faces**: where a group stands in a list or a head, its face is, in this order: its own picture (set by an admin, cropped
  with the base's `UiImageCrop`), a call's book cover (`UiCover xs`), else two members' faces on
  the diagonal (`UiAvatarStack` `pair`, the two longest other than herself). Never her own face there.
- **✦ list**: every list of things a member wrote (books, genres) is led by the sparkle in the
  accent; never numbers, never bullets.
- **✦ on connect**: the one other place the sparkle may appear, sanctioned on its own: when a
  connection is asked for or answered, the connect pill gives off a short burst of ✦ ("Funkeln",
  MOTION.md) — seven when she asks, three when a yes arrives — gone within 1.5 s. Never at rest,
  never under Reduce Motion, never on any other button.
- **Bow**: the flyer's ornament. **Exactly two places inside the app**: on the B of the wordmark on
  the sign-in screen, and on the profile wizard's done screen. Outside the app it belongs to the
  brand.
- **Brand**: the name, the icon and the wordmark; the masters and how they were chosen live in
  [docs/brand/](brand/README.md).
  - **Name.** The public name is **Bookretreats** (in full "Bookretreats with Nina"). "Trappist" is
    only the repo's and the code's name (identifiers, storage keys, test ids) and never appears
    where a member sees it: screens, titles, the manifest, mails, notifications, file names, the
    guide. The home-screen label is "Bookretreats".
  - **Icon** (`docs/brand/bookretreats-icon.svg`, variant 4a): the italic B in `accent` on
    `surface`, the bow on its top left corner like a hair bow. The PNGs in `web/public/` are
    generated from it (`node ../docs/brand/app-icons.mjs` from `web/`); never edit them by hand.
  - **Wordmark** (`docs/brand/bookretreats-wordmark.svg`): "Bookretreats" in italic serif in `ink`,
    the same bow on its B, "with Nina" under it. In the app (the way in: sign-in, sign-up, code)
    the word is the SVG, drawn inline in the theme's ink with the bow in its accent-soft, and
    "with Nina" is set as text under it, so it stays legible.

### Feed card (docs/plans/feed.md, variant A)

A post is a raised card like Friends' request card: `surface-raised`, `rounded-lg`, hairline, `shadow-raised`. Her
face (`MemberAvatar md`) and name in the serif italic over a mono line (how long ago · globe / people `Alle` / `Nur
Freunde` · `bearbeitet`), the „⋯“ at the end; the text in the serif (`callout`); under it the reactions as one quiet
chip (the top emoji and the count, hers in `accentSoft`) and a heart that opens the reaction capsule (`ReactionBar`,
the chat's). A photo post (F3) puts its one to four photos under the caption, full card width: one in its own proportions (held between 4:5 and
16:9), two side by side (3:2 together), one large on the left with two stacked beside it (4:3), two by two (squares); every tile
`rounded-md`, `gap-xs`, `object-fit: cover` on `fill-strong` (a skeleton until it loads), a GIF from her gallery marked by a small
ink-veiled „GIF“. A tap opens the photo whole in `UiMediaViewer`, growing out of the tile (the mock's „1/3“ count on one frame is not
built: all photos are visible at once, as Libellus' cover mosaic shows its covers). Libellus has no photo posts; this takes its mosaic's
gaps and radii and Instagram's layouts. A post the Orga hid is greyed for its author with a sentence. The pinned announcement is the same card
on Libellus' lit card: a mono eyebrow with the pin, the first line as a serif headline, the rest in Geist, `edge`
instead of the faint hairline.

Comments (F2) are not cards: one list under the post's card, a face (32; a reply 30, one level in) beside a name over its mono
time, the text in Geist, „Antworten“ in `footnote` `inkFaint`, a leading „@Name“ in `accentInk`; a tombstone is `inkFaint` italic. The
comment field is the chat's composer, not a new one: the same glass capsule floating where the tab bar floats, the round ink
send button, and glass pills above it in place of the chat's chips („Antwort an …“, and „GIF“ for the chat's KLIPY picker); a GIF stands under
the words in its own proportions, three fifths of the column.

## 7. Profile and Friends

**Profile — "Kacheln".** "Mein Profil" and the profile sheet draw the **same body** out of one
component (`ProfileBody`); only the frame differs. In order (older sketch: today's profile is a head, a facts sheet with the Volumes, an "Online" eyebrow with the same facts rows, one ↗ link per platform, then the books): **Wochenenden** (the count at the right,
the titles below), **Lieblingsgenres** (any number, a ✦ list) and **Nicht meins** side by side,
**Top 3** (a ✦ list of "Titel — Autorin"), **Über mich** (her own words in the serif, with the
quotation mark). "Mein Profil" adds the head with the avatar and "Bearbeiten", and the
Einstellungen row below. The sheet adds the grabber, the ⋯ menu and the pinned action area.

**Empfiehlt jedem.** Her one recommended book is a card in the profile body (`ProfileRecommend`): Libellus' review row (cover left, serif title, author, her sentence as a quote in the serif italic) on the `bg-fill` surface with the hairline edge; no new token, no layer component.

**Profil bearbeiten — settings rows.** One page the way Libellus' Profile ends in its Account: the hero
(her face in a ring, name, Beruf, a mono eyebrow), then groups (Über dich · Lesen · Bücher · Mehr über dich ·
Externe Links), each an eyebrow over an inset `UiRowGroup` with a footnote where it says who sees what. Every field
is its own `UiRow` (icon · label · value · chevron; books and posters as `xxs` covers with a count, 6 px of air above and below in the 48 px row); no subpage per
row. A row opens one `UiSheet` with just that field and the action „Sichern“ at the top right (Libellus' Name and
Book links sheets); what fits in the row changes there (`UiDateRow`, compact `UiSegmented`). A refused write
stands as a sentence under its group with a link back into the sheet. The edit page has no tab bar and no preview.

**Connect actions** live in the **pinned bottom area of the profile sheet**, unboxed: `Verbinden`
(primary) → `Angefragt` (secondary, with the hint sentence, tap to withdraw via a confirm) →
`Annehmen` / `Ablehnen` → `Nachricht`. `Verbinden`, `Angefragt` and `Nachricht` are one pill whose
state changes with "Funkeln"; the question and the incoming pair crossfade over it.

**Friends** (the tab was the Inbox; the route is `/friends`, the test ids and the store keep the
old name): Libellus' Home. The heading row carries „Friends“ at the left and two quiet round actions at
the right — the globe to `/communities` and the plus for „Neue Gruppe“; in selection mode the row
becomes „n ausgewählt“ with pin/unpin, trash and cancel. Under it one full-width pill search
(„Chats und Gruppen durchsuchen“), local over her own rows, hidden 1:1 chats included. The flat
list uses two eyebrow sections — „Gespräche“ (1:1 chats) then „Gruppen“ (groups, buddy reads and
joined communities with a globe + „Community“ mark) — rows directly on the page background with no
cards or dividers; pinned rows first in each section with a small pin mark, then by latest message.
A long press enters multi-select on chat/group rows only. Above the list stay the first request as a
raised card, the incoming/outgoing requests and call invitations; below the list the suggestions
shelf and „Alle Mitglieder“ — the list alternative to the map.

## 8. Map

MapLibre on OpenFreeMap's tiles with a style tuned to the palette: land `surface`, water `mapWater`,
roads off below zoom 9 (minor `mapRoad`, main roads and motorways `mapRoadMajor`: quiet steps off the
land), labels in `inkFaint` set in Geist, country borders `hairlineStrong`, state borders `hairline`.
No POIs. The map is calm on purpose: the faces are the content. Markers are faces (`MemberAvatar`,
40, a 2 px `surfaceRaised` ring, her own in the accent); a member with a second place (r10) draws a second
face at it, in the same style and with the same profile behind it; overlapping faces, hers included, fold into a
cluster: a 44 `surfaceRaised` disc with the hairline edge and `shadow-raised`, the count in mono
figures in `ink`, and the `accent` ring inside it when her own face is one of its members. The map runs edge to edge, up under the status bar.
**Filter chips float at the top, over the map, no band**, in one row that scrolls sideways under
the safe area: a glass pill with a hairline edge in `inkMuted`, the chosen one with the strong fill and
`ink`. The chips of the weekends she was at herself sit first (the order is hers, unchanged) and carry a
mark of their own: `accentSoft` under `accentInk` and a small `accentInk` dot, so hers never reads as the
chosen one. A chip that is hers *and* chosen takes the chosen state of every other chip (the strong fill,
`ink`) and keeps only the dot: on the row the fill means chosen, the dot means hers. The host is at every
weekend, so none of her chips is marked. Place names never lie under a
face or under the chips: they are left out there.

## 9. Language and tone (UI copy)

- **German**, informal **du**. English secondary. Copy lives in `web/app/copy/`, one module per
  area.
- Warm, short, no exclamation marks, no emoji in system copy. Sentences, not fragments, for empty
  states and errors.
- Verbs on buttons: "Verbinden", "Annehmen", "Ablehnen", "Nachricht", "Nummer teilen", "Speichern".
- Never "User"; say "Mitglied". Never "Match". A weekend is a numbered Volume ("Volume 3") or has a title of its own ("Weekend London", owner 2026-10-14); the plural is "Wochenenden" where a titled one may be among them, and every name comes from `weekendLabel()` (`app/copy/volumes.ts` — docs/parity.md, "A weekend is a numbered Volume or has a title of its own"). The Orga's screens say "Wochenenden" and show how each one reads. The organizer is
  referred to by name (configurable), not "Admin". The tab is "Friends" (English on purpose).
- Errors say what happened and what to do: "Keine Verbindung. Wir versuchen es gleich noch einmal."

## 10. Accessibility

- Contrast ≥ 4.5:1 for text in both themes; `inkFaint` is the faintest ink for text.
- Touch targets ≥ 44×44, including the quiet text buttons.
- Every field has a real label; the sentence under a field is announced with it.
- Every face marker has an accessibility label "Name, Stadt" (both of a member's faces name the city of their own pin).
- The map has a list alternative: Friends → "Alle Mitglieder".
- Reduce Motion: every transition finishes at once; state still changes.
- Mobile first: VoiceOver, touch and gestures before desktop/keyboard. Every swipe, drag and long press has a single-tap alternative a screen reader reaches (the member sheet's „Schließen“ and „Ganzes Profil anzeigen“, the chat's „Reagieren“ with „Antworten“); text at 200 % reflows without cutting anything; the installed app is not locked to one orientation.

## 11. Don'ts

- No glass beyond floating chrome, no gradients, no glow, no halo. The one exception: **the pinned
  announcement's light**, Libellus' lit card (`UiAmbient shape="card"`) in the accent, on the Feed's one pinned post
  and nowhere else (like the ✦ burst below, one card, never elsewhere).
- No bow outside its two places. No ✦ as decoration (the connect burst, §6, is the one exception).
  No callout bar. No dashed borders.
- No more than one accent on a screen; no coloured avatar rings except the own-marker ring.
- No hex values, no arbitrary pixels, no `cubic-bezier()`, no millisecond in a component.
- No styling per theme in a component. No dark mode in the app (there are two light rooms); the sign-in mail
  has a dark room of its own for mail clients (README, "Sign-in mail").
- No illustrations with people; use faces from the community instead.
