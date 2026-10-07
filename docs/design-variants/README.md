# Design variants

A design round with the owner (2026-10-06): variations of today's design, switchable over the
**same real screens** with the local seed, so they can be compared by clicking, not only by
looking at pictures. Two independent axes:

- **Look** (`?theme=`): colours, type, radii, shadows, as overrides of the generated tokens.
- **Layout** (`?layout=`): the component language, the screens' structure. `b` is design
  language B, the owner's pick from the sketches below; `c` is Libellus' language all in.

**Outcome: layout C was chosen** and is being ported into the app — see [decision.md](decision.md)
and the handoff plan [port-plan.md](port-plan.md). Reference shots: `layout-c.png`,
`layout-c-<screen>.png`, `layout-sketches/c-profil.png`.

Everything here is **dev only**. `pnpm build` produces the same files as without it (checked:
every JS and CSS asset identical, only the build id and the prerender timestamp differ).
The decision record is [decision.md](decision.md).

## How to switch

```sh
cd web
source /tmp/design-env.sh            # NUXT_PUBLIC_SUPABASE_URL / _ANON_KEY from `supabase status`
NUXT_IGNORE_LOCK=1 pnpm dev --port 4430
# http://localhost:4430/?theme=feiner&layout=b
```

- `?theme=heute|feiner|briefpapier|libellus` and `?layout=heute|b`, kept in sessionStorage for
  the tab, so every screen after it keeps them.
- The dark pill at the top of the screen (dev only) opens the picker: the four looks, then
  „Layout heute“ / „Layout B“. **Alt+1…4** pick a look, **Alt+L** flips the layout.
- Sign in as `dev@trappist.local` (member) or `nina@trappist.local` (host and Orga) with the
  code from Mailpit (README, „Dev account“).

## How it is wired

| Piece | Where | Production |
|---|---|---|
| The looks' CSS | `web/app/assets/css/variants/{feiner,briefpapier,libellus}.css`, imported by `index.css` | only in `nuxt.config.ts` `$development.css` |
| Layout B's few global rules (the tab bar) | `web/app/assets/css/variants/layout-b.css` | same |
| Picker, `?theme` / `?layout` | `web/app/design-variants/plugin.client.ts`, `ThemePicker.vue`, `variants.ts`, `state.ts` | `$development.plugins` |
| Layout B's components | `web/app/design-variants/b/` (kit, profile, pages) | never imported |
| The switch | `web/app/design-variants/vite.ts`: a Vite plugin that answers every import of a listed original (`PAIRS`) with a switch module rendering the original or its B version | `$development.vite.plugins` |
| Tailwind | `main.css` has `@source not` for `design-variants/`, `variants/` and `scripts/`, so nothing in them adds a utility to the production CSS. B's components therefore style themselves with scoped CSS on the tokens | — |

A look is `html[data-theme="<key>"]` with token overrides (Tailwind v4's utilities read the
`--color-*`, `--radius-*`, `--font-*`, `--text-*` variables at runtime) plus a few hooks keyed on
utility classes the components already carry (`.shadow-card` → `--tw-shadow`, `.tab-bar`,
`.app-button.bg-accent`, …). No component was changed for it.

Layout B replaces whole pages and the profile body, without touching them: `vite.ts` lists the
pairs, the B files fork the original's logic (stores, actions, test ids) and change only the
presentation. The page meta (`definePageMeta`) stays the original's.

## The looks

| | Heute | Feiner | Briefpapier | Libellus |
|---|---|---|---|---|
| Idea | today, unchanged | today refined: calmer, more air, softer | more of the flyer: writing paper, printed cards, more Lora | Libellus' palette, type and component character |
| `surface` | `#F7F9FC` | `#F8FAFC` | `#FAF8F3` (ivory) | `#F4F0E9` (warm paper) |
| `surfaceLowest` | `#FFFFFF` | `#FFFFFF` | `#FFFEFB` | `#FBF9F5` |
| `ink` | `#262A3A` | `#2B2F3E` | `#262A3A` | `#1C1915` |
| `inkMuted` / `inkFaint` | `#545A6C` / `#79839D` | `#5D6374` / `#868EA4` | `#545A6C` / `#81879A` | ink at 64 % / 45 % |
| `outline` | `#B6BDCE` | `#C6CCD9` | `#BCC3D6` | warm ink at 17 % |
| `accent` / `accentSoft` | `#3E5081` / `#DCE6F2` | `#42548A` / `#E2E9F4` | `#3E5081` / `#DBE3F3` | amber `#B8782A` / 12 % (the primary button is ink) |
| Fonts | Lora + Poppins | same | same, section marks and intros in Lora | Newsreader (upright) + Geist, Geist Mono eyebrows |
| Radii sm/md/lg/xl | 8/12/16/24 | 10/14/20/20 | 6/10/14/18 | 8/14/20/20 |
| Cards | hairline + `0 4 20 ink/6%` | lighter hairline, two soft layers | periwinkle hairline, no shadow | warm hairline, `0 14 34` warm shadow |
| Chips at rest | filled | filled | outlined | filled warm |
| Spacing | — | card 20, screen 22, row 60 | — | card 18 |
| Tab bar | pill with labels | softer shadow | accent-tinted shadow | glass capsule, icons, amber dot |

Comparison sheets: `compare.png` (all screens × all looks) and `compare-<screen>.png`, from
`web/scripts/design-variants-shots.mjs`.

## Layout B

The sketches, in the order the owner chose:

1. `layout-sketches/profil.png`: three profile layouts (A Brief, B **Regal** ✓, C Fragen).
2. `layout-sketches/friends.png`: three Friends tabs (A Liste, B **Heute** ✓, C Kreis).
3. `layout-sketches/b-1-leute.png`, `b-2-profil.png`, `b-3-orga.png`: language B carried to eleven
   screens; the owner: „I love this“.
4. `layout-sketches/b-4-chat.png`: three chats with floating chrome after Libellus (1 Knöpfe,
   2 Kapseln, 3 **Bühne** ✓); the tab bar in every sketch is Libellus' glass capsule.

The rules of language B:

1. **Head**: an eyebrow (the date on a tab, where she came from on a pushed screen) over the large
   Lora-italic title; pushed screens keep the large title, with a back chevron above.
2. **One hero per screen**: the thing that matters now (the request waiting, what you share, her
   face at the start of a chat, today's birthday, the next weekend, she herself on Mein Profil), a
   raised card with a glow in that person's avatar tint.
3. **Rows, not tiles**: lists have no box; a hairline runs under the text, not under the face.
4. **Figures**: a number large and light on the right (Ungelesen, Mitglieder, Meldungen offen).
5. **Books are covers**: Top 3 on a board, SuB-Leichen as a pile of spines, small covers wherever a
   book is mentioned („Was euch verbindet“, the Bearbeiten rows, suggestions).
6. **Faces stacked** for groups, **chips** for sets.
7. **Floating chrome** (Libellus): the tab bar a glass capsule of icons with the accent's dot; the
   chat's back and ⋯ round glass buttons over the page, the composer a glass capsule where the
   tab bar floats.

Built in the app (`?layout=b`): the tab bar, Mein Profil and the profile sheet (Regal), Friends,
the chat (Bühne), Profil bearbeiten, Einstellungen, Orga, Orga · Wochenenden, Orga · Mitglieder.
Not built (still today's in layout B): the map, sign-in, the wizard and the edit forms, the Orga's
detail screens.

### Covers

The prototype looks covers up **in the browser** by title and author (Apple Books' search, then
Open Library; `b/kit/covers.ts`), and remembers them for the tab. That is fine for a dev
prototype, not for production: it tells Apple what a member's profile holds, and it searches on
every view. In production the cover comes from the book search the member already uses (the
`books` Edge Function, which proxies Apple Books / Open Library and streams the image), and is
**stored with the book** when she picks a suggestion (a `cover` column on `books`, filled by the
wizard; a one-off backfill for existing books through the same function).

### „Was euch verbindet“

`b/kit/reasons.ts` works the reasons out in the browser from what both may see anyway (shared Top 3,
weekends, Nicht meins, SuB, authors, genres, city, series, hobbies, drinks). It stands in for the
matching task's `shared_with()` (`docs/matching/decision.md` on branch
`fabkho/bookretreats-matching`); the suggestions on Friends are the same idea in the browser.

## Layout C

Libellus' design language all in (`?layout=c`, Alt+L cycles heute → B → C): Libellus' tokens and
fonts (Geist, Geist Mono, Newsreader) under `html[data-layout='c']`
(`web/app/assets/css/variants/layout-c.css`, its own Tailwind entry, dev only), and its
components ported as `web/app/design-variants/c/ui/` (`CButton`, `CRow`, `CRowGroup`, `CSheet`, …).
Same switch as B (`vite.ts` `PAIRS`, the `c` entries); C files fork the originals' logic.

Built: tab shell (floating glass tab bar with Profil as a tab), Friends, chat, Karte, Mein Profil,
the profile sheet, Profil bearbeiten, Einstellungen, sign-in / verify, the Orga's Übersicht. Not
built (C's colours only): wizard, edit sections, Orga sub-screens, Blockiert, Konto löschen,
Rechtliches, sign-up.

Theme switch (C only, end of Mein Profil): **Papier** (Libellus light) or **Blau**
(`layout-c-blau.css`, Bookretreats' palette); `c/theme/theme.ts`, localStorage
`bookretreats.cTheme`, `<html data-c-theme>`.

## Comparison shots

```sh
cd web
node scripts/design-variants-shots.mjs                                   # every look, every screen
THEMES=heute,heute+b COMPARE=layout-b node scripts/design-variants-shots.mjs   # today vs. layout B
THEMES=heute+c COMPARE=layout-c TRANSPOSE=1 node scripts/design-variants-shots.mjs # layout C reference row
node scripts/design-variants-sketches.mjs                               # re-render the HTML sketches
```

The shots sign in once per account (mailed code) and keep the session in `/tmp`; the chat's photo
and GIF are added to the page's answers in flight, nothing is written to the stack.
