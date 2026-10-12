# Bookretreats — logo and app icon

The public name is **Bookretreats** (in full "Bookretreats with Nina"); "Trappist" is only the internal
project name, so the wordmarks and the home-screen label say Bookretreats.

## Decision: 4a · Monogramm B, Papier

![The chosen icon](bookretreats-icon.svg)

The chosen app icon is **4a**: the Lora italic B in navy on the app's paper surface, wearing the
flyer's bow on its top left corner like a hair bow. The logo for everything with room for text is the
wordmark of the same family: "Bookretreats" in Lora italic with the same bow on its B and "with Nina"
under it.

- `bookretreats-icon.svg`: the app icon master (a copy of `variants/4a-monogramm-papier/icon.svg`).
- `bookretreats-wordmark.svg`: the wordmark (a copy of `variants/4-monogramm/lockup.svg`).

In the app (the rules: docs/DESIGN.md §6, Brand):

- `web/public/`: the icons generated from the master by `app-icons.mjs` (below): `icon-192.png` and
  `icon-512.png` (manifest, `any`, the motif a little larger, on **transparent**: Chrome builds
  the Android splash from the largest `any` icon on `background_color`, a ground of its own would show as a
  square), `icon-maskable-512.png` (manifest, `maskable`, the master with its ground), `apple-touch-icon.png`
  (180, opaque), `favicon.ico` (16/32/48, opaque so the navy B has contrast on a dark tab bar),
  `favicon-32.png`, `favicon.svg`, and `badge-96.png` (the push badge, the B and its bow in white on
  transparent).
- `web/app/assets/brand/wordmark.svg`: the word "Bookretreats" of the wordmark, for the way in (sign-in,
  sign-up, code; `components/auth/AuthFrame.vue` sets "with Nina" as text under it). Drawn inline, so it
  wears the theme: the ink is `currentColor`, the bow's fill the theme's accent-soft (in Blau exactly the
  brand's navy and periwinkle).
- `web/public/og.png`: the link preview, `web/og/og.html` with the icon and the wordmark.

Not yet: the parked iOS app (`ios/`) still has its own name and no icon set.

## How it was chosen

Six directions for the logo and the PWA app icon, plus four variations of the monogram (4a, 4d–4f),
judged as PWA icons on iPhone and Android home screens.

![The comparison sheet](compare.png)

Every variant lives in `variants/<n>-<slug>/`:

- `icon.svg`: the master, 1024 × 1024, full bleed, square corners (iOS rounds them itself; Android
  masks to its own shape). Every motif sits inside the central 80 % circle, Android's maskable safe
  zone, so one file serves as the `any` and the `maskable` icon.
- `lockup.svg`: the wordmark lockup, where the direction has one.

Colours are the app's tokens (`design/tokens.json`): accent `#3E5081`, accent-soft `#DCE6F2`, surface
`#F7F9FC`, ink `#262A3A`, plus `outline` for hairlines; one variant borrows a warm avatar colour. Text is
outlined from the app's own Lora and Poppins (Fontsource), so no SVG depends on a font.

`compare.png` shows, per variant: the master, the maskable check with the safe zone drawn in, the icon
at 180, 120, 60, 40 and 29 px at their real pixel size on white and on black, an iOS home screen
(4 × 6 grid of neutral placeholder apps plus dock, 1 pt = 1 px, light and dark wallpaper) and an
Android home screen that crops the icon to the safe zone and masks it round, the worst case a launcher
may apply.

## The variants

**1 · Die Schleife** (`1-schleife`) — The bow from the bookretreats flyer on its own, pale periwinkle
on navy. The flyer's thin outline bow would vanish at 29 px, so it is redrawn heavier: fuller loops, a
knot with a waist, notched tails, two fold lines that only show large. It is the one mark the women
already know from Nina's weekends, so the icon says "the retreat" before it says "an app", and no
other app on their phone looks like it. Lockup: the bow above "Bookretreats" in Lora italic with
"with Nina" under it, as on the flyer and the sign-in screen. Adopting it means extending DESIGN.md §6 (the bow's two places are inside the app;
the icon is outside it).

**2 · Buch mit Schleife** (`2-buch-mit-schleife`) — A navy book wrapped like a present: a ribbon cross
in accent-soft, a white bow on top, the page block peeking out at the edge, the whole thing tilted a
few degrees so it looks handled rather than printed. Books given, lent and swapped between friends is
what the weekends are about. Its weakness: at 40 px and below the page edges disappear and it reads as
a gift box more than as a book.

**3 · Buch-Pin** (`3-buch-pin`) — A map pin whose head holds an open book, navy on paper white. It
says what the app does (who reads where, on a map) and is the most legible of the six at 29 px. It
is also the most generic: book-plus-pin is a familiar idea, it has no trace of Nina or the retreats,
and the light ground is quiet next to colourful apps. Lockup: pin left of the wordmark.

**4 · Monogramm B** (`4-monogramm`) — The Lora italic "B" of the wordmark, white on navy, with the
bow on its top left corner, worn like a hair bow. The serif italic is the app's voice (every title and
name is set in it), so the icon and the app feel like one hand; the bow makes the B theirs. It holds
up well small: at 29 px the B alone still reads. Lockup: "Bookretreats" wearing the same little bow
on its B, with "with Nina" under it, a natural logo for invitations and the website.

Variations of 4, same B and same bow, to settle the details before a final pick. 4a came out of a first
round (with a rosé bow and a framed initial, both dropped); 4d–4f build on 4 and 4a:

- **4a · Papier** (`4a-monogramm-papier`) — navy B on the app's surface, the bow drawn like the
  flyer's (pale fill, navy line): the sign-in screen as an icon. Light and calm, but quieter than 4
  next to colourful apps, and on a white background its edge disappears.
- **4d · Hellblau** (`4d-monogramm-hellblau`) — between 4 and 4a: navy B on the app's pale
  periwinkle, the bow white with a navy line. Light like 4a, but the tile keeps a colour of its own on
  a white or light wallpaper.
- **4e · Fein** (`4e-monogramm-fein`) — 4a with the B in Lora 500, the wordmark's own weight,
  instead of 700. More elegant and closer to the app's titles; a little less punch at 29 px.
- **4f · Einfarbig** (`4f-monogramm-einfarbig`) — 4a in one colour: the bow solid navy, cut out of
  the B by paper-coloured lines. The firmest bow at small sizes, and a mark that also works as a
  stamp, an embossing or a single-colour print.

All of them share the wordmark lockup of 4. `compare.html?only=4` shows just this family.

**5 · Teestunde** (`5-teestunde`) — A navy cup of tea steaming on a book, on rosé (`#E7BDB1`, one of
the avatar colours: the app's one warm note, kept for faces). The retreat afternoon in one picture,
the warmest and least "tech" of the six; the soft ground stands out from both wallpapers. It is the
one that tells least about the app itself (map, members) and leans on a colour the design reserves
for people.

**6 · Das Siegel** (`6-siegel`, wildcard) — An envelope sealed with a navy wax seal that carries the
bow. Bookretreats is invite-only and wants to feel like "a printed invitation, not an interface"
(DESIGN.md): this is that idea taken literally. Charming at 180 and 120 px; below 60 px the envelope
lines fade and it becomes a dark dot on a white card, so it works better as an invitation or
sticker motif than as the app icon.

The first recommendation was 1 · Die Schleife, with 4 as the runner-up; the owner preferred the
monogram, and of its variations picked 4a (see the decision above).

## Rebuild

From `web/` (with `pnpm install` done, so Playwright and the Fontsource files are there):

```sh
node ../docs/brand/build.mjs
```

It writes every SVG master from `src/variants.mjs` (and copies the chosen ones to
`bookretreats-icon.svg` and `bookretreats-wordmark.svg`), renders `compare.html` to `compare.png` and, for
review only, copies the sheet, the monogram family's sheet (`compare-monogramm.png`) and one home-screen mockup per variant (`<slug>-mockup.png`, 2×) to
`/tmp/logo-shots/`. `compare.html` can also be opened directly in a browser;
`compare.html?mock=<slug>` shows one variant's home screens.

The app's icons, after a change to the chosen master:

```sh
node ../docs/brand/app-icons.mjs    # web/public/ icons, web/app/assets/brand/wordmark.svg
node og/build.mjs                   # web/public/og.png
```

`compare.html?mock=app` shows the generated PNGs on the home-screen mockups.

**Optical centring.** The master centres the B and its bow by their box, but the bow hangs on the B's top left
corner and the B's weight sits right and low, so the mark read as pushed to the right. Every generated icon
shifts the motif so the ink's alpha-weighted centroid lands on the centre (`OPTICAL_MIX = 1` in
`app-icons.mjs`: −22 / +4.8 px of 1024; the maskable's reach stays at 339 of 409.6 px, inside the safe zone).
`node ../docs/brand/icon-centering.mjs <out.png> 0.5 1` renders candidates (launcher circle, iOS square, Android
splash light and dark) for a new choice. The master SVG itself stays as it is.

The outlined text (the wordmark, the monogram B, "with Nina") comes from `src/text-paths.json`. Only when a
text changes does it need regenerating, with fontkit, which the app does not depend on:

```sh
FONTKIT=/path/to/node_modules/fontkit node ../docs/brand/src/outline-text.mjs
```
