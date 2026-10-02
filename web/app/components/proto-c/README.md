# Runde 2 — `proto-c`

The final design playground: **`/prototype-c`**, header "Runde 2". Dev-only (routes
starting with `/prototype` are stripped from the production build and pass the auth
middleware). Dev server runs on <http://localhost:3002> — **never start, stop or
restart it**.

Earlier rounds live in `components/proto/` (prototype A) and `components/proto-b/`
(prototype B). You may **import** from them; never edit them.

---

## 0. Entscheidung

**V4 "Feinschliff" is the chosen variant**, and the one `/prototype-c` shows when
no `?v=` is given; V1–V3 stay reachable with `?v=v1` … `?v=v3`.

- **"Mein Profil" and the profile sheet are one design: the Kacheln** (the Bento
  tiles of the Inbox). Both draw the same body — `screens/profil/ProfileBody.vue`
  with `layout="kacheln"`: Wochenenden with its count and titles, Lieblingsgenre
  and Nicht meins side by side, Top 3, Über mich as the quote. The screen adds the
  head with "Bearbeiten" and the Einstellungen row, the sheet the grabber, the ⋯
  and the pinned action area.
- **"A Offen" stays available as the documented alternative.** Switching is one
  prop: give `ProfileBody` `layout="offen"` — `withProps(ProfilSheet, { layout:
  'offen' })` in the sheet, `withProps(MyProfileV4, { layout: 'offen' })` for "Mein
  Profil". One frame shows A in each context; the rejected drafts B and C sit at
  the end of the `profil` group, labelled "verworfen".
- **The Verbindungsstatus lives in the sheet's pinned area at the bottom**, unboxed:
  Verbinden · Angefragt with its hint · Annehmen and Ablehnen · Nachricht.
  `ProfilSheet` takes `connect`, the `karte` group shows every state once.
- So the white tiles read on the sheet, the V4 sheet carries a screen's surface
  instead of the white card tone: `<Sheet surface="base">`.

---

## 1. The decision this round is built on

- **Palette: Bookretreats**, identical in every variant (values come from
  `components/proto/theme.ts`). Light only. Corners "Weich". Tab bar "Schwebend".
- **Design language: prototype A's.** Prototype B's Glas/Magazin/Bento *screens*
  were rejected — with one exception: the **Inbox keeps the Bento structure**
  (summary tiles at the top, a requests tile with stacked avatars and inline
  accept/later, conversations as compact tiles), restyled in each variant's
  language and in the Bookretreats palette. No clay or sage tints.
- Four variants, differing only in how much of the flyer ("Briefpapier")
  language they carry. V4 is V3 after the review — same typography, the ruled
  label pulled back to form fields, "Mein Profil" rebuilt in the Inbox's tiles:

| | **V1 Klar** | **V2 Briefpapier** | **V3 Mitte** | **V4 Feinschliff** |
|---|---|---|---|---|
| Type | Newsreader + Manrope | Lora italic + Poppins | Lora italic + Poppins | Lora italic + Poppins |
| Prose | Manrope | Lora (serif letter) | Poppins | Poppins |
| Cards / fields | solid hairline + soft shadow | dashed hairline | solid hairline + soft shadow | solid hairline + soft shadow |
| Chips | filled | outlined pill (selected = filled accentSoft) | filled | filled |
| List markers | number or none | ✦ | ✦ | ✦ |
| Field labels | plain, inkFaint | accent between hairlines | accent between hairlines | accent between hairlines |
| Section marks | plain, inkFaint | accent between hairlines | accent between hairlines | text-caption semibold, sentence case, inkMuted |
| Bow | never | above key titles | sign-in + wizard done only | sign-in + wizard done only |
| Callout | plain prose | left accent bar | bar only for "Über mich" | bar only for "Über mich" |
| Pinstripes | never | sparingly, top edge | never | never |
| Mein Profil | sections | sections | sections | **Kacheln** (Bento, wie die Inbox) |
| Profil-Sheet | sections | sections | sections | **dieselben Kacheln** wie Mein Profil |

The decision is in §0: in V4 "Mein Profil" and the profile sheet carry the same
body out of `ProfileBody.vue`, and the `profil` group shows the tiles first, then
A Offen as the alternative, then the rejected drafts B and C. The connect states
are no specimen board either — `karte` shows the real sheet once per state
(`ProfilSheet` takes `connect`), because the action is the pinned area at the
bottom of the sheet, not a card.

## 2. How the variant reaches your screen

`kit/Frame.vue` is the only place a variant enters the tree. It puts the palette
and the fonts on the frame as CSS variables, sets `data-variant="v1|v2|v3|v4"`,
and **provides** the variant. The comparison view renders the same screen once
per variant side by side, so there is no global variant — always read it from the
injection:

```ts
import { useVariantClasses } from '~/components/proto-c/variants'

const { variant, motifs, card, heading, prose } = useVariantClasses()
// motifs.dashed · motifs.sparkle · motifs.outlinedChips
// motifs.ruledOverlines ('none' | 'fields' | 'all') — where an overline gets its rules:
//   'all' every mark (V2, V3) · 'fields' only <Overline kind="field"> (V4) · 'none' never (V1)
// motifs.bow ('none' | 'signature' | 'always') · motifs.calloutBar ('none' | 'emphasis' | 'always')
// motifs.pinstripes · motifs.italicHeadings · motifs.serifProse
// card    → the resting card classes
// heading → 'font-serif' / 'font-serif italic' for names, titles, headings
// prose   → '' / 'font-serif leading-[26px]' for running text
```

`useVariant()` and `useMotifs()` exist too. **One component renders every
variant** — branch on the motifs, never write one component per variant.
(`screens/profil/MyProfile.vue` and `screens/karte/MemberSheet.vue` are the two
exceptions: V4 lays the same content out in Bento tiles, so both files hold two
builds behind one `v-if`. The sections themselves live once, in
`screens/profil/ProfileBody.vue` — one `layout` prop, gewählt ist `kacheln`,
`offen` ist die Alternative. Die verworfenen Entwürfe B und C stehen weiter in
`screens/profil/MyProfileV4.vue`.)

## 3. Adding a screen (nobody edits a shared file)

1. Put the component in `screens/<group>/MyScreen.vue`. It fills the frame: the
   root is usually `<div class="flex h-full flex-col bg-surface">`, with
   `pt-[70px]` under the status bar and `px-[20px]` screen margin.
2. Register it in `screens/<group>/index.ts` — **your group's file only**:

```ts
import type { ScreenGroup } from '../../registry'
import { withProps } from '../../registry'
import MyScreen from './MyScreen.vue'

export const group: ScreenGroup = {
  key: 'karte',
  title: 'Karte',
  screens: [
    { key: 'leer', title: 'Karte', state: 'ohne Mitglieder', component: MyScreen },
    // one component in several states:
    { key: 'voll', title: 'Karte', state: 'acht Mitglieder',
      component: withProps(MyScreen, { state: 'voll' }) },
  ],
}

export default group
```

`ScreenEntry = { key, title, state, component }` — `title` is the screen's name,
`state` the state drawn in that frame; both show above the frame and in the
comparison dropdown. `app/pages/prototype-c.vue` imports the five group files
(`anmeldung`, `assistent`, `karte`, `inbox`, `profil`) and renders what they hold,
in that order. Do not touch the page, `variants.ts`, `registry.ts` or `kit/`
unless you are adding something every group needs — and say so if you do.

## 4. The kit — `components/proto-c/kit/`

Use these instead of rolling your own; every one renders correctly in every
variant.

- **`Frame.vue`** `variant, label?, caption?` — device window 393 × 852, draws the
  status bar, provides the variant. Only the page uses it.
- **`StatusBar.vue`** — iOS status bar; `Frame` already renders it.
- **`NavBar.vue`** `title, large?=true, back?, sub?, bow?, signature?` — large title
  on root tabs, inline title with back chevron otherwise; slot `trailing`.
- **`TabBar.vue`** `active, unread?, locked?` — floating pill Karte · Inbox · Profil;
  `locked` (array of keys) is the profile gate.
- **`Button.vue`** `tone?='primary'|'secondary'|'tertiary'|'destructive', busy?, disabled?, block?=true`.
- **`TextField.vue`** `label?, value?, placeholder?, state?='rest'|'focus'|'error'|'disabled', hint?, error?, multiline?`.
- **`CodeInput.vue`** `value?, state?='rest'|'focus'|'error'` — six cells over one field.
- **`Checkbox.vue`** `checked?` + label slot.
- **`Chip.vue`** `selected?, floating?`.
- **`Card.vue`** `flush?` — resting surface for grouped content.
- **`Tile.vue`** `tone?='plain'|'accent'|'quiet', flush?` — the Bento inbox unit.
- **`Avatar.vue`** `member, size?='xs'|'sm'|'md'|'lg'|'xl'|number, ring?='none'|'surface'|'accent'`.
- **`Sheet.vue`** `scrim?=true, surface?='lowest'|'base'` — bottom sheet with grabber;
  put it after the screen it covers. `surface="base"` gives it a screen's surface, so
  die weißen Kacheln darauf lesbar bleiben (V4 Profil-Sheet).
- **`Overline.vue`** `center?, kind?='field'|'section'` — the small mark above a
  block. `kind="field"` is a form label (input, code cells, a chip group that asks
  a question) and keeps the rules in V4; the default `"section"` only names what
  follows and goes quiet there.
- **`Callout.vue`** `lead?, emphasis?, tone?` — quoted passage; `emphasis` = V3 gives it the bar too.
- **`Bow.vue`** `signature?, size?` — `<Bow signature />` only on sign-in and the wizard's done screen.
- **`SparkleList.vue`** `gap?` + **`SparkleItem.vue`** `index?` — ✦ list (numbers in V1 when `index` is set).
- **`EmptyState.vue`** `icon?, title, text?` + action slot.

Icons: `import Icon from '~/components/proto/Icon.vue'` — one monochrome 24 px set,
`name` + `size` + `stroke`. No emoji, no second icon style.

## 5. Mock data

- `components/proto/data.ts` — members with portraits, `weekends`, `genres`,
  `requests`, `threads`, `chat`, `mapPins`, `mapPlaces`, `byId()`.
- `components/proto-c/data.ts` — this round's extras: `me` (Lena Sommer, 29,
  Frankfurt — the signed-in member), `myEmail`, `inviteCode`, `organizer`,
  `privacyUrl`. Add what your group needs here; do not duplicate `proto/data.ts`.

## 6. Copy

German, informal **du**, warm, short, no exclamation marks, **no emoji**.
Sentences, not fragments, for empty states and errors. "Mitglied", never "User";
"Wochenenden"; the organizer by name. Where a screen exists in the app, use its
real copy: `app/copy/de.ts` for sentences, `app/data/auth.ts` for error sentences.
See `docs/DESIGN.md` §8 and `SPEC.md` §4.

## 7. Two practical notes

- **Tailwind only rescans on a CSS change.** If you add a class the project has
  never used (`text-[34px]`, `bg-ink/35`, …) and it does not take effect, run
  `touch web/app/assets/css/main.css` — the running dev server then rebuilds the
  stylesheet. Never restart the server.
- Fonts are imported once by the page (`~/components/proto/fonts`); do not import
  Fontsource CSS in a screen, and do not add packages.
