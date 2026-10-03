# Orga — M5 design round (`proto-orga`)

The admin area as a **fourth tab**, in three variants, every screen, static. Dev-only:
**`/prototype/orga`** (the `pages:extend` hook in `nuxt.config.ts` drops `/prototype*` from the
production build; `middleware/auth.global.ts` lets it through under `import.meta.dev`). No database,
no requests: everything comes out of `-data.ts` (25 members + Nina, the nine weekends of
`supabase/seed.sql`, codes, reports, log; "today" is Thursday, 14 May 2026).

Query: `?v=A|B|C` (variant), `&view=vergleich&screen=<group>.<key>` (one screen in A, B and C side by
side), `&tab=Orga|Kreis|Verwalten` (the tab's name). Example:
`/prototype/orga?view=vergleich&screen=mitglieder.detail`.

## The owner's decisions this round is built on

- Admin lives in its own 4th tab, only for admins; a member's tab bar stays at three.
- **Sperren** = account locked (data kept, can be lifted) **and** the e-mail address blocked from
  signing up again.
- The Orga **cannot read chats**, not even reported ones: a report shows reason, note, whether it
  came from a chat — and says that the chat stays private.
- v1: overview, invite codes per weekend with **QR code**, co-organisers (Zur Orga machen /
  Orga-Rechte entziehen), weekend attendee list, **birthdays** (day + month, optional, only the Orga
  sees them; "Gratulieren" opens a chat that arrives in her Inbox from "Orga"). Announcements later.
  Protokoll is optional.

## The three variants

| | **A Kacheln** | **B Abschnitte** | **C Liste** |
|---|---|---|---|
| Idea | Bento hub like Inbox and Profil | Segment strip at the top of the tab | Grouped rows like Einstellungen |
| Übersicht | Tiles: big Lora numbers, faces, birthday tile with Gratulieren, next weekend | Ruled number strip, then "Heute" as a list, shortcuts | Groups Heute · Kreis · Wochenenden · Einladungen · Sicherheit, counts trailing |
| Navigation | Each tile pushes its section | Sections are the root (strip); details push | Each row pushes |
| Lists | Every row a tile | Open rows, hairlines, faces first | One card per group, icon + chevron |
| Feel | Warm, generous, most "app" | Fastest to the lists, densest | Calmest, most familiar |

Everything a variant changes goes through two primitives: `kit/OGroup.vue` + `kit/ORow.vue` (the
list look) and `kit/OHeader.vue` (pushed vs. strip). Screens are one component each with an
`A / B / C` branch; the real kit (`AppTile`, `AppButton`, `AppChip`, `TextField`, `FieldLabel`,
`ProfileBody`, `ProfileHead`, `SettingsSwitch` …) is used throughout, so it looks like production.

## Recommendation

**C "Liste" as the frame, with A's Übersicht tiles on top** — i.e. the Orga tab opens on a short
Bento head (the two count tiles, today's birthday with Gratulieren, the next weekend), and below
it C's grouped rows lead into every section. Reasons: the admin area is used rarely and by two
people, so findability beats delight past the first screen; C is the cheapest to build and to port
(native lists), it matches Einstellungen, and a card of rows is dense enough for 25 members or nine
weekends with their counts. A's hub is the nicest first screen but every section as tiles wastes space for lists
of 25. B's strip hides two of five sections off-screen on a phone and is the least native.

**Tab name: "Orga".** Short (fits the pill next to KARTE · INBOX · PROFIL), it is what the group
already says, and it is the sender name a member sees in her Inbox. "Verwalten" does not fit the
bar; "Kreis" reads like something for everyone.

## Files

- `-data.ts` mock data and formatters · `-variant.ts` variant/device/tab injection · `-registry.ts`
  the groups (each `screens/<group>/index.ts`).
- `kit/` frame (iPhone 393 × 852 and a 1280 × 800 browser window), screen shell, tab bar (3 or 4
  items), nav, segment strip, group/row, pill, avatar, sheet, alert, QR (`uqr`, real and
  scannable), usage bar, icons.
- Never name a `.vue` like its folder (`index.ts` would be a component of the same name), and note
  that Nuxt's watcher ignores `-*.ts` files: after editing one, restart the dev server.
