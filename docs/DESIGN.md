# Trappist — Design Guideline

> Warm, quiet, paper-like. iOS-native structure without the liquid. People are the hero.

Lineage: structure and rhythm borrowed from `betterreads` (iOS 26-style chrome, 8pt grid,
squircle cards); palette and typography from the `bookretreats` website so the app feels like
the retreats. Deliberately **less glass, fewer layers, fewer effects** than betterreads.

## 1. Principles

1. **Faces first.** Avatars and names are the most important pixels on every screen. Chrome recedes.
2. **Paper, not glass.** Surfaces are matte and opaque. Exactly one element may be translucent: the floating tab bar. Nothing else blurs.
3. **One accent.** A single warm brown accent for primary actions. No secondary colored buttons, no gradients, no colored badges beyond unread/error.
4. **Native where it counts.** Navigation, sheets, keyboards, haptics, text sizes follow the platform. Custom only for the map and avatars.
5. **Calm motion.** Everything eases out; nothing bounces except a tapped avatar.
6. **Light only** for v1. Dark mode is a later milestone — tokens are named so it can be added without redesign.

## 2. Color

Derived from the Bookretreats palette (Material-style roles, warm neutrals). Hex values are the
single source of truth for the token file in the app.

### Surfaces (warm off-white; hierarchy by value shift, never by border)
| Token | Hex | Use |
|---|---|---|
| `surface` | `#F9F7F4` | Screen background |
| `surfaceLowest` | `#FFFFFF` | Cards, sheets, inputs |
| `surfaceLow` | `#F3F0EC` | Grouped list background, chips at rest |
| `surfaceContainer` | `#ECE8E3` | Pressed state, dividers-as-bands |
| `surfaceHigh` | `#E5E0DA` | Skeletons, disabled fills |

### Ink
| Token | Hex | Use |
|---|---|---|
| `ink` | `#1C1A18` | Primary text (no pure black) |
| `inkMuted` | `#504441` | Secondary text, captions |
| `inkFaint` | `#827470` | Placeholders, tertiary |
| `outline` | `#D4C3BE` | 0.5pt hairlines only where a value shift is not enough |

### Accent
| Token | Hex | Use |
|---|---|---|
| `accent` | `#442A22` | Primary buttons, active tab, links, own map marker ring |
| `onAccent` | `#FFFFFF` | Text on accent |
| `accentSoft` | `#FFDBD0` | Selected chip fill, request badges, highlighted rows |
| `onAccentSoft` | `#2C160E` | Text on accentSoft |

### Semantic
| Token | Hex | Use |
|---|---|---|
| `success` | `#4A6361` | Connected state, delivered ticks (muted teal, low volume) |
| `error` / `errorSoft` | `#BA1A1A` / `#FFDAD6` | Validation, destructive |

### Avatar fallback palette
Six warm, desaturated fills for initials avatars, chosen deterministically from the user id:
`#D4ADA1 #E1C299 #A0BAB7 #CFC5B8 #E7BDB1 #C9B8A8` with `ink` initials.

Rules: no gradients, no pure black, no colored text except links in `accent` and errors.

## 3. Typography

| Role | Family | Size / Line | Weight | Tracking |
|---|---|---|---|---|
| `display` | Newsreader | 34 / 38 | 500 | −0.5 |
| `title` | Newsreader | 26 / 30 | 500 | −0.3 |
| `heading` | Newsreader | 20 / 24 | 600 | 0 |
| `body` | Manrope | 17 / 24 | 400 | 0 |
| `bodyStrong` | Manrope | 17 / 24 | 600 | 0 |
| `label` | Manrope | 15 / 20 | 500 | 0 |
| `caption` | Manrope | 13 / 18 | 500 | +0.1 |
| `overline` | Manrope | 12 / 16 | 600 | +0.8, uppercase |

- Serif only for names, screen titles and headings. Everything interactive is Manrope.
- Respect Dynamic Type / font scaling up to 1.3×; layouts must not clip.
- Numbers (age, counts) use tabular figures.

## 4. Spacing, radius, elevation

**8pt rhythm** (`4` base):
`xs 4 · sm 8 · md 16 · lg 24 · xl 32 · xxl 48`. Screen margin `20`. Card padding `16`. List row height `56` min.

**Radius**: `sm 8 · md 12 · lg 16 · xl 24 · pill 999`. Cards `lg`, inputs `md`, chips/buttons `pill`, sheets `xl` top corners. Use continuous (squircle) corners where the platform supports it.

**Elevation**: two levels only.
- Resting cards: `surfaceLowest` + 0.5pt `outline` hairline at 40% + shadow `0 4 20 rgba(28,26,24,0.06)`.
- Floating chrome (tab bar, map sheet handle area): shadow `0 6 24 rgba(28,26,24,0.10)`.
No other shadows. No inner highlights. No borders on buttons.

## 5. Chrome

- **Tab bar**: floating pill, inset 16 from edges and safe area, `surfaceLowest` at 92% opacity over a 12pt blur — the *only* translucent surface in the app. Three items: Map · Inbox · Profile. Active item: `accent` icon + label; inactive: `inkFaint`. Unread dot in `accent` on Inbox.
- **Navigation bar**: standard large-title on root tabs, inline title with back chevron on pushed screens. Opaque `surface`, hairline on scroll only.
- **Sheets**: native bottom sheets, `surfaceLowest`, grabber visible, detents `medium` and `large`. Profile sheet opens at `medium`.
- **Icons**: SF Symbols on iOS, Material Symbols Rounded on Android, 24pt, weight regular. Monochrome only.

## 6. Components

**Avatar** — circle, sizes `24 32 40 56 96`. Photo or initials fallback. On the map: `40`, 2pt `surfaceLowest` ring, own avatar gets an additional 2pt `accent` ring. Clusters: same circle with count in `bodyStrong` on `accentSoft`.

**Button**
- Primary: `accent` fill, `onAccent` label, pill, height 50, full width in forms.
- Secondary: `surfaceLow` fill, `ink` label.
- Tertiary: text only in `accent`.
- Destructive: text only in `error`, always isolated at the bottom of a screen.
- States: pressed = 8% ink overlay; disabled = `surfaceHigh` fill / `inkFaint` label. Loading replaces the label with a spinner; width does not change.

**Connect button states** (on profile sheet): `Connect` (primary) → `Requested` (secondary, disabled look, tap to withdraw via confirm) → `Accept` / `Decline` (primary + tertiary pair) → `Message` (primary).

**Chip** — pill, `surfaceLow` at rest, `accentSoft`/`onAccentSoft` selected, `label` text. Used for weekends filter and genre selection. Single- and multi-select variants look identical; selection count is shown in the heading if needed.

**Input** — `surfaceLowest`, radius `md`, 0.5pt `outline` hairline, 12×16 padding, label above in `caption`/`inkMuted`, error text below in `error`. Focus: hairline becomes 1.5pt `accent`. No floating labels.

**Card / list row** — resting elevation, content uses `md` padding. Rows separated by `surfaceLow` band, not dividers. Chevron in `inkFaint` for navigation rows.

**Profile sheet** — header: avatar `96` centered, name in `title`, "28 · Köln" in `label`/`inkMuted`. Sections in `overline` ("Wochenenden", "Lieblingsgenre", "Top 3", "Nicht meins", "Über mich"), content in `body`. Books as simple lines "Titel — Autorin". Connect button pinned at the bottom of the sheet.

**Chat bubble** — own: `accent` fill / `onAccent`, radius `lg` with 4pt tail corner; other: `surfaceLow` / `ink`. Max width 78%. Timestamps in `caption` on long-press only. Phone-share message is a `surfaceLowest` card with phone icon, number in `bodyStrong`, and "Copy" / "Call" tertiary actions.

**Empty states** — small monochrome line illustration (or SF Symbol at 48), `heading` line, one `body` sentence, optional primary action. Never more.

**Map** — MapLibre style tuned to the palette: land `surface`, water `#E3E8E7`, roads off below zoom 9, labels in `inkMuted`, borders `outline`. No POIs. Markers are avatars only. Filter chips float at the top under the nav bar on a `surface` band.

## 7. Motion

| Token | Duration | Curve |
|---|---|---|
| `quick` | 150 ms | easeOut | press feedback, chip toggle |
| `standard` | 280 ms | easeOutCubic | sheet open, screen transitions, crossfades |
| `gentle` | 450 ms | easeOutQuint | map camera, marker cluster expand |

- Avatar tap on map: scale 1 → 1.08 → 1 over `quick` with light haptic.
- Connect accepted: button crossfades to `Message`; no confetti.
- Respect Reduce Motion: disable scale and map fly-to, keep crossfades.

## 8. Language & tone (UI copy)

- Default **German**, informal **du**. English secondary.
- Warm, short, no exclamation marks, no emoji in system copy. Sentences, not fragments, for empty states and errors.
- Verbs on buttons: "Verbinden", "Annehmen", "Ablehnen", "Nachricht", "Nummer teilen", "Speichern".
- Never "User"; say "Mitglied" / "member". Never "Match".
- Weekends are "Wochenenden". The organizer is referred to by name (configurable), not "Admin", in member-facing copy.
- Errors say what happened and what to do: "Keine Verbindung. Wir versuchen es gleich noch einmal."

## 9. Accessibility

- Contrast ≥ 4.5:1 for text; `inkFaint` only for placeholders and non-essential labels.
- Touch targets ≥ 44×44.
- Every avatar marker has an accessibility label "Name, Stadt".
- Map has a list alternative: Inbox → "Alle Mitglieder" list for screen-reader users.

## 10. Don'ts

- No glass beyond the tab bar, no gradients, no glow, no inner highlights.
- No more than one accent color on a screen.
- No colored avatars rings except the own-marker ring.
- No custom tab bar animations, no morphing pills.
- No dark mode in v1.
- No illustrations with people; use faces from the community instead.
