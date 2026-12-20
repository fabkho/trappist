# Parity checklist — the behavioral reference

The **web app is the reference** (SPEC.md §2). This file, together with the Playwright flows in
`web/e2e/` (the critical journeys) and the rules in `web/tests/` and `supabase/tests/`, is what any native port is built and checked against (SPEC.md §8, M7). Every PR that
adds or changes a screen updates its entry here — describe behavior, not Vue code, so a port does
not have to read `.vue` files to know what a screen does.

The app is a PWA (SPEC.md §2): the web is what members have, and the SwiftUI scaffold for a later port
is parked in `ios/` (M7). The `iOS` and `Android` boxes in the entries below stay unchecked until such a
port is actually built.

Rules for a port, if one happens:
- Match the web behavior exactly. No extra features, no redesign. Native idioms are allowed where the
  platform demands them (navigation stack, sheets, haptics), and noted in the entry.
- Same names across platforms: `data/` repositories, stores ↔ ViewModels (`useMapStore` ↔ `MapViewModel`).
- IDs: the web `data-testid` is the native `accessibilityIdentifier` (`<screen>.<element>`).
- An entry is done on a platform only when its flow passes there (Playwright on web, Maestro native).

## Entry template

```
### <Screen name>  (web: `app/pages/<path>.vue`)
Purpose: one sentence.
States: loading · empty · content · error (list what exists)
Actions → result: <action> → <what happens, incl. navigation>
Edge cases: offline, validation messages (exact German copy), limits
IDs: <screen>.<element>, …
Flow: `web/e2e/<flow>.spec.ts` for a critical journey; the rules in `web/tests/` and `supabase/tests/`
- [x] Web  - [ ] iOS  - [ ] Android
```

## Screens

### Sign-in  (web: `app/pages/sign-in.vue`)
Purpose: the way in. One address, nothing else — whether it leads to a code or to the invite step is the
backend's answer, not a choice the member makes (spec 4.1 U1).
Frame (`components/auth/AuthFrame.vue`, shared by Sign-in, Sign-up and Verify; layout C, Libellus' way in): a wall
of cloth boards in the six cloth colours, tilted and running off the top left, under a veil that lets the room close
in below it; then the wordmark „Bookretreats“ (the bow on its B, `assets/brand/wordmark.svg` from docs/brand, drawn
inline in the theme's ink with the bow in its accent-soft) as the one h1, „with Nina“ under it as text; accessible
name "Bookretreats with Nina" (`signIn.wordmark`, `signUp.wordmark`, `verify.wordmark`). One of the two places of
the bow. The screen's own title is a mono eyebrow (h2), its way out sits at the foot.
Body: eyebrow „Anmelden“ (`signIn.title`), the address as one field with its rule, „Weiter“ as the ink pill, and
under it beside the mail mark „Schön, dass du da bist. Gib deine E-Mail-Adresse ein, wir schicken dir einen Code.“
At the foot: „Mit dem Einladungscode für dein Wochenende kommst du dazu.“ and the link „Datenschutz“ to
`/rechtliches/datenschutz` (`signIn.privacy`).
States: form · busy (the button is disabled, second tap ignored) · error · config problem (form is replaced)
Actions → result:
- "Weiter" with an address that has an account → a six-digit code is mailed → `/verify`
- "Weiter" with an address that has none → nothing is created or mailed → `/sign-up`
- already signed in, or a pending code → the middleware sends `/` and `/verify` on, so this screen is only
  ever reached signed out
Edge cases:
- empty or malformed address: the browser's own validation, in the member's language; nothing is sent
- asking twice inside GoTrue's window: "Zu viele Versuche. Bitte warte einen Moment."
- anything else from the backend: "Da ist etwas schiefgegangen. Bitte versuch es noch einmal."
- missing Supabase config: `Fehlt: <key> (web/.env)`; invalid URL: `Ungültige URL: <url>` — shown instead of
  the form, since there is nothing to sign in to
- both sentences stand under the field's rule, which turns to the error colour (Libellus' field); the config
  problem is a quiet error block in the form's place
- right after she deleted her account (Konto löschen): one calm line on the quiet fill between the eyebrow and the
  form, `caption`/`inkMuted`, centred: "Dein Konto ist gelöscht. Danke, dass du dabei warst. Mach’s gut." Shown once: gone when she
  leaves the screen (`stores/settings.ts`, `farewell`), not after a reload
- an invite link (`/sign-in?code=STILLE26`, what the QR on a weekend's handout encodes, `inviteLink(code, origin)`):
  the code is read with `inviteCodeFromQuery` (trimmed, upper-cased) and kept for this tab in sessionStorage
  (`trappist.inviteCode`), so the signup step can prefill it if the address turns out to be new; a known address goes
  to `/verify` as always and never sees it (M5, spec 4.1 U6)
IDs: `signIn.wordmark`, `signIn.title`, `signIn.email`, `signIn.submit`, `signIn.error`, `signIn.configProblem`,
`signIn.farewell`, `signIn.privacy`
Flow: `web/e2e/auth.spec.ts` (sign-up from an invite link with its prefilled code, sign out, sign in again); a mistyped code and the resend limit: `web/tests/sign-in.test.ts`; the farewell in `web/e2e/settings.spec.ts`; the pending address that survives a relaunch: `web/tests/session-store.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Sign-up  (web: `app/pages/sign-up.vue`)
Purpose: the invite gate, reached only when the entered address has no account (spec 4.1 U2, U3). Asks for the
invite code and the privacy consent; no name — the profile wizard collects that (#7). The code is her weekend's:
signing up with it gives her that weekend (once the address is proved), so the hint under the field reads "Den
Code für dein Wochenende bekommst du von der Organisatorin. Er bringt dein Wochenende gleich mit." A code without a
weekend (the Orga's) admits her without one.
In the way in's frame (see Sign-in): eyebrow „Neu dabei“ (`signUp.title`), „Zu <address> gibt es noch kein Konto. Mit
einem Einladungscode bist du gleich dabei.“, the code as one field with its rule and the hint under it, the box, the
ink pill „Code anfordern“; „Andere E-Mail“ at the foot.
States: form · busy (the button is disabled) · error
Actions → result:
- "Code anfordern" with a live code and the box ticked → code mailed → `/verify`. The invite is not
  consumed yet and no member exists yet: that happens when the code is typed back in, so a mistyped
  address costs nobody an invite slot. An unfinished signup is deleted after a day.
- "Andere E-Mail" → the address is forgotten → `/sign-in`
- opened without an address in the store (direct link, reload) → `/sign-in`
Edge cases (exact copy):
- box not ticked: "Bitte stimm der Datenschutzerklärung zu." — nothing is created or mailed; the
  database refuses the same signup with `terms_required`
- unknown, expired or used-up code, all worded alike so the form cannot be used to probe the code table:
  "Diesen Einladungscode kennen wir nicht."
- empty code: "Bitte gib deinen Einladungscode ein."
- the three code sentences mark the field and stand under it; the terms sentence stands under the checkbox,
  because that is the thing that has to change. Which one is where is decided when the form is submitted
- the checkbox (layout C: `UiCheckbox`, Libellus' round check — a hairline ring, ticked an `accent` disc with the
  tick — over the native checkbox; the whole row ticks it) reads "Ich habe die Datenschutzerklärung gelesen und stimme
  ihr zu."; "Datenschutzerklärung" is
  the app's own privacy policy (#22, address `/rechtliches/datenschutz`), opened over the form in the layer's sheet
  (`components/settings/LegalSheet.vue` on `UiSheet`: grabber, the short title, "Fertig" at the right and no Cancel, the
  same document as the page with its title at `title` size, scrolling; swipe down, scrim, Escape close it too), so
  the code she typed is still there afterwards. Tapping the link does not tick the box. Bundled, so it opens offline.
  The terms of use exist as a draft page (`/rechtliches/nutzungsbedingungen`) but do not join the sentence until they
  are final (owner's call; the wording and the consent are unchanged)
- opened after an invite link: the invite field starts with the link's code (still editable; a reload keeps it);
  once the signup code is mailed the remembered code is forgotten. A revoked code is refused like an unknown one:
  "Diesen Einladungscode kennen wir nicht."
IDs: `signUp.wordmark`, `signUp.title`, `signUp.inviteCode`, `signUp.terms`, `signUp.privacy`, `signUp.submit`, `signUp.error`, `signUp.changeEmail`,
`legal.sheet`, `legal.sheet.action`
Flow: `web/e2e/auth.spec.ts`; the legal pages from Einstellungen, also offline: `web/e2e/shell.spec.ts`; open signed out: `web/tests/route-guard.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Verify  (web: `app/pages/verify.vue`)
Purpose: the six-digit code from the mail, for both flows (spec 4.1 U1, U4).
In the way in's frame (see Sign-in): eyebrow „Dein Code“ (`verify.title`), „Wir haben dir einen Code an <address>
geschickt.“ (`verify.sentTo`), „Sechsstelliger Code“ over Libellus' six cells (the query height, quiet fill, digits
in mono, the next cell lit in the accent with a blinking caret), „Code noch einmal senden“ as a quiet pill with the
countdown in it, „Andere E-Mail“ at the foot — and under the pill, always there and faint, the line about the spam
folder: „Kein Code bekommen? Schau auch im Spam-Ordner nach – und markiere die Mail als ‚Kein Spam‘, dann kommt sie
künftig direkt an.“ (`verify.spamHint`). It is not a state: the codes still land in the spam folder while the sending
domain has no reputation, and the „Kein Spam“ click the line asks for is what takes them out of it.
States: waiting for the code · busy · error · resend locked (60 s countdown)
Actions → result:
- sixth digit typed or pasted → verified automatically, no button → `/`, which the gate sends on: the wizard for an
  incomplete profile, Karte for a complete one (see Tab bar and the profile gate)
- "Code noch einmal senden" (enabled 60 s after the last one) → another code to the same address
- "Andere E-Mail" → the pending address is dropped → `/sign-in`
- relaunch or reload → the address survives (localStorage `trappist.pendingSignIn`, one hour, matching
  `otp_expiry`), so the screen comes back as it was; after an hour → `/sign-in`
Edge cases (exact copy):
- wrong or stale code: "Der Code stimmt nicht oder ist nicht mehr gültig. Fordere einen neuen an." The field
  is cleared and refocused — a wrong code is retyped, not corrected. GoTrue words both cases alike on
  purpose, so the message covers both.
- resend too soon: "Zu viele Versuche. Bitte warte einen Moment."
- the invite ran out or expired between asking for the code and typing it in (the code is only
  consumed here): "Dieser Einladungscode ist inzwischen nicht mehr gültig. Frag die Organisatorin
  nach einem neuen." The member stays signed out and no account is created
- non-digits are dropped as they are typed; the field holds at most six
- the cell the next digit lands in is marked and carries the caret only while the field has the keyboard;
  after a wrong code every cell's edge turns red and the caret stands in the first one again
Native note: one field, not six. Six boxes break iOS autofill and paste; the keyboard fills a single field
with `autocomplete="one-time-code"` (`textContentType = .oneTimeCode` on iOS) and the cells are only a drawing.
IDs: `verify.wordmark`, `verify.title`, `verify.sentTo`, `verify.code`, `verify.resend`, `verify.spamHint`, `verify.changeEmail`, `verify.error`
Flow: `web/e2e/auth.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Anmelde-Code-Mail  (`supabase/templates/magic_link.html`, generated by `design/emails.mjs`; copy in `deploy/supabase/templates/`)
Purpose: the one mail the app sends: the six-digit code for the way in (magic link and confirmation both, subject
„Dein Anmelde-Code für Bookretreats“, set in `config.toml`).
Content, in order, on the way-in's card in Blau: the wordmark „Bookretreats“ as text (serif italic, no image) with
„with Nina“ under it; the eyebrow „Dein Anmelde-Code“ (the heading); „Gib diesen Code in der App ein:“; the code
`{{ .Token }}` in the app's code-cell look (one cell, fill, hairline ring, mono figures, the accent rule under it);
„Der Code gilt eine Stunde und kann einmal verwendet werden.“; below the card „Wenn du das nicht warst, kannst du
diese E-Mail ignorieren.“. Preheader „Dein Code: <code>“.
States: one body for every situation; there is no link and no button.
Delivery (not a member-visible difference): Supabase's SMTP through Resend, or, once the owner turns the Send Email Hook on, the
Edge Function `send-auth-email` through Resend and, on a day Resend's free plan is used up, Brevo (docs/plans/mail-fallback.md).
The same subject, sender, HTML and six digits either way (`magic_link.ts` is generated from the same source as the template);
only the Brevo path can add a small Brevo footer below the mail. If both providers refuse, the app shows its
„Da ist etwas schiefgegangen. Bitte versuch es noch einmal.“ on the entry screen, as for any failed request.
Edge cases: a mail client in dark mode gets the dark room (`prefers-color-scheme: dark`, the inlined light values
restyled); text is ≥ 4.5:1 in both rooms. Quiet text is `inkMuted`, not the app's `inkFaint` (see "Leftovers for
polish"). The code is typed into the app by hand (Verify), so it is selectable (`user-select: all`).
Native note: a port reads the code from the mail as the app's Verify screen does: six digits, a `one-time-code`
field; the mail's layout is for mail clients only.
IDs: none (a mail has no test ids); the code is matched by `readMailedCode` in `web/tests/support/stack.ts`
Flow: `web/tests/support/stack.ts` (the code out of Mailpit), `web/e2e/auth.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Tab bar and the profile gate  (web: `app/layouts/tabs.vue`, `components/shell/ShellTabBar.vue` on the layer's `UiTabBar`, `middleware/auth.global.ts`)
Purpose: the frame of the signed-in app (Karte · Friends · Feed · Profil, · Orga for admins) and the rule that keeps Karte,
Friends and Feed closed until the profile is complete (spec 4.1 U5, #5). The wizard (`/profil/assistent/**`) is not inside
the frame. Layout C: Libellus' tabs layout, no avatar in a header (Profil is a tab).
States: tabs open · Karte and Friends locked (profile loaded and not complete)
Frame: one column of `maxContent` on `surface` (hairlines left and right on a wide screen). Every tab page gets the
screen's margins (`screen`), `lg` above and the tab bar's room below; the status bar's room is the page's own (its head
carries `bar-top`; Friends: its root, no hero). A thin veil of the room colour (`shell.scrollEdge`)
sits under the status bar once something has scrolled under it.
Actions → result:
- Profil's tab is her own face, like Instagram's (owner): her photo or her initials (`MemberAvatar`, `xs` 30, with the
  avatar's hairline ring) in place of the person icon; the active state is a 2 px ring in `ink` around it with a gap of
  glass (no accent dot under this tab). Before her profile has loaded: the neutral face (the person outline in the same
  circle). Its label stays "Profil", test id `tabs.profil` (`tabs.profilFace` is the face). Friends keeps the people icon
- a tab → that screen, at once, no transition (docs/MOTION.md, Tab); the active tab is full `ink` with a bolder stroke
  and an accent dot under the icon, the rest `inkFaint`; the bar stays where it is. The tab already showing, tapped
  again → its page scrolls back to the top
- reading down → the bar slides away (`exit`); a short scroll up, the top or the end of the page bring it back
  (`standard`); never on a page that scrolls less than `MIN_END_PX` (640, about one screen) past the fold —
  there is almost nothing below to read, so it stays; never while a sheet or dialog is open, never with Reduce
  Motion, never once focus is in it
- a screen pushed from another (down its path: Einstellungen, Profil bearbeiten, the chat from Friends, the Orga's
  screens; Konto löschen and Rechtliches count as under Einstellungen) → it fades in and rises 16 over `standard` while
  the one left fades out; Back (up the path) fades it out and sinks it over `exit`; the pill stays (docs/MOTION.md,
  Push; View Transitions, none with Reduce Motion or without the API)
- a locked tab (a small lock on its icon, announced "Karte, gesperrt") is still a link: it opens the locked screen
- the bar is a small glass capsule (`glass`, `edge`, `shadowFloat`) of 72 pt tabs with 26 px icons, 62 tall,
  floating `floatAbove` over the content with nothing behind it; labels are for assistive tech only (the tab's name)
Gate rules (route middleware, runs on every navigation):
- signed out → only `/sign-in`, `/sign-up`, `/verify` (unchanged)
- `/rechtliches/*` (the legal pages, #22) → open to everybody, signed in or not, with nothing loaded first
- signed in → the profile is loaded once per session (`ensureLoaded`) before the route resolves, so a relaunch at
  `/karte` has it too; the store is emptied on sign-out and when another member signs in
- signed in on `/sign-in`, `/sign-up`, `/verify` or `/` → profile not complete: `/profil/assistent`; complete:
  `/karte`. Nothing else is redirected: an incomplete member can open Karte and Friends (they draw the locked
  state), Profil, Einstellungen and the wizard
- the locked state reads the store, so when the wizard calls `load()` and `isComplete` turns true, the locked
  screens and the lock badges disappear without a reload
- `/inbox` and `/inbox/<id>` (the Inbox's old addresses, still in older push notifications and bookmarks) →
  `/friends` and `/friends/<id>`, query and hash kept
Edge cases: profile cannot be loaded (offline, server) → nobody is locked out by a failure: Karte and Friends
show "Dein Profil konnte nicht geladen werden. Bitte versuch es noch einmal." with "Erneut laden"
IDs: `tabs.bar` (`data-away` while slid away), `tabs.karte`, `tabs.inbox` (Friends: the id keeps the old name),
`tabs.profil`, `tabs.orga`, `tabs.karteLocked`, `tabs.inboxLocked`, `shell.scrollEdge`, `gate.error`, `gate.retry`
Known issue, worked around (r10; beta test shot 1, and on 2026-10-13 ~330 pt up on Friends): the tab bar could stay
stuck too high after a keyboard. Two iOS 26 faults leave fixed chrome there: the visual viewport stays panned after the
keyboard goes (Apple Developer Forums 800125) — a pinned sheet's field takes the keyboard, iOS pans the visual viewport to
it because the window cannot scroll under the modal layer, the sheet closes, the keyboard goes, the pan stays — and, in
the installed app on iOS 26.0, the layout viewport shrinks for good (WebKit bug 301857, fixed in 26.1; dev.to, cederhook;
also WebKit bug 301172, fixed / sticky drift in standalone PWAs). The UI layer's `watchStrandedViewport`
(composables/useKeyboardInset.ts, always on in WebKit on an iPhone) looks 300 ms after things are still once a viewport
resize or scroll, a focus change, a layer on the keyboard closing, `pageshow` or `visibilitychange`: a pan left with the
keyboard down gets a scroll nudge first, and what stays is subtracted from the bottom of the floating chrome and the
sheets (`--viewport-pan`, `float-bottom`, `screen-bottom`); a shrunk layout viewport in the installed app gets the display
flip that makes WebKit measure it again. The decision is `strandedViewport` (utils/keyboard.ts), replayed in
the base's `tests/ui-keyboard.test.ts`; `web/e2e/palette.spec.ts` leaves a stand-in keyboard panned. Only a real iPhone
can say whether the nudge alone lets go of the pan, and whether the flip brings a shrunk app back.
Only after a keyboard (P0, 2026-10-28, @fabkho/ui v0.10.3): both faults are left behind by one, so the watcher acts only
if a field had the focus (or a keyboard was seen) since the viewport last read clear. Before, a pan iOS reported while a
member only scrolled a Feed post's comments moved the comment bar and every sheet under the screen (`--viewport-pan`):
the „…“ sheet rose out of sight and, as a modal layer, left the app inert — no tap, no Back, until she closed the app —
and the flip put the comments back to their top. The pin of a screen that stands on the keyboard (a Feed post, the chat)
holds the window only while a field has the focus or the keyboard is up; a post opened from far down the Feed no longer
scrolls the window back to the Feed's place on every scroll. Guarded in `web/tests/components/post-viewport.test.ts`.
Native note: the tab bar is the platform's (`TabView`, Liquid Glass on iOS 26+); the gate is the root view's
choice between the wizard and the tabs.
Flow: `web/e2e/shell.spec.ts` (finished: Karte, open tabs, the legal pages offline, sign-out), `web/e2e/wizard.spec.ts` (the gate opens when the profile completes); an unfinished profile (wizard, locked tabs) and where each address leads, an admin without a profile included: `web/tests/route-guard.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Karte  (web: `app/pages/karte.vue`, `components/map/*`, `stores/map.ts`, `assets/map/style.json`, `components/shell/ShellLocked.vue`)
Purpose: the map of members (spec 4.3, #10, #11, #13): every complete member she may see as a face at her
jittered city pin, herself included (never an admin who hid her profile, see Einstellungen), with a weekend filter. Locked until her own profile is complete.
A member with a **second place** (Wohnort + Zweitwohnsitz, test round 10) has a second face at that place, in
the same style, and either face opens the same profile; both faces are the same member, so a cluster that holds
her counts her once.
States: locked · loading (the paper, no faces yet) · content · alone (empty state) · load failed (banner, with or
without faces from before) · no map in this browser (no WebGL) · profile could not be loaded (see the gate)
Layout, top to bottom:
- the filter chips floating over the map under the notch (no band, no hairline): one row that scrolls
  sideways from edge to edge, the first chip inset by the screen margin ("Alle", then the active weekends: hers
  first, then the others, each newest first; for the host, who is at all of them, simply newest first). Each chip a
  glass pill (Libellus' floating chrome: `glass`, hairline edge; no shadow, veil or gradient under the row), `subhead` in `inkMuted` at rest,
  the strong fill over the glass and `ink` selected, 44 high; exactly one is selected.
  A chip of a weekend she was at herself carries the mark (`data-own="true"`, `karte.filter`): `accentSoft`
  under `accentInk` and a small `accentInk` dot, its accessible name "Volume 3, du warst dabei". Chosen and
  hers at once, the chip takes the chosen state of every other chip (the strong fill and `ink`) and keeps
  only the dot: the fill means chosen on the row, the dot means hers. The host's chips carry nothing
  (she is at all of them). Only the chips take touches; between them the map is under the finger
- the map edge to edge behind everything, up under the status bar (MapLibre GL JS, OpenFreeMap's vector tiles,
  no key)
- above the tab bar: the round "Zu meinem Ort" button (`UiRoundButton`: glass, hairline edge, the float shadow)
  on the right, the empty state card when she is alone (`surfaceRaised`, the float shadow), and the attribution
  "OpenFreeMap · © OpenMapTiles · © OpenStreetMap" (links, `meta` size in `inkMuted` on a small `surface` pill), all
  clear of the safe area. No avatar over the map: Profil is a tab
Map style (`assets/map/style.json`, derived from OpenFreeMap's Positron): land `surface`, water and rivers
`mapWater`, state borders `hairline`, country borders `hairlineStrong`, roads only from zoom 9 (motorways and
main roads `mapRoadMajor`, minor roads from 12 `mapRoad`; both opaque tokens, a translucent road would darken
where tiles overlap), place names (cities from 4, towns from 7, villages from 10) in Geist, `inkFaint` with a
`surface` halo, German names where OSM has them. No POIs, no icons, no buildings, no country names, no water
names. The map is quiet on purpose, the faces are the content. Colours are design-token names in the file and
become the tokens' values at runtime (the theme's: Papier or Blau, read when the map is made, and set again
paint property by paint property when the theme changes under a map on screen, `themedPaint`); the label
fonts are the app's own Geist files (MapLibre `font-faces`).
A place name never lies under a face or a cluster, not even in part: where it would, it is left out, and it comes
back as soon as the face has moved away (another zoom folds the faces differently, the filter takes it off). On web
every marker also stands on the map as an invisible 48 px obstacle (a GeoJSON point under a transparent icon in a
symbol layer above the place names, `icon-allow-overlap` true, `icon-ignore-placement` false; moved whenever the
faces are refolded or filtered, `components/map/obstacles.ts`), so MapLibre's own label placement makes way. Nor
does a name lie under the floating chips: the strip they take at the top is
covered by a grid of the same obstacles, carried back under it on every frame the map moves
Stays in memory: Karte is a kept-alive page (`definePageMeta({ keepalive: true })`, Nuxt's per-route `<KeepAlive>`),
so a tab switch and back shows the very same map at once: the MapLibre instance, its tiles, its camera and its
faces are not made again (`data-map-instance` on `karte.canvas` is the number of the map this page load made, and
stays the same). While the page is away (`onDeactivated`) nothing measures or loads; on return (`onActivated`) the
chrome is measured again, the map reads its container's size (`resize()`), and the members refresh quietly, as on
every visit. Another member than the one the map was made for (sign-out, another sign-in) never sees it: the canvas
is dropped as soon as her profile changes and the next visit makes a new one. One map is kept at most.
Camera: opens fitting Germany between the band and the controls above the tab bar (or where she left it this
session); whatever floats over the map is kept clear of every camera move; bounds
SW 1.5°E 43.5°N – NE 19.5°E 58.5°N; zoom 4.5–13; no rotation, no pitch; every move the app makes eases out over
`gentle` on the `gentle` curve, Reduce Motion: `standard`; nothing bounces. The tiles fade in over `standard`
Markers (DESIGN.md §6, MOTION.md):
- a member: her photo or initials avatar, 40, with a 2pt `surfaceLowest` ring and the card shadow, in a 44 touch
  target; her own face has the extra `accent` ring and is always drawn on top of what it overlaps
- overlapping faces fold into a cluster: a 44 disc on `surfaceRaised` with the hairline edge and `shadow-raised`,
  the count in `figures` (Geist Mono, tabular) `callout` medium in `ink`. Her own face folds like everyone
  else's; a cluster she is part of carries the `accent` ring inside its disc (`data-me`, the hint "Du bist dabei.
  Zum Vergrößern tippen.") and is drawn on top, so she still finds herself.
  Folding is recomputed each time the camera comes to rest: on screen, closest pair first, merged at their
  weighted centre, until no two circles are nearer than 64, the pin's 44 plus a 20 margin (`components/map/cluster.ts`); at zoom 13 nothing folds.
  Every place is its own point (`components/map/faces.ts`): a member with two places draws two faces, and a
  cluster's disc counts each member once even when both of her places fell into it
- faces that were not on the map a moment ago arrive with Drop (opacity 0→1, 12 down, the avatar spring, a named exception in docs/MOTION.md), staggered
  40 ms apart from the centre of the map outwards, at most 15; the rest appear at once. The first faces of the
  session drop in, a return to the tab just shows them. Reduce Motion: a `standard` fade, no fall, no stagger
- tapping a face: Pop (1 → 1.08 → 1)
Actions → result:
- another member's face → the current route with `?mitglied=<her id>` (replace, no history entry); the tab
  layout's profile sheet answers it and removes the query on close
- her own face → `/profil`
- a cluster (also the one her own face is in) → the camera flies to its centre and to the first zoom where its members come apart (+½ level, at
  least one level deeper, at most 13); they drop in there
- a weekend chip → only members linked to that weekend, the host (Gastgeberin, `isHost`: she is at every weekend,
  picked or not) and her own face always; "Alle" → everybody. The choice
  is kept per member for the browser session (`sessionStorage`), across tab switches and reloads; a weekend that
  is no longer active falls back to "Alle"
- "Zu meinem Ort" → the camera flies to her face, at least to zoom 9
- "Erneut laden" in the banner → loads the members again; coming back online does the same by itself
Edge cases:
- fewer than two members on the map → above the tab bar a card: map icon, "Noch ist niemand außer dir hier",
  "Sobald die anderen von den Wochenenden ihr Profil fertig haben, siehst du sie hier."; under a weekend:
  "Von <wie es heißt> ist sonst noch niemand hier" ("Von Volume 7 …", "Von Weekend London …"), "Unter „Alle“ siehst du alle, die schon auf der Karte
  sind." The camera keeps clear of the card: her face flies into the open part above it (at least zoom 6.5),
  and breathes there (1 → 1.03 → 1, `ambient`; not under Reduce Motion)
- members fail to load → a calm banner under the band (`errorSoft`, the data layer's sentence, e.g. offline:
  "Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.") with "Erneut laden"; faces from
  an earlier load stay on the map
- offline → the map shows the tiles the browser has and the banner; faces wait at most 2 s for the tiles
- weekends fail to load → only "Alle"
- the map's own code cannot be loaded (offline before it was ever cached) → banner "Die Karte konnte nicht
  geladen werden. Bitte versuch es noch einmal." with "Erneut laden", which tries again
- no WebGL → banner "Die Karte lässt sich in diesem Browser nicht anzeigen.", no map, no locate button
- locked (incomplete profile): nothing of the map is drawn (no member is shown): Libellus' empty state (`UiEmptyState`:
  the lamp over the empty shelf, its headline in the serif) "Die Karte ist noch zu", "Sie öffnet sich, sobald dein Profil
  vollständig ist.", then "Es fehlen noch <list>." and "Profil fertig machen" (the ink pill) → `/profil/assistent`; the list names only what is
  missing, in wizard order: "deine Angaben zu dir", "deine Lieblingsgenres", "drei
  Lieblingsbücher" (joined with commas and "und"; "ein paar letzte Angaben" when every part is filled but the
  profile was never completed). Never her weekends: they come from codes and are not required
Accessibility: every face is a button named "Name, Stadt"; her own adds the description "Das bist du. Öffnet
dein Profil."; a cluster is named "<n> Mitglieder: <up to three names>[ und <k> weitere]" with "Zum Vergrößern
tippen."; the chips are toggle buttons (`aria-pressed`) in a group "Nach Wochenende filtern"; the banner is an
alert. The list alternative for screen readers: Friends → „Alle Mitglieder“ (DESIGN.md §10, see Friends)
- the host's marker is announced "Nina Sommer, Gastgeberin, Kassel" (name, the role, the city; M5); a second
  face names the city of *its* pin ("Nina Sommer, Greifswald" for her second place)
IDs: `karte.canvas`, `karte.marker` (each other member, `data-member-id`), `karte.markerMe`, `karte.cluster`
(`data-count`, `data-me` when her face is in it), `karte.filterAll`, `karte.filter` (each weekend, `data-weekend-id`), `karte.locate`,
`karte.empty` (the card of the alone state; its `UiEmptyState` is `karte.alone`: `karte.alone.emptyTitle`, `karte.alone.empty`),
`karte.error`, `karte.retry`, `karte.attribution`; locked: `locked.karte`, `locked.emptyTitle`, `locked.empty`, `locked.missing`,
`locked.finish`
Native note: MapLibre Native with the same style file (resolve the `@token` colours from the generated tokens,
Geist as a bundled font); the markers are native views (SwiftUI annotations) clustered by the same rule.
Flow: `web/e2e/map.spec.ts` (one journey: faces and attribution, the weekend filter kept across Friends and back and a reload, a face opens the sheet and a request goes out); clusters, the filter, the obstacles under the faces: `web/tests/map-helpers.test.ts`; a failed load, being alone: `web/tests/map-store.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Profil-Sheet  (web: `components/member/MemberSheetHost.vue`, `MemberSheet.vue`, `stores/member.ts`, `copy/member.ts`)
Purpose: another member's profile over whatever tab she is on (#12, spec 4.3). It is the route that opens it: the sheet
is open exactly while the URL has `?mitglied=<member id>`, from any tab; a marker (Karte) or a row (Friends, M3) only
navigates to the same path with that query. Closing it removes the query and keeps the rest of the URL. A native app
does the same with its own navigation state: "which member is shown" is the one input, the sheet follows it.
States: loading (quiet placeholders in the loading wave, on the head's lines) · profile · unavailable · profile could not be loaded
Frame (layout C): bottom sheet (`vaul-vue` on web; the platform's own on iOS/Android) on `surfaceSheet` with the sheet
corners and shadow, the grabber (`inkGhost`) on top, detents `medium` (opens here, the map stays in view) and `large`
(a little under the full height, a strip of the map above it), the `scrim` over what is behind. The scrim stands at every
detent, and only a finger below `medium` thins it (`scrimAt`, `components/member/detents.ts`): Vaul hides its overlay as
soon as the sheet stands above `fadeFromIndex` — at `large` — so the dim is written inline and never left to Vaul's
stylesheet (r10: a pull at the content's top took the inline opacity away and the dim was gone for good).
The action area (see Verbinden) is a **fixed footer**: at the bottom of the screen, the sheet's width and surface, a
hairline on top, the safe area under it, above the sheet. It stands still while the sheet moves between `medium` and
`large`, by the finger or settling: pulling up pulls the tiles out from behind it, 1:1 with the finger (no fade). The
head and the tiles are one column, the tiles always rendered right under the head, with room for the footer at the end
so the last tile scrolls fully above it at `large`. The footer is no drag handle (its buttons take taps); a drag starts
on the grabber, the head or the content. Coming in and leaving, footer and sheet move as one; dragged below `medium`
towards closing, the footer goes down with the sheet (it holds `medium`'s place and no higher). On web the footer is
inside the sheet (the dialog), moved back by the sheet's own offset with the same transition (`--sheet-shift`).
**The finger in the content (iOS):** a drag that starts in the content scrolls it while it is not at its top and moves the
sheet once it is: at `large` with the content at `scrollTop` 0 a downward drag takes the sheet to `medium` (or closes it,
past the close threshold or on a flick); an upward drag at `medium` grows the sheet to `large` first and scrolls what is
left of the finger's way. Which one a gesture is, is settled where it begins: a drag that came down on content which was
already at its top is the sheet's, and one that came down on content scrolled down is that content's to the end — it
scrolls it to its top and goes on scrolling it, iOS' rubber band, while the sheet stands still (`routeMove`'s
`startedAtTop`; r10: taking the sheet over half way through a scroll cost the content its momentum and let a flick that
ran to the top drag the sheet down to `medium`). Content scrolled down is never dismissed mid-scroll. Where the sheet
lets go: the nearer detent of where the finger's speed would carry it (`settle`, `components/member/` + `@fabkho/ui`'s `utils/sheetDrag.ts`), closed past
`CLOSE_SHARE` of medium below medium or on a flick down from it. Horizontal rows keep scrolling sideways, fields and
buttons take taps. The grabber, a mouse and a pen stay Vaul's. Every `UiSheet` does the same with one detent
(a drag down from the content's top dismisses past 80 px or a flick of 0.5 px/ms, else springs back).
`medium` is **the head only**: grabber, the head (face, name, "<age> · <city>", emojis, her words) above the footer — the first tile lies just
behind the footer, not even its top edge shows. Its height is measured (grabber + head + footer, whole px rounded
down) and set as a px detent, again whenever one of the three changes size (a resize that wraps the name, the fonts
arriving, a change of the connect state); while loading, the placeholder head stands on the same lines; unavailable
and load failure (no footer) show their whole message at `medium`.
Sheet (docs/MOTION.md): rises from below the screen over `sheet` on the `sheet` curve with the dim fading in alongside,
however it opens (a tapped face, a link with `?mitglied=`, a reload); leaves down and out over `sheetExit` (`exit` curve)
from wherever it is, the dim fading with it; moves between detents over `sheet`; Reduce Motion: a crossfade in, gone at once. Another member while it is open: the sheet stays, her content fades in over `standard`. Only at `large` does the
content scroll; at `medium` a drag up lifts the sheet.
Content, in order: the head and the body Mein Profil shows too (`ProfileHead`, `ProfileBody`; see there for the parts and
their copy): her face (photo, or her initials in mono in a hairline ring on a solid fill, lifted like a cover), her name,
her Beruf (muted `subhead` under the name, when she gave one), one mono line "<AGE> · 🎂 <D. MONAT> · <CITY>" (the cake is the layer's `cake` icon;
aria-label „Geburtstag 12. März“ on the birthday part; day and month only, the year stays with the Orga), her emojis large, her
words ("Über mich") in the serif italic; then the facts sheet (Liest, Trinkt, Hobbys, Wochenenden), **„Online“** (connected
members only: below), **„Was euch verbindet“** (below), her books in three piles —
"Lieblingsbücher", "SuB-Leichen" (with "Gekauft, aber noch nicht gelesen."; left out when empty), "Hat mir nicht gefallen" (left out when empty) — each the same row of covers, then "Serien &
Filme" as the same row, with their posters; over it all the action footer. No "+" here. **Her external links (Goodreads, READO, Fable, Bookie, Instagram, TikTok) only
while the two are connected** (`member_handles`, an accepted connection and no block): for anybody else the rows are
simply not there, the same as when she gave none. Never a phone number, e-mail or anything of her account:
`getMemberProfile` does not return them. The ⋯ button in the head's top-right corner (`member.menu`, 44 pt, shown with
the profile only) opens the action sheet of "Blockieren und Melden" below.
„Was euch verbindet“ (sheet only, never on her own profile): a raised card (`surfaceRaised`, `raised` shadow, hairline
edge) under the facts, eyebrow "Was euch verbindet", read with the profile (`sharedWith(id)`, `shared_with()`;
`data/matching.ts`, sentences in `copy/matching.ts`): the strongest reason in the serif (`callout`), the next two quiet
(`subhead`, `inkMuted`), beside them the cover of the first book among them (her stored cover where the title matches
one of her books, else the cloth); a Gesprächsstoff (`spark`) last, under its own label "Gesprächsstoff". Nothing in
common yet (`[]`): "Noch nicht viel. Vielleicht findet ihr es im Gespräch heraus." Nothing to say about her (`null`:
the host, herself) or not readable (offline): no card, the sheet as before.
Actions → result:
- tap the dimmed map / Esc / back button → closes, `?mitglied` removed (replace, no history entry of its own)
- without a drag (WCAG 2.5.7), for a screen reader and a keyboard: two buttons first in the dialog, out of sight until focused (then a pill at the top): „Schließen“ (`member.dismiss`) and „Ganzes Profil anzeigen“ / „Profil kleiner anzeigen“ (`member.expand`, `aria-expanded`: the grabber's tap, medium ↔ large). The dialog's description no longer says to drag
- drag down, from the grabber, the head or (at `large`) content scrolled to its top: the sheet
  follows the finger. Released more than 35 % of `medium`'s height below `medium` → closes, however slowly it was
  dragged, from either detent, leaving from where it was let go; released less far → springs back (to `medium`
  from `medium`; from `large` to the nearer detent). A flick down closes from `medium` and from `large` (Vaul:
  above 2 px/ms); a quicker drag from `large` (above 0.4 px/ms) goes to `medium`
- content at `large` that is scrolled down scrolls first; only at its top does a drag down move the sheet
- a drag on the sheet never selects text and never becomes the browser's own drag of a selection: the whole sheet
  is Vaul's handle, so nothing in it is text to select (`user-select: none`) and no `dragstart` gets through while
  it is open (`MemberSheet.vue`, `noNativeDrag`) — a native one takes the pointer sequence with it, no `pointerup`
  follows, and Vaul's drag stays open at the detent it was at
- drag up from `medium` → `large`; a tap on the grabber → the other detent
- for half a second after it opens or reaches `large` a drag does not take the sheet (Vaul's guard against a
  scroll that was still going)
- her own id in the query → redirected to `/profil` (no sheet); another member while one is open → the sheet shows
  the new one, at `medium`
- a tap on her photo in the head shows it large over the sheet (`UiMediaViewer`): focus goes to its close button and
  stays there without the sheet's own focus trap pulling it back (1.30.1 crashed WebKit here, „Maximum call stack size
  exceeded“: the two bounced focus between them; fixed in the base, `utils/layerFocus.ts`); closing it gives focus back
  to the sheet
Edge cases: unknown, unfinished, malformed id, blocked, an admin who hid her profile (also from a chat with her) →
"Dieses Profil ist gerade nicht zu sehen." with
"Vielleicht ist es noch nicht fertig. Du findest die anderen Mitglieder weiter auf der Karte." and "Schließen"; no
action area · load failure (offline, server) → the sentence in a banner and "Erneut laden" · the state of the
connection could not be read → the action area stays a quiet placeholder and the sentence shows over it.
- the host (Gastgeberin, `isHost`, at most one): a small "Gastgeberin" label (`accentSoft` pill) under her name in
  the head (M5); in the facts "Wochenenden" reads "Bei allen Wochenenden dabei, als Gastgeberin" (no numbers; weekends she
  picked before are not shown); no „Was euch verbindet“
IDs: `member.sheet` (`data-detent` = `medium` | `large`), `member.grabber`, `member.scroll`, `member.content`, `member.head`, `member.name`,
`member.meta`, `member.job`, `member.birthday`, `member.body`, `member.skeleton`, `member.unavailable`, `member.close`, `member.loadError`,
`member.retry`; the head's `profile.initials` / `profile.photo` (`profile.photoButton`, `profile.viewer`, `profile.viewerClose`), `profile.emojis`, `profile.emoji`, `profile.about`; the
body's own (see Mein Profil) and `profile.shared` (the card), `profile.sharedReason` (each sentence),
`profile.sharedSpark`, `profile.sharedNothing`
Flow: `web/e2e/map.spec.ts` (the sheet from `?mitglied=`: her tiles, never a phone number), `web/e2e/inbox.spec.ts` (after "Annehmen" a connected member
sees the Online rows, each a link out); the photo viewer over the sheet's focus trap: `web/tests/components/member-photo-viewer.test.ts`; a connected member sees the links, one who is not does not: `web/tests/members.test.ts` and pgTAP; what two members share:
`web/tests/matching.test.ts`, `web/tests/matching-copy.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Verbinden  (web: `components/member/MemberConnect.vue`, `stores/member.ts`, `data/connections.ts`)
Purpose: ask a member to connect, answer a request, take it back (#14, spec 4.4). The pinned, unboxed action area of
the profile sheet — a hairline above, no card around the buttons (docs/DESIGN.md §6/§7).
States, from `connection_state()`: `none` · `requested` · `incoming` · `connected`, plus the question before a
withdrawal. There is no `declined`: a decline is never shown to the one who asked.
| State | Shows | Tap → |
|---|---|---|
| (not read yet) | a quiet pill of the button's height | — |
| `none` | primary "Verbinden" (heart) | → `requested` |
| `requested` | secondary in the disabled look, still tappable: "Angefragt", under it "Noch einmal tippen, um die Anfrage zurückzuziehen." | asks (below) |
| (asking) | "Behalten" (secondary) · "Zurückziehen" (destructive), under them "Anfrage zurückziehen?" | "Behalten" → `requested`; "Zurückziehen" → `none` |
| `incoming` | primary "Annehmen" + tertiary "Ablehnen" side by side | → `connected` / → `none` |
| `connected` | primary "Nachricht" | the chat with her, `/friends/<conversation id>` (`conversationWith(memberId)`); the sheet closes with the query. Not found (offline, no longer connected): the sentence fades in under the pill in `error`, nothing is navigated (see Chat) |
No re-layout (docs/MOTION.md, Crossfade): every state is laid over the others in one grid cell, so the area is as tall as
the tallest and a change is a crossfade (in over `standard`, out over `exit`); the faded ones are `inert`. Press: the pill
scales to 0.97 over `instant` (docs/MOTION.md, Press).
"Verbinden", "Angefragt" and "Nachricht" are one pill (50 high, full width) that changes with **Funkeln**
(docs/MOTION.md has every timing): an `accent` disc, larger than the pill and clipped by it, over the `surfaceHigh`
ground, and the three labels on top of each other. The motion starts on the tap, the request travels alongside it.
| Change | Motion |
|---|---|
| tap "Verbinden" → `requested` | the disc shrinks into the tap point (640 ms); "Verbinden" rolls up out, "Angefragt" rolls in from below (200 ms in); seven ✦ rise from the tap point, fanned upward, and go out (1.3 s each, 45 ms apart, from 140 ms); the hint fades in |
| refused while it plays (or after) → `none` | sparks in the air go out over `quick`; the disc grows back from where it went; "Angefragt" rolls down out, "Verbinden" rolls in from above; the sentence shows over the area |
| "Zurückziehen" → `none` | no spark; the disc grows from the middle; "Angefragt" rolls down out, "Verbinden" in from above |
| "Annehmen" → `connected` | the pair fades out, the pill fades in while its disc grows from the tap point; "Nachricht" rolls in from below; three small ✦ rise from the tap point (from 160 ms, 1.1 s) |
| her yes found while the sheet is open (`requested` → `connected`, e.g. the state read again after a refused withdrawal) | the disc grows from the middle; "Angefragt" rolls up out, "Nachricht" in from below; three small ✦ off the middle |
| anything else (a state read again, a refused answer) | the pill crossfades to the state |
| Reduce Motion, every change | crossfade only: the accent fades, the labels crossfade; no sparks, no roll, no press scale |
The sparks are inline ✦ (the list marker's shape) in `accent` (5) and `accentSoft` (2), 10–18 px, drawn over the area and
up over the head, never taking a tap, and removed from the page when they have gone out. The pill's accessible name is the
state's label; the motion is decorative (`aria-hidden`).
Optimistic: the state flips the moment she taps and is sent in the background. If the database refuses, it goes back
and the sentence shows over the area (not in it, so nothing moves), fades after 8 s or on a tap; then the state is read
again, because after a refusal about the pair the button was out of date (asking again: "Deine Anfrage ist schon
unterwegs."; she was asked in the meantime → `incoming`). A tap on "Angefragt" while the request is still on its way
waits for it, so there is an id to withdraw by. A decline reads `none` to the addressee (she may ask herself later);
the requester keeps seeing `requested`, withdraws it and may ask again — it reaches nobody.
Edge cases (exact copy, `translateConnectionError`): the rate limit is gone (owner 2026-10-15,
r10-no-request-cap: no twenty a day for anyone, and no `connection_rate_limited` key any more) ·
"Ihr seid schon verbunden." · "Sie hat dich schon angefragt. Du kannst ihre Anfrage annehmen." · "Diese Anfrage gibt
es nicht mehr." · "Diese Anfrage ist schon beantwortet." · "Verbinden kannst du dich, sobald dein Profil
vollständig ist." · "Dieses Mitglied ist gerade nicht zu erreichen." (also: she hid her profile) · an admin who hid her
own profile asks: "Du bist für Mitglieder ausgeblendet. Mach dich in den Einstellungen sichtbar, um jemanden
anzufragen." · offline: the profile layer's sentence
IDs: `member.actions` (`data-state` = `loading` | `none` | `requested` | `withdraw` | `incoming` | `connected`),
`member.connect`, `member.requestedButton`, `member.requestedHint`, `member.withdrawKeep`, `member.withdrawConfirm`,
`member.withdrawAsk`, `member.accept`, `member.decline`, `member.message`, `member.chatError`, `member.error`,
`member.spark` (each ✦ while it flies). `member.connect`, `member.requestedButton` and `member.message` are the one pill's
button in its three states
Haptics (native): medium on "Verbinden" and "Annehmen", success when the pair is connected (docs/MOTION.md).
Flow: `web/e2e/map.spec.ts` (Verbinden → Angefragt → withdraw), `web/e2e/inbox.spec.ts` (Annehmen → Nachricht); refusals: `web/tests/connection-rules.test.ts`, `web/tests/connections.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Friends  (web: `app/pages/friends/index.vue`, `components/inbox/InboxChatSections.vue`, `InboxDirectRow.vue`, `InboxGroupRow.vue`, `InboxSelectionConfirm.vue`, `composables/useListSelection.ts`, `stores/inbox.ts`, `copy/inbox.ts`, `data/chatListPure.ts`, `data/inbox.ts`, `copy/matching.ts`, `data/matching.ts`, `components/shell/ShellLocked.vue`, `ShellTabBar.vue`)
Purpose: everything between members (SPEC §4.4, #15; docs/matching/decision.md): requests both ways, the
conversations, who she might like, and everybody as a list; and the dot on the tab. The tab was the Inbox; its name is
„Friends“, English on purpose in the German UI. The route is `/friends`; `/inbox` redirects there (see the tab bar).
The chat itself is `/friends/<conversationId>` (its own entry). Layout C: Libellus' Home.
States: locked · loading (skeleton: a card and three rows on the `wave`) · error · empty · content (any mix of
incoming requests, requests she sent, conversations) · searching (results in the two sections, or „Nichts gefunden“) ·
selection mode (header count and actions; rows are checkboxes)
Preload and stale-while-revalidate: Friends is read **before** she taps the tab. Once her profile is complete the tabs
shell waits for an idle moment (`requestIdleCallback`, 2 s at most; a 500 ms timer where there is none, i.e. Safari) and
then reads the inbox, „Vielleicht passt ihr zusammen“, what connects her with the first request, and — the one
extra thread that is cheap — the newest conversation for the chat (its head, the newest page, the reactions, the
companion's profile and `shared_with`; nothing is marked read). The preload runs once per session, not every time
the tab bar comes back from a chat or a post. Opening the tab then shows the data at once; every later visit shows
what the store holds and reads the inbox again quietly, updating in place. „Vielleicht passt ihr zusammen“ and „Was
euch verbindet“ (in Friends and in the chat's head) are read again only once they are five minutes old (r10: the
two compare her with every member, the most expensive reads the app has); whom she already knows leaves the shelf at
once anyway. Their profiles come without the links (`member_handles`), which neither place shows. The skeleton shows only on a true
first load: nothing yet (`idle`/`loading` with no row) because she was faster than the read, or the first read failed.
A read that is already on its way is waited for, not started twice. An empty Friends that was read is the empty state,
never the skeleton. The store belongs to one member: another member on the device starts from nothing. Live events
(`applyEvent`) patch the preloaded store as before — its chat moves up in the list — and the tab dot stays right.
Layout, top to bottom (r4-quick: no hero, no date eyebrow, no greeting; the page pads to `bar-top` and the list starts
at the top): (content). The heading row (`inbox.header`) carries the large title „Friends“ on the left and two quiet
round actions on the right: a globe to `/communities` (`inbox.communities`, aria-label „Communities“) and a plus for
„Neue Gruppe“ (`inbox.newGroup`). In selection mode the row swaps to „n ausgewählt“ (`inbox.selectionCount`) on the left
and three round actions on the right: pin/unpin (`inbox.selectionPin`, label „Anheften“ or „Lösen“ from `pinAction` —
all selected pinned → unpin, else pin all), trash (`inbox.selectionDelete`) and cancel (`inbox.selectionCancel`). Under
the heading row stands one full-width pill search (`inbox.searchField`, placeholder and aria-label „Chats und Gruppen
durchsuchen“, clear button `inbox.searchClear` when non-empty), local over her own rows only (nothing on the server):
folded case- and accent-insensitively (`foldText`) on the title and last-line preview, over 1:1 chats, groups and
communities — **hidden 1:1 chats included** — never individual members or unjoined communities. While searching, the
page shows only the two chat sections (`inbox.searchResults`) or „Nichts gefunden“ (`inbox.searchNone`), no requests,
suggestions or members; a query leaves selection mode, and Escape also cancels it. The two sections are flat lists
directly on the page background (no card fills, no dividers): „Gespräche“ (`inbox.conversations`, heading
`inbox.directHeading`) for 1:1 chats, then „Gruppen“ (`inbox.groups`, heading `inbox.groupsHeading`) for private
groups, buddy-read groups and joined communities. Requests, invitations, suggestions and members stay as below.
1. "Wartet auf dich" (eyebrow, the count at the right): the first request as a raised card (`surfaceRaised`,
   `shadowRaised`, radius `lg`): her face at `xl`, her name in `bookTitle` (the host's label after it), "möchte dich
   kennenlernen", her city in mono; „Was euch verbindet“ (eyebrow) with the cover of the book it is about (`UiCover` sm,
   the stored cover of her copy or yours, else the cloth) and the strongest reason (`shared_with()`, the sentence of
   `copy/matching.ts` with the book title set in the serif, without quotes), the second run on in `caption` ("und wart
   beide bei …"); nothing in common or nothing to say → no such line; then "Ablehnen" (plain) and "✓ Annehmen"
   (primary pill). Everybody else who asked: rows under the card (face `lg`, name, "<city> · möchte dich
   kennenlernen", "Ablehnen" plain, "Annehmen" quiet).
2. "Von dir angefragt": one row with up to three of their faces stacked (solid fill, cut out of each other), the label
   and the count, a chevron; a tap unfolds the rows (`UiReveal`, the chevron turns): face, name, city, "Angefragt"
   (plain). Closed again on a tap; it closes by itself when none is left.
3. „Gespräche“ and „Gruppen“: **two flat sections** (owner's decision 2026-12-20, docs/plans/chat-list-and-communities.md
   L1–L5): „Gespräche“ holds the 1:1 chats, „Gruppen“ every group, call/buddy-read group and joined community. Inside
   each section rows order **pinned first, then by latest message, newest first** (`byPinnedLatest` over `byLatestMessage`
   in `data/chatListPure.ts`, `data/inbox.ts`; the store applies it wherever the list changes, so a live message never
   reorders a pinned row below an unpinned one and a chat with no message yet stands below its section's dated rows, by
   name in German). There is **no unread section of its own**: an unread row carries the name in `semibold`, the last
   line in `ink` and medium, an accent dot at the end; the count is in the row's label for assistive tech. A pinned row
   carries a small pin mark (`inbox.pinMark`, named „Angeheftet“). Rows: face `lg` (or a group's face, `InboxGroupFace`),
   name/title, last line (`caption`), time in mono at the top right; a muted group also has the bell-off mark
   (`inbox.muted`, „stumm“); a community's group row carries the accent globe + „Community“ mark (`inbox.publicMark`,
   aria-label „Öffentliche Community“). A group row's face opens its info („Gruppeninfo zu <Titel> öffnen“), the title
   the chat; a 1:1 face opens her sheet. Preview: the data layer's text (`inbox.lastMessage.preview`: the message,
   "Telefonnummer geteilt", "Ihr seid jetzt verbunden.", "Foto", "GIF", or a system line's sentence), "Du: " in front
   of her own text messages or group lines; no message → "Noch keine Nachricht". Time: today "10:42", yesterday
   "Gestern", within the last week the weekday ("Mo"), older "12.03." (this year) or "12.03.25"; device-local. No
   conversations at all → empty state „Noch keine Nachrichten“ / „Sobald du dich mit einem Mitglied verbindest, findest du
   eure Gespräche hier.“ / „Zur Karte“; while a search has no hit, „Nichts gefunden“ instead of the empty state.
   **Long-press multi-select** (row is a checkbox, `useListSelection`): press-and-hold a chat or group row for about
   450–500 ms (cancelled when the pointer moves more than the tolerance, on scroll, pointer cancel or context menu; the
   hold suppresses the click and the row's links/faces); a row-menu button (`inbox.rowMenu`, aria-label „Auswählen“)
   gives the keyboard/screen-reader path. In selection mode a tap toggles, the header shows the count and the three
   actions, and rows have no face navigation; a query, Escape, cancel or a completed confirm leaves selection mode.
   Pin/unpin is optimistic per row through `set_conversation_pin` (`conversation.state` live event), a mixed multi-pin
   applies row by row and restores only failed rows. Delete (`inbox.selectionDelete`) opens one adaptive `UiConfirm`
   (`inbox.confirm`, copy from `copy/inbox.ts`): direct only „Chat ausblenden?“ / „Ausblenden“ (hides for her only:
   `hide_conversation`, unread leaves the dot, row leaves the list, search still finds it, a new message or opening it
   unhides it), group only „Gruppe verlassen?“ / „Verlassen“ (`leave_group`), mixed „Chats ausblenden und Gruppen
   verlassen?“ / „Ausblenden und verlassen“; partial failure keeps failed rows visible and shows `inbox.actionError`.
4. „Vielleicht passt ihr zusammen“ (only with suggestions; `member_suggestions()`, up to six, best first; never a
   number, never a ranking, never the word „Match“): a sideways shelf of covers (`coverLg`): the book you share (its
   stored cover, else the cloth), or where what you share is no book the first of her Lieblingsbücher; her face (`sm`, solid)
   on the cover's corner; without any book a quiet board with her face. Under it her name and the strongest reason
   worded about her (`aboutHer`: "liebt auch ‚Altes Land‘" with the title in the serif, "war auch bei der Stille des
   Waldes", "wohnt auch in Köln" …), two lines at most. Members she already has a request or a conversation with are
   left out (the database does that; the screen also drops whom she has just answered).
5. „Alle Mitglieder“: the list alternative to the map (docs/DESIGN.md §10): one row (people icon, chevron) after a
   hairline that unfolds (`UiReveal`) into every member she can see on the map, by name: face `md`, name (the host's
   label), city in mono; each row is a button named "<Name>, <Stadt>" ("…, Gastgeberin, …" for the host). While it
   loads "Mitglieder werden geladen"; failed "Die Mitglieder konnten nicht geladen werden." with "Erneut versuchen".
Actions → result:
- a conversation row (anywhere but the face) → `/friends/<conversationId>` (a conversation the accept has only just
  opened has no id for the moment the database takes to answer and cannot be tapped)
- a face (request, sent request, conversation), a suggestion, a member of „Alle Mitglieder“ → her sheet:
  `?mitglied=<member id>` on `/friends` (replace, like the map). When the sheet closes Friends is read again, the
  suggestions with it (she may have answered or asked there).
- "Annehmen" → optimistic: the request leaves the list and the conversation ("Ihr seid jetzt verbunden.", now) enters
  at the top at once; the answer goes to the database (the conversation is created by a trigger); then Friends is
  read again, which gives the row its id and its real data. A refusal puts everything back where it was and shows its
  sentence above the content (`inbox.actionError`), e.g. "Diese Anfrage gibt es nicht mehr." / "Diese Anfrage ist schon
  beantwortet." (data layer, `translateConnectionError`). The next request becomes the card.
- "Ablehnen" → the request is gone for her at once; nothing replaces it, nobody is told. The one who asked still sees
  "Angefragt" (the database never reveals a decline). A refusal puts it back with the sentence.
- "Angefragt" → the row asks "Anfrage zurückziehen?" (for assistive tech; on screen the two buttons) with "Behalten"
  (plain) and "Zurückziehen" (destructive). "Zurückziehen" → the request is gone at once (the other member no longer
  has it); a refusal puts it back with the sentence. "Behalten" closes the question.
- "Zur Karte" in the empty state → `/karte`; "Erneut laden" in the error state reads Friends again.
Empty states: nothing at all (no requests either way, no conversations) → the head, then Libellus' empty state (the
lamp over a shelf), "Noch keine Nachrichten", "Sobald du dich mit einem Mitglied verbindest, findest du eure Gespräche
hier.", "Zur Karte"; no dot.
Motion (docs/MOTION.md, A list changes; `UiListMotion`): a row or block that appears opens its room and fades in over
`standard`; one that goes fades over `exit` while its room closes over `standard`, so the rest slides up; rows that change
places move over `standard`. Unfolding rows (`UiReveal`): their room opens over `standard` and closes over `exit`.
Reduce Motion: the list simply changes; an unfolding row crossfades.
Tab dot (all tabs, not on the locked state): an accent dot on the Friends icon when something is unread or a request
waits for her (`inbox_summary().hasNews`); the tab's accessible name is then "Friends, es gibt Neues". Its counts live in
the inbox store: filled from `inbox_summary` on entering the tabs, on every route change away from `/friends`, when the
app returns to the foreground and every 15 s; the page's own reads and optimistic answers keep them current
while it is open (accepting, declining drop the waiting count at once). So the dot drops after she has read a chat
when she moves on, and when she comes back to `/friends`.
Push prompt (#18): one card at the top of the content, above the requests (the raised card of `PushOfferCard`, never a
dialog): a bell in the accent, "Benachrichtigungen einschalten?" (`body`, medium), "Dann erfährst du gleich, wenn dir
jemand antwortet, auch wenn die App zu ist." (`caption`), the quiet pill "Benachrichtigungen aktivieren" (the browser asks → the card goes, whatever she answers) and
the plain "Nicht jetzt" (the card goes for good on this device). It appears only after a meaningful moment — her first
connect request or message sent from this device (never on first launch) — once per device and member
(`trappist.pushPrompt.<id>` in localStorage), and only while push is possible here and off (device state `off`; never
on an iPhone in Safari, never when blocked or already on). The offer on the end of sign-up (Fertig) settles the same
memory: whoever tapped "Benachrichtigungen aktivieren" or "Später" there is not asked here. The card is the shared
`PushOfferCard` (`place="inbox"`).
Live updates and events: the store's `applyEvent(event)` takes the events of `data/realtime.ts` — `message.new`
patches the row (preview, time, unread +1 unless it is hers or the system line) and moves it up within its order
(pinned rows stay above unpinned; a hidden 1:1 returns on a new message and its missing unread is read again),
`message.read` by herself zeroes the count, `message.hidden` patches the preview, `inbox.changed` reads the inbox
again, and `group.changed` reads it again when members/title/roles change or she was taken out; an unknown
conversation reads it again; `resync()` after a reconnect. `conversation.state {conversation_id, pinned, hidden}`
(from pin/unpin and hide/unhide on any of her devices) patches that row and its totals in place — hidden drops its
unread from the dot, an unknown row triggers a full read — and follows the same hide predicate as the database.
Unread totals exclude muted and hidden rows; a muted group's live line is not added to the dot. Until the realtime
store is merged, the timers above do the job.
Edge cases: an inbox that cannot be read while something is already shown keeps showing it (quietly); with nothing
shown: "Friends konnte nicht geladen werden. Bitte versuch es noch einmal." (or the data layer's sentence) and
"Erneut laden". A second member on the same device starts from nothing. An answer in flight holds back any read that
returns meanwhile, so the optimistic state is never undone by a stale list.
- a conversation whose member deleted her account (`departed`, #21): the row stays, named "Gelöschtes Mitglied",
  with a neutral face (the quiet fill, the outline of a person in `inkFaint`, no initials) that is not a button
  (there is no profile); the row still opens the chat, read-only. Her unread lines count like any. The tally says
  "von Gelöschtes Mitglied, <time>" (the name is not shortened to "Gelöschtes")
- locked: as Karte, under the status bar, with the lamp at half height (hidden on a short phone):
  "Friends ist noch zu", "Anfragen und Nachrichten gibt es, sobald dein Profil vollständig ist.", "Es fehlen noch <list>."
  and "Profil fertig machen" → `/profil/assistent`
- a conversation with the host (Gastgeberin): the "Gastgeberin" label after her name; the link's label reads
  "… Nina Sommer, Gastgeberin …". She is never suggested (the database leaves her out). A conversation the host opened
  without a connection (`kind = host`, "Gratulieren") is listed and opens like any other (M5); a request from her
  carries the label next to her name
Groups, communities and a call's invitation (docs/plans/groups.md, G3, G6; docs/plans/chat-list-and-communities.md;
mock g1, g17, m1c): a group or joined community is a row in the „Gruppen“ section (`InboxGroupRow`, see Gruppe and
Communities), ordered by `byPinnedLatest` inside that section. „Neue Gruppe“ (`inbox.newGroup`) sits in the Friends
heading row (see Neue Gruppe); Communities is the globe beside it. A call's group she is invited to is a row beside the
waiting requests (`inbox.invitation`, `InboxInvitation`): the book's cover (`inbox.invitationCover`, opens the call),
„Mira hat einen Gruppenchat für „Effi Briest“ eröffnet.“ (`inbox.invitationText`), „Beitreten“ (`inbox.invitationJoin`:
she is in at once, the chat opens) and „Nicht jetzt“ (`inbox.invitationLater`: `chat_dismissed_at` on her own join row;
the row and the dot go, the call's button stays). The row lights the tab's dot like a request until she answers; a
muted group lights neither the dot nor a push.
IDs (they keep the Inbox's name): `shell.header`, `shell.date`, `shell.title`, `locked.inbox`, `locked.missing`,
`locked.finish`, `inbox.skeleton`, `inbox.error`, `inbox.retry`, `inbox.emptyTitle`, `inbox.empty`,
`inbox.toMap`, `inbox.content`, `inbox.actionError`, `inbox.unread`, `inbox.unreadCount`, `inbox.unreadLabel`,
`inbox.unreadFrom`, `inbox.incoming`, `inbox.request` (`data-member-id`; the first is the card),
`inbox.requestMember`, `inbox.requestName`, `inbox.requestShared`, `inbox.accept`, `inbox.decline`,
`inbox.outgoing` (`aria-expanded`), `inbox.sentList`, `inbox.sent`,
`inbox.sentMember`, `inbox.sentName`, `inbox.sentButton`, `inbox.withdrawAsk`, `inbox.withdrawKeep`,
`inbox.withdrawConfirm`, `inbox.conversations`, `inbox.directHeading`, `inbox.groups`, `inbox.groupsHeading`,
`inbox.noConversations`, `inbox.conversation` (`data-conversation-id`, `data-member-id`, `data-kind`, `data-unread`,
`data-departed`, `data-muted`), `inbox.conversationLink`, `inbox.conversationAvatar` (with `avatar.departed` inside for
a departed member), `inbox.conversationName`, `inbox.conversationTime`, `inbox.conversationPreview`, `inbox.unreadBadge`,
`tabs.inboxDot`, `inbox.communities`, `inbox.newGroup`, `inbox.searchField`, `inbox.search`, `inbox.searchClear`,
`inbox.searchResults`, `inbox.searchNone`, `inbox.pinMark`, `inbox.publicMark`, `inbox.rowMenu`, `inbox.selectionCount`,
`inbox.selectionPin`, `inbox.selectionDelete`, `inbox.selectionCancel`, `inbox.confirm`,
`inbox.suggestions`, `inbox.suggestion` (`data-member-id`), `inbox.allMembers` (`aria-expanded`), `inbox.memberList`,
`inbox.member` (`data-member-id`),
`inbox.pushPrompt`, `inbox.pushPromptEnable`, `inbox.pushPromptDismiss`, `inbox.pushPromptError`
Flow: `web/e2e/inbox.spec.ts` (one journey: accept in Friends and on the sheet → chat and the `/inbox` redirects, decline, withdraw from the unfolded row), `web/e2e/shell.spec.ts`
(the empty Friends tab), `web/e2e/settings.spec.ts` (a departed member); order, unread counts and the live move-up of a row:
`web/tests/inbox.test.ts`, `web/tests/inbox-store.test.ts`; the push prompt after a first message / request, "Nicht jetzt"
for good, never in Safari: `web/tests/push-prompt.test.ts`; `web/tests/inbox-time.test.ts` (the time column); the
reasons and suggestions: `web/tests/matching.test.ts`, their sentences: `web/tests/matching-copy.test.ts`; the flat
sections, search incl. hidden rows, pin marks, long-press/multi-select, confirm texts and the heading actions:
`web/tests/components/friends-list.test.ts`; search/pin/selection rules: `web/tests/chat-list-pure.test.ts`; actions,
live state, hidden totals and partial failures: `web/tests/inbox-store-actions.test.ts`, `web/tests/chat-list-data.test.ts`;
pgTAP `chat_list_state_test.sql`; selection composable/keyboard: `web/tests/components/list-selection.test.ts` (or its
sibling under `components/`), `chat-store-leave-unhide.test.ts`; hidden search and `rpc-load.spec.ts` stay green.
- [x] Web  - [ ] iOS  - [ ] Android

### Chat  (web: `app/pages/friends/[id].vue`, `components/chat/*`, `stores/chat.ts`, `stores/realtime.ts`, `copy/chat.ts`)

> Since wave 4c the thread, the bubble, the quote, the reaction bar, the composer, the voice bubble, the GIF picker and the
> full-screen picture are `@fabkho/ui`'s (`UiChatThread`, `UiBubble`, `UiQuote`, `UiReactionBar`, `UiComposer`,
> `UiVoiceBubble`, `UiGifPicker`, `UiMediaViewer`; its README, "Chat"), with this app's words in `ui.text.chat`
> (`app/app.config.ts`, from `copy/chat.ts`). Where this section names `ChatMessage`, `ChatComposer`, `ChatQuote`,
> `ChatVoiceBubble`, `ChatMediaViewer`, `ChatGifPicker`, `ReactionBar`, `useVoiceRecorder` or `components/chat/reply.ts`
> and `timeline.ts`, read the base's component of that role; the behaviour is the same. The phone card and sheet, the
> system lines, the head, the store and the limits (`data/chatVoice.ts`) stay here.
Purpose: one conversation between two connected members, live (#16, spec 4.4). Opened by its id: an inbox row, or
"Nachricht" in her profile sheet (`conversationWith(memberId)` → `/friends/<conversation id>`, the sheet closes);
`/inbox/<id>` (older push notifications) redirects there. A pushed screen without the tab bar. Layout C: Libellus' chrome floating over one long page.
States: loading (the head's placeholder — her face, her name, the mono line, in the head's own boxes — and three
bubble blocks, on the loading wave) · thread · unavailable · could not be loaded · offline (a line under
the head, on top of any of them)
Cached threads: a conversation the store holds (opened before this session, or the newest one, which Friends' preload
warms: `chat.warm`) opens straight on `ready` with the head, her profile data and the last messages, and catches up
quietly (`messagesSince`, the newest page, the reactions). The placeholder is only for a conversation that was never read.
Frame: the thread fills the screen and scrolls under the chrome. At the top, round glass buttons (`UiRoundButton`)
over a veil of the room colour under the status bar: back on the left (→ `/friends`, up to the parent, never back
through history; "Zurück zu Friends") and the ⋯ on the right (block, report; not with a member who left). Once the
head has scrolled away her name takes the middle of the bar (`body`, medium; it fades in over `standard`, out over
`exit`) and opens her profile sheet (`?mitglied=<her id>`, replace) over the chat.
Head (above the first message, once the beginning of the conversation is loaded): a book page's head, centred: her
face at `xl` (solid, with a cover's shadow), her name in `title` (the host's label after it), one mono line "<her
city> · seit <day of the first message>" ("Freiburg im Breisgau · seit 27. Sept.", the year once it is not this one;
the host's head says only her city), and „Was euch verbindet“ as a raised card (`shared_with()`: the strongest reason
with the book title in the serif and the book's cover, the second run on in `caption`; nothing for the host, nothing
when they share nothing). Face and name are one button that opens her profile sheet. The head stands at the top of
the thread and the messages at its foot; while the conversation is shorter than the screen the room between them is
what gives, so the head never moves. While the head is part of the thread, the thread waits for its data (her
profile and `shared_with()`, kept per member in the store for the session, so a chat opened again is there at once):
the screen stays on its placeholder until then and the head appears once, in its final shape, exactly where its
placeholder stood (test round 2: it used to jump as her city and the card came in). A part that cannot be read is
left out (no city, no card), never an error. A conversation that begins further back (more to page) does not wait.
Thread:
- Day separators before the first message of each calendar day (the device's): "Heute", "Gestern", the weekday within
  the last week ("Montag"), then the date ("4. März"), with the year once it is not this one ("24. Dezember 2025")
  (`components/chat/timeline.ts`: `dayLabel`, `timeline`). "Heute" becomes "Gestern" at midnight with the chat open.
- Bubbles (direction B of the bubble sketch, layout C): mine `ink`/`onInk` on the right; hers a raised paper card on the
  left (`surfaceRaised`, `edge` hairline, `shadowRaised`, `ink`); both `body`, max 78 % wide, radius `lg`. The corner
  towards the speaker's side (bottom right mine, bottom left hers) is small (`tail`, 6) on the **last message of a
  run** from the same person only (`ChatMessage` `endsRun`; the thread decides with `follows`, which a day
  separator or a system line also ends); the earlier ones of a run keep all corners round, as in iMessage. Pictures
  fill the same shape (see below). The marks under a bubble (time, "Gelesen", "Wird gesendet …") are mono `meta`; day separators are mono eyebrows. A message right under one from the same
  person sits closer (`xs`), otherwise `sm` (runs are told apart by that spacing). The time ("9:05", 24 h) is always there for a screen reader; on
  screen only on a long press (450 ms; again hides it) on a message still on its way (on a stored one the long press
  opens the reaction bar, below).
- Reactions (test round 2, owner's decision; `ChatMessage.vue`, `ChatReactionBar.vue`, `message_reactions`): six,
  in this order: ❤️ 😂 😮 😢 🔥 📚. One per member and message: picking another replaces hers, picking the one she
  has takes it back. On any stored message that is not a system line, hers or mine, while the conversation is not
  read-only.
  - Opening the bar: a long press on the bubble (450 ms; on a phone the bubble's text is not selectable, so no
    callout gets in the way; a light haptic where the device has one), a right click with a mouse, the pill, or the
    bubble's „Reagieren“ button — out of sight until it has the focus (VoiceOver, Switch Control, a keyboard), then a
    small raised pill under the bubble over what is there. The „Reagieren“ button is the way without a long press.
  - Double tap (a double click with a mouse; `ChatMessage.vue`): on a bubble, hers or mine, on the same messages
    the bar works on, it puts my ❤️ on it or takes it back (the bar's ❤️, the same `react` path: it replaces another
    emoji of mine). Two taps within 300 ms on `click`, so finger and mouse go one way; no delay on a single tap on
    text. A short ❤️ pops on the bubble (`heart-pop`, `chat.heartPop`, docs/MOTION.md) with the light haptic tick, on
    adding only. A link, a button (the phone card's) or the pill is never a like; the second mouse press does not
    select a word. `touch-action: manipulation` on the thread and the bubble: no iOS double-tap zoom. On a photo or
    GIF a single tap still opens it full screen, but where it can be liked it waits one 300 ms window for a second tap
    first (a double tap on a picture likes, it does not open it); a picture that cannot be reacted to (still on its
    way, read-only) opens at once.
  - The bar (label „Reaktion wählen“, a toolbar): a glass capsule (`glass`, `edge`, `shadowFloat`) over the bubble,
    on its speaker's side, under it when the bubble is too near the top bar. Six 40 buttons, hers on `accentSoft`
    ("Mit Herz reagieren" … "Herz zurücknehmen", `aria-pressed`); for a text message, after a hairline,
    „Kopieren“ (the text to the clipboard; „Kopiert“ under the bubble for 1.5 s). One bar at a time; a tap
    anywhere else only closes it (a catcher takes that tap), as do Escape and her scrolling the thread. Opened by
    a button, the focus goes to hers (or the first), the arrows move along, and it comes back to the button.
  - The pill: on the bubble's inner lower corner, hanging under it (`surfaceRaised`, `edge`, `shadowRaised`,
    `reaction` 24 high), her emoji first, a `2` only when both chose the same. A button that opens the bar; its
    label says whose: "Reaktionen: Herz von dir, Lachen von ihr" · "… Bücher von euch beiden". A bubble with a pill
    keeps `ms` more room under it.
  - Sending a reaction never waits: hers shows at once and is put back if the database refuses or the network
    fails ("Deine Reaktion ist nicht angekommen. Bitte versuch es noch einmal." over the composer, where a picture's
    error goes). Hers arrives at the other member live (`message.reaction`), without a reload; never a push, never
    in Friends. Reactions are read with the thread and again after a gap in the channel.
  - Motion: docs/MOTION.md, "Reactions".
- Answering one message (owner's round r10, "wie bei WhatsApp"; `components/chat/ChatMessage.vue`, `ChatQuote.vue`,
  `components/chat/reply.ts`, `ChatComposer.vue`, `stores/chat.ts`, `messages.reply_to`). One message of the thread may
  answer another one **of the same conversation**, hers or mine; the answer carries the quoted message on top of its
  own bubble, and a tap on the quote goes back to it. Only words, photos, GIFs and recordings may answer (a system line
  cannot; „Nummer teilen“ shares her number, it does not answer).
  - The swipe: a finger on a bubble that goes **clearly right** — right by at least 8 px and 1.5× as far as it goes up
    or down (`AXIS_PX`/`AXIS_RATIO`, so a thumb that scrolls diagonally keeps the scroll and a finger to the left is
    never the swipe's), and never starting in the left 20 px (the browser's/iOS's back swipe, `EDGE_PX`) — pulls the
    bubble along 1:1 and
    shows the reply arrow at the left of the row, fading and growing with the pull. Past **60 px** (`REPLY_THRESHOLD`)
    a light haptic tick says letting go will answer, the arrow lights in the accent, and the pull slows to a third of
    the finger and stops at 88 px. Let go there: the composer quotes that message. Let go short of it, drag left, or
    take the finger off with a scroll: nothing happens and the bubble settles back (`quick`, `standard`). Only a finger
    or a pen swipes; a mouse drag selects text, as before. The press is the swipe's once it is horizontal, so no
    reaction bar opens under it, and the click that ends a swipe is not a tap on the bubble (`touch-action:
    manipulation` on the bubble; the thread's own scroll is never touched, and the thread never scrolls sideways —
    `overflow-x: clip`). A tap on the quote is a tap only when it is one: the click that ends a long press (the bar over
    the bubble) or a swipe is swallowed, as it is on the bubble itself.
  - Without a gesture: the message's menu (the reaction bar, long press / „Reagieren“) carries „Antworten“ next to
    „Kopieren“ — for a mouse, a keyboard and VoiceOver (`chat.reactionReply`).
  - The composer shows the quote over the capsule while she answers: the accent stripe, the name ("Du" for her own
    message, otherwise her name) and the message's first words on one line (a voice message "🎤 Sprachnachricht", a GIF
    "GIF", a photo "Foto", a cleared number "Nicht mehr verfügbar"; a message whose sender deleted her account reads as
    it does in the thread), plus the ✕ that takes it back (`chat.quoteBar`, `chat.quoteBarName`, `chat.quoteBarPreview`,
    `chat.quoteCancel`). The quote bar does not fold away with the chips while the keyboard is up, and the field keeps
    the focus: starting to answer puts the keyboard there, as in WhatsApp. Taking the quote back (or changing the
    conversation, or sending) clears it; what she already typed stays.
  - The sent answer: the quote sits inside its bubble, on top, tinted (`fill` on her paper card, a 10 % `onInk` lift on
    mine) with the accent stripe, the name in `caption` (medium) and the words on one or two lines (clipped, one-lined:
    newlines collapse). A tap on it (`chat.quote`) finds the original — paging up to five more pages if it is further
    back than she has loaded — scrolls it into view (`smooth`, at once under Reduce Motion) and rings it once
    (`data-highlight` on the message, docs/MOTION.md, "Quote"). A quote whose message is gone (a deleted message took
    the pointer with it, or the one it names cannot be read) is not a button and says "Nachricht gelöscht".
  - The quote comes from the messages the client has (the thread, or a fetched one it has not seen: one row by id, the
    same RLS as the thread); the realtime payload carries `reply_to`, so an answer arriving live shows its quote at
    once. Answering an answer is one message, not a chain: the quote shows that one message, as in WhatsApp.
  - Refusals (pgTAP): a message of another conversation, or one that is not there, cannot be answered —
    "Auf diese Nachricht kannst du nicht antworten." (`message_reply_unavailable`); the row keeps no pointer to a
    deleted message (`on delete set null`), and a message can never answer itself.
- System line (`systemText(key)`, today "Ihr seid jetzt verbunden."): centred `caption` in `inkFaint`, no bubble.
- A shared number: the phone card (see Nummer teilen), on the sharer's side, 78 % wide.
- Read: "Gelesen" (`caption`, `inkFaint`) under **my last message only**, once she has read it (`readAt`, live
  `message.read`); nothing for "delivered". Her messages are marked read (`markRead` up to the newest of hers) while
  the chat is on screen and the page visible: on opening, when one arrives, when the app comes back.
- Paging: 50 at a time, newest first. Scrolled near the top (160 px), the 50 before come in above (`before` = the
  oldest's `createdAt` exactly as it came); what she was reading stays where it was. While a page loads: "Ältere
  Nachrichten werden geladen"; failed: "Ältere Nachrichten konnten nicht geladen werden. Erneut laden" (a tap retries).
- Scrolling: at the bottom it stays at the bottom when a message comes in; scrolled up, it stays where she reads.
  Her own message always brings her to the bottom.
Motion (docs/MOTION.md, Arrive): a message that comes in while the chat is open rises 8 px and fades in over `standard`
(`standard` curve); mine, the moment I send, also scale in from 0.96 (from the bottom right). Not on opening, not on paging.
Reduce Motion: it is simply there. The offline line crossfades in (`standard`) and out (`exit`).
Composer (Libellus' palette row, floating where the tab bar floats, `floatAbove` over the safe area, `sm` while the
keyboard is up): a glass capsule (`glass`, `edge`, `shadowPalette`) holding the field and send. "Foto", "GIF" and
"Nummer teilen" float above it as small glass pills (`caption`, icons; a 44 touch target); while the field has the
keyboard (r8, iPhone test round) the row folds away — its room goes to the thread, the opacity to 0, `standard`,
`inert` — and comes back when she leaves the field. A drag or a wheel on the thread closes the keyboard (as in
iMessage; ≥ 10 px of finger travel, so a tap or a wobble does not; the thread scrolling itself to the newest, the
keyboard resizing it and a voice recording do not), which brings the chips back. The field (transparent, `body`, placeholder "Nachricht", max 2000 characters) grows with the text up to five
lines, then scrolls. The send button is a 40 circle: `ink` with `onInk` and a shadow when there is text, nothing but
an `inkGhost` arrow without (a tap does nothing). The capsule is `composer` (52) tall at one line and keeps 6 of glass
above, below and right of the button, so the button is centred at one line and, as the field grows, stays in the
capsule's lower round end, concentric with it and level with the last line; the paper plane is nudged back by the
offset of its strokes (optically centred). The thread keeps as much room under its last message as the
composer is tall. Return sends on a desktop keyboard only (fine pointer that can hover; Shift+Return is a new line); on a
phone Return is a new line and the button sends. Tapping send keeps the keyboard up. The unsent text stays per
conversation for the session.
Keyboard: the screen's bottom stands on the keyboard (iOS: the covered part of the window, `--keyboard-inset`;
Android: the page itself shrinks, `interactive-widget=resizes-content`), so the composer sits right on the keyboard,
the head stays at the top, and the thread keeps its newest message in view when the keyboard comes or goes. Only the
keyboard moves the screen: the thread is the one thing that scrolls, the window never does (iOS's pan to the
composer is stopped, the top bar and the composer take no drag), so the composer stays put while she scrolls. No
zoom on focus (the field is 15 px; iOS would zoom under 16). A native app does the same with its keyboard insets.
What the thread shows through (r8): under the top bar the page colour is opaque down to the buttons' lower edge and
fades over `md` below it (`veil`); under the composer it is opaque from just above the composer (chips included) down
to the keyboard, with `md` of fade above (`floor`, `chat.floor`), so no bubble shows between the glass pills or under the
capsule's rim.
Sending never waits (optimistic, `stores/chat.ts`):
- send → a `clientId` (`newClientId()`), the message in the chat's save queue (`data/saveQueue.ts`, kept in
  localStorage under the tab's own key `trappist.chatQueue.<her id>.<tab id>`), the bubble at once, a touch lighter (70 %); after 1.5 s still on its
  way: "Wird gesendet …" under it.
- The queue sends in order, one at a time, with the same `clientId` every try. No connection: waited out however long
  (1 s, 2 s, 4 s … 30 s; at once when the device is back online, the app is shown or hidden); an unexplained failure
  is tried five times, then handed back; a refusal leaves the line at once. A reload or a killed app sends what waits
  as soon as she is signed in again, on any screen.
- Several tabs (or an installed app next to a browser tab) of one member never share a line: each tab writes only
  its own key, so a message queued offline in one cannot be overwritten by the other. The key belongs to the page
  that holds a Web Lock of the same name (`navigator.locks`, `data/queueOwnership.ts`); the tab id lives in
  `sessionStorage`, so a reload finds its line again. A key whose lock nobody holds is a closed or killed tab's
  leftover: a tab that is still open takes its messages over (when it comes back online, into view, and every 10 s),
  one tab only, then deletes the key. Same `clientId`s, so even a message sent twice is stored once. Without Web
  Locks the single key `trappist.chatQueue.<her id>` is shared, as before. Deleting the account removes every key
  of hers. Native: a queue per process/scene in the shared store, claimed by a lock file or an app-group lock.
- The stored row replaces the bubble by `clientId` — from the answer, or from the live `message.new` if the answer was
  lost (then the queued retry is dropped). The server stores one row per `clientId`, so nothing ever shows twice.
- Failed (the last try failed with a connection, or refused): the bubble at full strength, under it in `error`
  "Nicht gesendet. Tippen, um es noch einmal zu versuchen." — for a refusal the database's sentence followed by
  "Tippen, um es noch einmal zu versuchen." A tap on the bubble or the line sends it again (same `clientId`).
Live (`stores/realtime.ts`): one private channel per session, `member:<her id>`, joined when she is signed in (app start,
sign-in) and left on sign-out; the inbox and the chat listen to it. `message.new` adds hers and confirms mine (also from
her other devices), `message.read` marks mine read. Back online, or back from the background (> 2 s away) or a channel
that dropped: the channel is renewed if it is not live (after the old one is gone) and everybody reads what was missed
from the tables (`messagesSince` the newest she has, and the newest page again for read states that never came).
Reopening a chat from this session shows it at once and catches up the same way; what arrives while a chat loads for
the first time is kept.
Offline: no connection (the device says so, or a send found none) → "Keine Verbindung. Wir versuchen es gleich noch
einmal." in `caption`/`inkMuted` as a glass pill under the top buttons; what she writes is queued (the bubbles show as
on their way, not as failed) and goes out when she is back; the line goes.
A member who left (#21, `info.departed`): the other member deleted her account. The head shows a neutral face
(the quiet fill, a person's outline, no initials) and "Gelöschtes Mitglied" in `inkMuted`, and is not a button (no
profile; no ⋯ menu either). Her lines stay on her side; the first of each run is signed "Gelöschtes Mitglied"
(`caption`, `inkFaint`) above the bubble. A number she had shared shows its card with "Nicht mehr verfügbar" and no
"Kopieren"/"Anrufen". Instead of the composer one quiet line on glass (`caption`, `inkMuted`, centred, floating where
the composer floats): "Sie hat ihr Konto gelöscht. Ihr könnt euch nicht mehr schreiben, eure Nachrichten bleiben hier." Her
unread lines are marked read like any (they count as unread until then). If she deletes while the chat is open, the
`inbox.changed` `none` for her makes the chat read who it is with again, and it turns read-only in place.
Edge cases (exact copy, `translateChatError`): not hers, not connected (any more), no such conversation → unavailable:
"Dieses Gespräch ist gerade nicht verfügbar." with "Vielleicht seid ihr nicht mehr verbunden. Deine anderen Gespräche
findest du in Friends." and "Zu Friends"; no composer · could not be loaded → the sentence in a banner and
"Erneut laden" · "Schreib zuerst etwas." (not reachable: blank text is not sent) · "Eine Nachricht darf höchstens 2000
Zeichen lang sein." (the field stops at 2000) · rate limit "Du hast gerade sehr viele Nachrichten geschickt. Bitte
warte einen Moment." (30 a minute, texts and numbers together) · "Die Nachricht konnte nicht gesendet werden. Bitte
versuch es noch einmal." · offline/expired session: the profile layer's sentences, waited out.
The Feed's comment bar is this composer too (`ChatComposer` with `comment`, `testid`, `placeholder`, `label`, `max`, `note`; Feed section): the same capsule, no chips, no
microphone; the chat passes none of it and is unchanged.
Photos and GIFs (`components/chat/ChatPage.vue`, `ChatMessage.vue`, `ChatMediaViewer.vue`,
`data/chatPhoto.ts`, `data/chat.ts`, `data/klipy.ts`; the base's `UiComposerRail` and `UiGifPalette`; server part:
Edge Function `supabase/functions/klipy-gif` with the `KLIPY_API_KEY` secret — the phone never asks KLIPY's search
and carries no key):
- The composer rail (`UiComposerRail`) is one fixed 34 px row above the capsule in **every** chat page kind: 1:1,
  private group, community and buddy-read chapter. The app's chips lead (`#lead`): in a 1:1 „Lesestand“
  (`chat.shareBook`, opening `ChatBookSheet`) and „Nummer teilen“ (`chat.sharePhone`, direct only); in a group or
  community only „Lesestand“; in a chapter „Stelle“ (`buddy.quoteChip`) and the standard Spoiler toggle
  (`chat.rail.spoiler`, bound to `store.spoilerNext`). The standard Photo (`chat.rail.photo`) and GIF
  (`chat.rail.gif`) tools are always there (no configuration gate); Spoiler is shown in a chapter only. Overflow
  scrolls sideways with a trailing fade; chips enter/leave/move with the shared `TransitionGroup` motion; the
  capsule never moves. The Photo chip opens a hidden `chat.photoInput` (`accept` JPEG, PNG, WebP, GIF; on iOS the
  system picker, which hands HEIC photos over as JPEG). The rail is part of the composer, so gone with it when she
  has left.
- A photo is scaled on the device to at most 1600 px on the long side and re-encoded as JPEG (quality 0.86, 0.78,
  0.68, then 80 % smaller, until ≤ 2 MB), its metadata dropped; a gallery GIF ≤ 2 MB is sent as it is. Refused
  before anything is sent, in a line in `error` over the composer (`chat.mediaError`): "Bitte wähle ein Foto (JPEG, PNG, WebP) oder ein GIF." ·
  "Dieses Bild können wir nicht öffnen. Bitte wähle ein anderes." · "Das Bild ist zu groß. Bitte wähle ein kleineres."
- The GIF picker is the compact `UiGifPalette` anchored above the measured composer dock (rail + capsule): topic
  pills lead („BookTok“ where it opens, „Lesen“, „Bücher“, „Trending“), with “Powered by KLIPY” and Close; then the
  three columns of previews, the hint „Tippe auf ein GIF, um es zu senden“, and the "Search KLIPY" field (the
  placeholder stays English as KLIPY's guidelines require). KLIPY has no BookTok feed, so the `klipy-gif` function
  maps `booktok` → "booktok", `lesen` → "reading", `buecher` → "books"; `trending`, empty or unknown asks KLIPY's
  trending; results keep KLIPY's order and the strictest `content_filter=high`, WebP only, 12 a page. Typing waits
  400 ms; clearing returns to the chosen topic; a pick sends at once and closes the palette (a second tap during the
  fade sends nothing). The palette closes on the backdrop, Escape, swipe down, the close button, a pick or system
  Back and follows the soft keyboard. Failed/missing-key/offline calls show a sentence in the palette with “Erneut
  laden” (never a crash and never a silently missing chip). The search calls our authenticated `klipy-gif` Edge
  Function with `{ q, page, feed, locale }` (`locale` `de` — `en` maps to KLIPY's `us`); the function holds
  `KLIPY_API_KEY`, sends no `customer_id`, member id, device id, ad data or share ping. Previews and sent GIFs load
  from `static*.klipy.com` by the phone itself (the message holds that address, nothing is copied into our storage);
  GIFs sent before the switch to KLIPY are copies in our storage and show as photos do (signed URL).
- In the thread a picture is the card's content (radius `lg`, the small `tail` corner on the last message of a run, as
  a text; as wide as 20 rem high would make it, at most 70 % of the screen) in its own aspect ratio, `object-cover`,
  `fill` while it loads; the image fills the whole shape: hers with the hairline drawn over the picture and
  `shadowRaised`, mine without a frame; mine on the right, hers on the left; label
  "Dein Foto" / "Foto" / "Dein GIF" / "GIF". The image comes from a signed URL (15 minutes); one that fails reads
  "Bild gerade nicht verfügbar" and a tap tries again, and the thread signs the picture anew for it
  (`store.mediaFailed`: the URL has run out — unless it was signed seconds ago, which means the file is gone; the new
  URL takes the sentence away). The picture stays „nicht verfügbar“ when no new URL comes back at all — the object is
  gone, or signing failed (`media.unavailable` on the item, `stores/chat.ts`): never the empty loading placeholder
  that would wait for something that is not coming. A tap on a loaded one opens it full screen ("Groß ansehen").
- Full screen (`ChatMediaViewer`): `ink` background over everything, the picture fitted (`object-contain`), a white
  "×" top right ("Schließen"); Escape closes it too. It draws the same signed URL, so one that fails to load full
  screen is signed anew the same way (the viewer asks, the thread re-signs) — the page holds only the *key* of the
  open message (`viewingKey`) and looks the item up in `store.items` again on every change, because the store
  rebuilds those objects (a re-signed URL in the viewer is what that is for).
- Sending works like a text (optimistic, same queue, same retry): the bubble at once from the local picture, 70 %
  until stored, "Nicht gesendet. Tippen, um es noch einmal zu versuchen." on failure (an upload that never finished
  is uploaded again on the tap).
- Her account deleted: her pictures are removed; in their place "Foto entfernt" / "GIF entfernt" (`caption`,
  `inkFaint`, italic, hairline-bordered, on her side).
- Behind it: a picture is removed from storage when its message goes (a deleted conversation, her deleted account)
  and an upload that never got a message after 24 h (Edge Function `chat-media-sweep`, SPEC "Chat media").
- Errors (`translateChatError`): "Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal." · "Das Bild
  ist nicht angekommen. Bitte versuch es noch einmal." · "Bitte schick ein Foto als JPEG, WebP oder PNG oder ein
  GIF." · "Das Bild ist zu groß. Es darf höchstens 2 MB haben." · "Das GIF konnte nicht gesendet werden. Bitte versuch es noch einmal." ·
  "KLIPY antwortet gerade nicht. Bitte versuch es gleich noch einmal."
- Friends row: "Foto" / "GIF" / "Sprachnachricht" as the last line. Push: "Ida hat dir ein Foto geschickt." / "Ida hat dir ein GIF
  geschickt."
Voice messages (r6; `components/chat/ChatComposer.vue`, `ChatVoiceBubble.vue`, `ChatMessage.vue`, `composables/useVoiceRecorder.ts`,
`useVoicePlayer.ts`, `data/chatVoice.ts`, `data/chat.ts`, `stores/chat.ts`; database `20270310120000_chat_voice.sql`):
- **Model.** A voice message is a media message (`kind = media`) of `media_kind = voice`: it keeps every rule of a photo —
  the private bucket `chat-media` and its read/write policies, the save queue and optimistic bubble, the sweep
  (`chat-media-sweep`), reactions, the unread count, `last_media_kind`, `push_events.media`, the export's media block — and
  adds `media_duration_ms` (1 – 120000) and `media_peaks` (≤ 48 values 0 – 100, the waveform). No width and height. The object
  is `{conversation}/{sender}/{uuid}.{m4a|webm|ogg}` (≤ 3 MB, `audio/mp4` | `audio/webm` | `audio/ogg`; the real type is the
  object's `mimetype` and the extension, and `send_voice` checks they agree). Posted by `send_voice(conversation, path,
  duration_ms, peaks, client_id)`, idempotent on `client_id`, same rate limit. A photo is still ≤ 2 MB (`send_media` checks the
  object's size: `media_too_large`).
- **Recording: hold to record, release to send** (@fabkho/ui v0.11, as WhatsApp does it). While the field is empty the finger held on
  the microphone records and its release sends ONE message; sliding up (~70 px) **locks** it (the hands-free panel below, ✕ and
  send), sliding toward the start side (~90 px, "nach links") and releasing **cancels** (nothing is sent or uploaded, "Aufnahme
  verworfen."); a hold under 0.7 s is thrown away. A short tap (under 300 ms, or while the permission sheet shows), Enter or Space
  on the microphone, VoiceOver's double tap and a mouse click fall back to the tap-to-record panel described next (`voiceHold`
  on the composer, default on). Two minutes is a long time to hold a thumb, hence the lock and the tap.
  While the field is empty the **microphone** (`chat.record`, label "Sprachnachricht aufnehmen", `UiIcon` `mic`) takes the send button's
  place (with text in the field it is send again). A tap asks the phone for the microphone (its own permission sheet) and starts:
  the capsule becomes the recording bar (`chat.recorder`) — **✕** "Aufnahme verwerfen" (`chat.voiceCancel`), 28 live level bars
  (`chat.voiceLevels`, an `AnalyserNode` reading ten times a second), the **timer** "0:07" (`chat.voiceTimer`, `data-ms`) and
  **send** (`chat.voiceSend`, "Sprachnachricht senden", the ink disc) — and the floating pills give way to one line, a red dot and
  "Aufnahme läuft" (`chat.recordingStatus`). Send posts it; ✕ throws it away (nothing leaves the device). At 2:00 the recording
  **stops by itself** ("Länger als 2 Minuten geht nicht. Du kannst die Aufnahme jetzt senden." in the line, the timer at 2:00):
  ✕ and send still work. Leaving the chat (or the app taking the microphone away) ends the recording: what was recorded stays
  in the bar. A tap shorter than a second is no message: "Die Aufnahme war zu kurz. Halte sie etwas länger." (`chat.mediaError`).
- **Microphone problems** (`chat.mediaError`, nothing starts): refused — "Dein Mikrofon ist für diese App ausgeschaltet. Erlaube es in den
  Einstellungen deines Geräts oder Browsers und versuch es noch einmal." · none — "An deinem Gerät finden wir kein Mikrofon." · taken —
  "Dein Mikrofon wird gerade von etwas anderem benutzt. Schließ das und versuch es noch einmal." · no `MediaRecorder` —
  "Dieser Browser kann keine Sprachnachrichten aufnehmen." (and no microphone is offered) · else "Die Aufnahme hat nicht geklappt. Bitte versuch es noch einmal."
  Too large / odd type: "Die Aufnahme ist zu groß." / "Dein Gerät nimmt in einem Format auf, das wir nicht verschicken können."
- **Bubble** (`chat.voice`, `ChatVoiceBubble`): the text bubble's card (mine `ink`, hers the raised paper card with its hairline; 78 %
  wide, `tail` corner on the last of a run) holding a **play / pause** button (`chat.voicePlay`, inverted, 44 px touch; r7: not a disc but a rounded square
  concentric with the bubble — corner radius = `radius.lg` 20 − the 4 pt inset = 16, and 6 − 4 = 2 on the tail corner of hers, which sits next to it;
  label "Deine Sprachnachricht. Abspielen" / "Sprachnachricht. Pausieren"), the **waveform**
  (`chat.voiceWave`, 32 bars from the stored peaks, a flat set when the sender sent none; the bars played so far in full ink, the rest at
  35 %, `data-played` = bars played; it is a `progressbar` with "0:07 von 0:24") and the **time** (`chat.voiceTime`: its length at rest,
  how far it has played while playing or paused). One voice plays at a time (`useVoicePlayer`: one `Audio`); starting another or leaving the
  chat stops it. The length comes from the message, not the file (MediaRecorder files often have none), so there is no seeking.
  `data-playing`, `data-duration` (ms), `data-playable`, `data-failed` on `chat.voice`. Sound that does not start or breaks off: "Abspielen hat nicht
  geklappt. Tippen, um es noch einmal zu versuchen." (`chat.voiceFailed`; the next tap loads again). While the signed URL is on its way the
  button is off ("Sprachnachricht wird geladen" for a screen reader). Her account deleted: "Sprachnachricht entfernt" (as "Foto entfernt").
- **Sending** works like a photo: the bubble at once, playable from the device's own copy, uploaded into the conversation's folder,
  then `send_voice` through the queue ("Wird gesendet …", on failure "Nicht gesendet. Tippen, um es noch einmal zu versuchen." — the bubble, or the line under it, sends again;
  an upload that never finished is uploaded again). Like a photo, a voice message whose upload has not finished is kept in memory only: a reload drops it.
- **Reactions** keep working: a long press opens the bar, a double tap (or double click) anywhere on the bubble puts ❤️ on it. A second tap on the play button
  inside the 300 ms window is that double tap (it likes, the sound goes on); a single tap plays or pauses at once.
- **Types and playback.** The recorder takes the first type `MediaRecorder.isTypeSupported` says yes to: `audio/mp4` (AAC; Safari 14.3+, Chrome 126+ —
  so every phone that can record can also play it), else `audio/webm;codecs=opus` (older Chrome, Android), else `audio/ogg;codecs=opus` (Firefox), at 48 kbit/s
  (two minutes ≈ 0.7 MB). Playing is asked of the device (`canPlayType`), no transcoding on the phone:

  | Records \ plays on | iPhone Safari | Android Chrome | Desktop Chrome / Edge | Desktop Safari | Firefox |
  | --- | --- | --- | --- | --- | --- |
  | `audio/mp4` (Safari, Chrome ≥ 126) | yes | yes | yes | yes | yes (recent) |
  | `audio/webm` (older Chrome / Android) | no (a play button is not offered) | yes | yes | yes (14.1+) | yes |
  | `audio/ogg` (Firefox) | no | yes | yes | no | yes |

  A recording the device cannot play shows the bubble with the button off and "Diese Sprachnachricht kann dein Gerät nicht abspielen." (`chat.voiceUnplayable`).
  The only mixes that hit it: a webm/ogg from an old Android Chrome or a Firefox to an iPhone. Not testable in CI's WebKit, tried by hand on a phone.
- **Behind it.** Deleting works as for photos: a message, a conversation or an account that goes puts its object in the sweep's queue; one nobody sent goes after a day.
  Her account deleted: the object is removed by the app before `delete_my_account()` (`my_chat_media()` lists it), the message stays as "Sprachnachricht entfernt".
  Inbox ("Sprachnachricht" as the last line), push ("Ida hat dir eine Sprachnachricht geschickt."; a book card: "Mira hat ihren Lesestand geteilt." / "… ein Buch beendet." / "… eine Stelle geteilt.", see Lesestand teilen), `export_my_data` (kind `voice` with path, `duration_ms`, `peaks`; never the audio).
- **Errors** (`translateVoiceError`, falling back to `translateChatError`): "Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal." ·
  "Die Sprachnachricht ist nicht angekommen. Bitte versuch es noch einmal." · "Dieses Aufnahmeformat können wir nicht verschicken." · "Die Aufnahme ist zu groß."
- Tests: pgTAP `supabase/tests/chat_voice_test.sql`; Vitest `tests/chat-voice-rules.test.ts` (types, limits, waveform, clock, mic errors, row → message, inbox) and
  `tests/chat-voice.test.ts` (upload, `send_voice`, the other member, a stranger); `e2e/chat-voice.spec.ts` (WebKit: a seeded message arrives, plays, takes ❤️ and a
  long-press reaction, inbox line; a webm on a device that cannot play it) and `e2e/chat-voice-record.spec.ts` (project `voice-record`, Chromium on a Pixel 7 profile
  with `--use-fake-device-for-media-stream`: record, ✕, too short, send, the other side, denied microphone, auto-stop at 2:00 with the page clock run ahead, offline send and retry).
  WebKit cannot fake a microphone, which is why recording has its own project; both ran in `pnpm e2e`. Recording on a real iPhone is a manual check.
- with the host: the "Gastgeberin" label next to her name in the head (the profile button's label "… , Gastgeberin").
  A conversation she opened without a connection starts with the system line "Die Gastgeberin hat dieses Gespräch
  begonnen." (`SYSTEM_TEXTS.host_opened`) and is written in like any other (M5). Bubbles carry no sender line in a
  1:1 chat, so there is no label in them
IDs: `chat.screen` (`data-status` = `loading` | `ready` | `unavailable` | `error`; `data-keyboard` while the keyboard
is up), `chat.head`, `chat.back`, `chat.menu`, `chat.profile`, `chat.name` (both on the head while it is loaded,
else in the bar), `chat.stage`, `chat.stageSkeleton` (the head's placeholder), `chat.stageMeta`, `chat.bond`, `chat.offline`, `chat.list`, `chat.loading`,
`chat.unavailable`, `chat.toInbox`, `chat.loadError`, `chat.reload`, `chat.thread`, `chat.older`, `chat.olderRetry`,
`chat.day`, `chat.system`, `chat.message` (`data-mine`, `data-delivery` = `sent` | `sending` | `failed`, `data-kind`,
`data-key` = client id, `data-departed`), `chat.departedName`, `chat.bubble`, `chat.time`, `chat.sending`,
`chat.read`, `chat.retry`, `chat.failed`, `chat.record`, `chat.recorder`, `chat.recordingStatus`, `chat.voiceCancel`, `chat.voiceSend`, `chat.voiceTimer`, `chat.voiceLevels`, `chat.voice`, `chat.voicePlay`, `chat.voiceWave`, `chat.voiceTime`, `chat.voiceUnplayable`, `chat.voiceFailed`, `chat.react` (the „Reagieren“ button, `aria-expanded`), `chat.reactions` (the
pill, `data-emoji` = its emoji in order), `chat.reactionBar`, `chat.reactionPick` (`data-emoji`, `aria-pressed`),
`chat.reactionCopy`, `chat.copied`, `chat.reactionCatcher`, `chat.heartPop` (the double tap's heart), `chat.actions` (`data-folded` while the field has the keyboard), `chat.floor`, `chat.composer`, `chat.input`, `chat.send`, `chat.sharePhone`,
`chat.readOnly`, `chat.phoneGone`; `chat.profile` carries `data-departed` when she left;
photos and GIFs: `chat.rail` (`.status`, `.photo`, `.gif`, `.spoiler`), `chat.shareBook`, `chat.sharePhone`,
`buddy.quoteChip`, `chat.photoInput`, `chat.mediaError`, `chat.media` (`data-media-kind` = `image` | `gif`,
`data-loaded`), `chat.mediaImage`, `chat.mediaRemoved`, `chat.viewer`, `chat.viewerImage`, `chat.viewerClose`,
`chat.gifPicker` (the panel), `chat.gifPicker.close`, `chat.gifSearch`, `chat.gifFeeds`, `chat.gifFeed` (`data-feed`
= `booktok` | `lesen` | `buecher` | `trending`, `aria-checked`), `chat.gifHeading`,
`chat.gifResults` (`data-status`), `chat.gif` (`data-gif-id`), `chat.gifMore`, `chat.gifNone`, `chat.gifError`,
`chat.gifRetry`, `chat.gifHint`, `chat.gifAttribution`, `chat.klipyMark`
Flow: `web/e2e/chat.spec.ts` (two members in two browser contexts, three journeys: live send and read, a reaction and a double tap put, matched
and taken back live; a lost answer, a failing server and
the retry, offline; a shared number), `web/e2e/chat-media.spec.ts` (a photo and a GIF on both sides, EXIF gone, full
screen, the inbox line), the sweep: `supabase/tests/chat_media_sweep_test.sql`, `web/tests/chat-media-sweep.test.ts`, `web/e2e/settings.spec.ts` (a member who left); two tabs of one member queueing offline:
`web/tests/queue-ownership.test.ts`; a conversation that is not hers, the refusal sentences:
`web/tests/chat.test.ts`, `web/tests/chat-rules.test.ts`; reactions: `web/tests/chat.test.ts`,
`web/tests/realtime.test.ts`, `supabase/tests/message_reactions_test.sql`;
helpers `web/tests/chat-timeline.test.ts`, `web/tests/chat-media.test.ts`, `web/tests/klipy.test.ts` (recorded KLIPY answers, server-side function path, `supabase/tests/klipy_gifs_test.sql`), `web/tests/klipy-shared-parity.test.ts` (the function's `_shared/klipy.ts` copy equal to the chat layer), `web/tests/components/chat-composer-rail.test.ts` (the rail and palette in all four chat kinds), Deno tests in `supabase/functions/klipy-gif/handler_test.ts`,
a picture whose URL ran out and is signed again: `web/tests/media-url.test.ts` (the rule both stores ask)
- [x] Web  - [ ] iOS  - [ ] Android

### Nummer teilen  (web: `components/chat/ChatPhoneSheet.vue`, `ChatPhoneCard.vue`, `stores/chat.ts`, `data/chat.ts`)
Purpose: in one chat, she deliberately shares her phone number, once, as a card (#17, spec 4.4). Never on the profile,
the map, the sheet, the inbox; never shown automatically.
States (the sheet's content, `data-step`): loading (her stored number is asked for once a session) · enter · confirm · error
Actions → result:
- "Nummer teilen" in the composer → a bottom sheet (`UiSheet`: grabber, the title row with "Abbrechen" at the left and
  the step's title in the middle, the scrim over the chat, the safe area under it; it rises over `sheet`, leaves over
  `sheetExit`).
- The field has the keyboard as soon as the sheet shows it: her stored number is asked for when the chat opens
  (once a session), so the sheet opens straight on its step, and the field (`data-autofocus`) is focused within the
  tap that opened the sheet (iOS raises the keyboard only then); "Andere Nummer" focuses it within its tap too. Only
  when her number was not known yet at the tap does the field get the focus when it comes (the keyboard on a desktop
  and Android; iOS waits for a tap on the field).
- No number stored → **enter**: title "Deine Telefonnummer", "Sie steht nirgends in deinem Profil. Du teilst sie nur in
  den Chats, in denen du es willst.", the field "Telefonnummer" (`type=tel`, `autocomplete=tel`; hint "Mit Vorwahl,
  z. B. 0151 23456789" under it, the error in its place while there is one), "Weiter" (primary, disabled while it is stored). Empty → "Gib deine
  Nummer ein." under the field. "Weiter" stores it privately (`setPhone`; the database normalises: `0151 2345 6789` →
  `+4915123456789`, a leading 0 is German, `0043…`/`+43 …` kept) → confirm. Refused → the sentence under the field.
- Number stored → **confirm** straight away: title "Nummer teilen?", the number written out (`formatPhone`,
  `+49 151 2345 6789`) in mono `title`, "Deine Nummer wird nur in diesem Chat geteilt.", "Nummer teilen" (primary)
  and "Andere Nummer" (plain → enter, prefilled).
- "Nummer teilen" → the sheet closes, the card appears at once on my side (sending like a message, `share_phone` with a
  `clientId` through the same queue) and reaches her live. What is shared is the number as it is at that moment (a
  snapshot); changing it later shares the new one next time and leaves the old card.
- Swipe down, the scrim, Esc, the system Back, "Abbrechen" → closes; nothing is shared.
Card (docs/DESIGN.md §6, the one card in the thread): a raised paper card like hers in the thread (`surfaceRaised`,
`edge` hairline, `shadowRaised`, radius `lg`, `md` padding; no small corner), centred: a 44 `fill` circle with the phone icon, "Deine Nummer" (mine) / "Telefonnummer" (hers) in `caption`/`inkMuted`, the
number in `body` semibold with tabular figures (selectable), a hairline, then two tertiary actions (`body` medium, `accent`) with icons:
"Kopieren" (the E.164 form to the clipboard; "Kopiert" with a check for 2 s; failing: "Kopieren hat nicht geklappt.
Halte die Nummer gedrückt, um sie zu markieren.") and "Anrufen" (`tel:+49…`). In the inbox list it reads "Telefonnummer
geteilt", never the number.
Edge cases (exact copy): "Das sieht nicht nach einer Telefonnummer aus. Bitte gib sie mit Vorwahl ein, z. B. 0151
23456789." · "Gib zuerst deine Telefonnummer ein, dann kannst du sie teilen." (a share without a stored number; the sheet
asks first, so only on a race) · loading her number fails → the sentence in a banner (the title row's "Abbrechen" closes) · offline: the
card waits in the queue like a message.
IDs: `chat.phoneSheet` (the panel; `data-step` on its content), `chat.phoneSheet.cancel`, `chat.phoneSheet.sheetTitle`,
`chat.phoneInput`, `chat.phoneError`, `chat.phoneNext`, `chat.phoneConfirmNumber`,
`chat.phoneConfirmText`, `chat.phoneShare`, `chat.phoneChange`, `chat.phoneCard`,
`chat.phoneNumber`, `chat.phoneCopy`, `chat.phoneCopyFailed`, `chat.phoneCall`
Flow: `web/e2e/chat.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Lesestand teilen  (web: `components/chat/ChatBookSheet.vue`, `ChatBookCard.vue`, `components/book/*`, `stores/chat.ts` → `sendBook`, `data/bookMoment.ts`, `data/chat.ts` → `sendBook`, `keepCover`, `copy/chat.ts` → `bookSheet`; server: `message_book_valid`, `send_book`, `supabase/migrations/20270504120000_message_book.sql`)
Purpose: in any chat she may write into (1:1 and groups, D10) she shares one book at a moment as a card: „Lese gerade“, „Gerade beendet“ or a
passage („Stelle“). „Lese ich als Nächstes“ and „Wer liest mit?“ stay in the Feed. Docs/plans/groups.md, „The book card“; mock g7 in `docs/design-sketches/groups.html`.
States (the sheet): a fresh draft each time it opens (reading, no book yet) · book picked · sending (the action disabled while the cover is kept) · refused.
Actions → result:
- The chip „Lesestand“ (`chat.shareBook`, book icon, label „Lesestand teilen“) in the composer's chips (after „Foto“ and „GIF“: the base's
  `actions` slot comes last) → a bottom sheet „Lesestand teilen“ (`UiSheet`, „Abbrechen“ / „Senden“).
- The book: „Buch suchen“ (the Feed's `BookSearchPalette`: Open Library, ISBN) → a row with „Ändern“. (A buddy read's group prefills it: G12.)
- „Was möchtest du teilen?“: three pills, `reading` („Lese gerade“: „Auf Seite“ and „von“, hint about the bar), `finished` („Gerade beendet“: five stars,
  „Dein Urteil in einem Satz“ ≤ 140), `quote` („Stelle“: the passage ≤ 400 with a counter, „Seite der Stelle“). The Feed's `BookFields`, props only.
- „Deine Worte (optional)“ (≤ 2000, the card's body) and „Der Lesestand lässt sich nach dem Senden nicht mehr ändern.“
- „Senden“ → the cover of a picked book is kept by our server first (Edge Function `books`, `{store}`, 6 s at most, else the card has none, as for a Feed
  post), then the sheet closes and the card shows at once on her side (queued like a message: `send_book`, same `clientId`, retry, order, 30 a minute).
  Disabled while the draft has a problem (no book, a page past the end, a passage of 0 or over 400 characters).
- A tap on the book in a card opens the profile's book sheet (cover, „In <App> öffnen“; a card has no Klappentext); a tap on a passage does the same (no large view in the chat).
- Answering a card is answering a message; a reaction is the same six. The quote of a card reads like the list's preview.
Card (the bubble's `body` slot, `wide`): a raised paper card like the phone card (hers and mine alike): the Feed's reading card, finished card or passage panel
(`BookReadingCard` with the `md` cover, `BookQuotePanel`; `flush`), her words under it (`chat.bookWords`), the quote of an answer on top.
Chat list and quote: „Lesestand: Middlemarch, S. 120“ · „Beendet: Middlemarch ★★★★☆“ · „Stelle: Middlemarch“ (`bookPreview`; a row without its card: „Lesestand“; in
a group the first name goes in front: „Mira: Lesestand: …“, G2's list). Push (1:1; a group's is G5, the group's name as the title, `group_message` with the same words): „Mira hat ihren Lesestand geteilt.“ / „… ein Buch beendet.“ / „… eine Stelle geteilt.“
(`push_events.media` = `book_reading` | `book_finished` | `book_quote`; never the book or her words). Export: her book messages with the payload (`book`).
Edge cases (exact copy): „Dieser Lesestand konnte nicht gesendet werden. Bitte prüf die Angaben.“ (`message_book_invalid`) · „Eine Nachricht darf höchstens 2000 Zeichen lang sein.“ ·
„Dieses Gespräch ist gerade nicht verfügbar.“ · the Feed's problems under the fields (`copy.feedBook.composer.problems`) · a card of a member who deleted her account stays, signed „Gelöschtes Mitglied“.
IDs: `chat.shareBook`, `chat.bookSheet` (+ `.cancel`, `.action`), `chat.composerBook`, `chat.composerBookSearch`, `chat.composerBookRow`, `chat.composerBookChange`,
`chat.bookStatus.reading|finished|quote`, `chat.fieldsReading`, `chat.bookPage`, `chat.bookPageCount`, `chat.fieldsFinished`, `chat.bookStar.1…5`, `chat.bookVerdictInput`, `chat.fieldsQuote`,
`chat.bookQuoteInput`, `chat.bookQuotePage`, `chat.bookProblem`, `chat.bookNote`, `chat.bookWordsInput`, `chat.bookFailed`; the card: `chat.bookCard` (`data-status`), `chat.bookPost`, `chat.book`,
`chat.bookStatus`, `chat.bookTitle`, `chat.bookProgress`, `chat.bookStars`, `chat.bookVerdict`, `chat.quote`, `chat.quoteText`, `chat.bookWords`. The Feed's pieces keep `feed.*`.
Tests: `supabase/tests/message_book_test.sql` (every shape per status, cover path, 1:1 and group, export, push kind), `web/tests/book-moment.test.ts` (pure), `web/tests/chat-book.test.ts` (the data layer and the store's job),
`web/tests/components/book-card.test.ts`, `book-fields.test.ts` (the three cards in the bubble, the fields), `web/tests/feed-book.test.ts`, `feed-book-pure.test.ts`, `push-payload.test.ts`
### Gruppe  (web: `app/pages/friends/[id].vue` (the same route as a 1:1) mounting `components/chat/ChatPage.vue`, `components/chat/ChatGroupHead.vue`, `ChatSystemLine.vue`, `ChatGroupInfo.vue`, `components/inbox/InboxGroupRow.vue`, `InboxGroupFace.vue`, `stores/chat.ts`, `stores/inbox.ts`, `stores/communities.ts`, `data/groups.ts`, `data/communities.ts`, `data/groupErrors.ts`, `copy/groups.ts`, `copy/communities.ts`; the logic in the chat layer `@fabkho/chat`; docs/plans/groups.md, G3; docs/plans/chat-list-and-communities.md)
Purpose: a group chat as its own kind of conversation in Friends' „Gruppen“ section and in the chat's own route; the info
(members, leave) and, for admins, making and managing groups by hand (G4, below). Mute, push and the entry from a call are the
following packages (G5, G6). A **community** is a public group (`visibility = 'public'`): the same chat and info with
community wording, up to 200 members, description and public mark, no buddy reads; its discovery, preview, creation and
notification opt-in are in the Communities sections below and in Gruppeninfo.
States: the row (a group beside the 1:1 rows) · the chat (loading · ready · unavailable „Diese Gruppe gibt es nicht mehr.“ · error ·
left: the composer's place says „Du bist nicht mehr in dieser Gruppe.“) · the info sheet (loading · content · error)
Friends' row (`InboxGroupRow`, the shape of a 1:1 row; in the „Gruppen“ section, ordered there by `byPinnedLatest`:
pinned first, then by the last line / `byLatestMessage`):
- The 40 px face slot: the group's own picture (G9, when an admin set one), a call's group's book cover (`UiCover xs`), else (one other member: her face drawn as a 1:1 row's avatar, `lg`, centered: `group.faceSingle`; none left: the title's initials, `group.faceNone`) two members' faces on
  the diagonal (`UiAvatarStack layout="pair"`, the two longest in the group other than her). Decoration: the slot is a button
  (`inbox.conversationAvatar`) named „Gruppeninfo zu Krimi-Runde öffnen“ that opens the info sheet; the title is the link to the chat.
- The line under the title: „Mira: …“ before somebody else's line („Gelöschtes Mitglied: …“ for a member who has gone), „Du: …“
  before hers, a system line as its sentence („Mira hat dich hinzugefügt.“), „Noch keine Nachricht“ for a group nobody wrote in.
- The time, a small bell-off mark for a muted group („stumm“ for a screen reader), the unread dot as in every row, a pin
  mark (`inbox.pinMark`, named „Angeheftet“) when pinned, and for a community the accent globe + „Community“ mark
  (`inbox.publicMark`, aria-label „Öffentliche Community“). The link's name says „Gruppe Krimi-Runde, 3 ungelesen“; the
  database counts a group's unread to 100, so a count of 100 or more reads „99+ ungelesen“. The row is one selectable
  chat in Friends' long-press multi-select (see Friends).
- A muted group counts in its row and never in the tab's dot (`unread_total` of the database; a live line does not add to it either).
- Live: `message.new` moves the row up and counts it (to the cap), worded with the names the store knows (faces and last lines,
  and every group she opens); a sender or a system line's person it has not met reads the list again once instead of guessing.
  `group.changed` (members, name, roles, or she was taken out) reads the list again; her own `message.read` clears the row.
The chat (`/friends/<conversation>`, the same route as a 1:1; the store asks `conversation_info` first and `group_info` when the
database knows no such 1:1, or knows the kind from Friends' row or its cache):
- Head: the group's face (picture, cover or two faces, never her own), the title in the serif (`chat.name`), a mono line „Gruppe · 4
  Mitglieder“ / „Buddy-Read · 6 Mitglieder“ for a call's group, and for a community a globe mark before „Community · n Mitglieder“
  (`chat.stageMeta`, `chat.publicMark`). Top bar: back, the title once the head is scrolled away (opens the info), the info
  button „Gruppeninfo“ (`group.infoButton`) in place of the 1:1's ⋯ (a community's page title is „Community <Titel>“, its
  info button „Community-Info“).
- Names and faces: runs are one member's each (`@fabkho/chat` `sameRun`): the name over the first bubble of somebody else's run
  (`chat.sender`, ink-muted, medium, never coloured; first name), her face (`xs`, `UiBubble` slot `face`) beside the last bubble of a
  run, `author` per message for VoiceOver („Mira: …“). A member who left or was removed keeps her name on her old lines
  (D8: `group_info` answers `former_members`: those who left, whom she may see and who wrote or are named in a line of her
  window; the client takes the first name and the face); one she has a block with (either way), a hidden admin, a banned member
  and a deleted account are not told, and read „Ehemaliges Mitglied“ (a block, hidden, banned) or „Gelöschtes Mitglied“ (deleted).
- No „Gelesen“ (D9). Her cursor goes to the server (`mark_read`) once per new line while the chat is open and visible.
- System lines (`ChatSystemLine`, centred and quiet, `chat.system`) are worded from the ids: „Mira hat die Gruppe erstellt.“ · „Du hast
  die Gruppe erstellt.“ · „Mira hat Lena hinzugefügt.“ / „… hat dich hinzugefügt.“ / „Du hast Lena hinzugefügt.“ · „Lena ist
  dazugekommen.“ · „Lena hat die Gruppe verlassen.“ · „Mira hat Lena entfernt.“ · „… hat die Gruppe umbenannt.“ · „… hat das
  Gruppenbild geändert.“ · „Lena ist jetzt Admin.“ / „nicht mehr Admin.“ · „Der Aufruf im Feed wurde gelöscht. Die Gruppe bleibt.“ ·
  „… hat den Gruppenchat für neue Mitlesende geschlossen.“ / „… wieder geöffnet.“ · a call's group: „… eröffnet: Effi Briest.“
  In a community the visibility words change: „Mira hat die Community erstellt.“ · „Mira hat Lena zur Community hinzugefügt.“ /
  „… hat dich zur Community hinzugefügt.“ · „Lena ist beigetreten.“ · „Lena hat die Community verlassen.“ · „Mira hat Lena aus der
  Community entfernt.“ · „… hat die Community umbenannt.“ · „… hat das Bild der Community geändert.“ (admin lines stay „Lena ist
  jetzt Admin.“). A key this app does not know draws nothing.
- A book card (G7: „Lesestand teilen“, the card in the bubble, `last_book` in the list row) works in a group as in a 1:1.
- Composer: text, Foto (prepared to 1280 px on the long edge, a 1:1's stay at 1600), GIF, voice; no „Nummer teilen“ (D14). Replies,
  reactions (several members may choose the same emoji: the pill counts them), the quote's name is the quoted member's.
- The send queue is the 1:1's (`@fabkho/chat` `queue.ts`): optimistic, in order, retried, once per `client_id`.
- A member taken out while the chat is open (`group.changed`, then `group_info` refuses): what is on screen stays to read, the
  composer turns into the notice, nothing more goes out.
Info sheet (`UiSheet` „Gruppe“ / „Community-Info“, `group.info`; the full sheet is „Gruppeninfo“ below, admins manage it, see „Neue Gruppe and management“): the face, the title and the mono line; for a call's group the book
(`group.book`); for a community its public mark and description (`group.publicMark`, `group.description`), no buddy-read section;
one row per member she may see („Admin“, „Du“; a tap opens her member sheet, `group.member`); the footnote for members
„Nur Admins ändern Name und Bild, fügen Mitglieder hinzu und kümmern sich um die Buddy-Reads.“ (community: „Nur Admins ändern
Name und Bild und fügen Mitglieder hinzu. Buddy-Reads gibt es in einer Community nicht.“); „Gruppe verlassen“ / „Community
verlassen“ (`group.leave`, `tone="danger"`) → `UiConfirm` „Gruppe verlassen?“ / „Du siehst die Gruppe danach nicht mehr. Die
anderen sehen, dass du gegangen bist.“ / „Verlassen“ (community: „Community verlassen?“ / „Du siehst die Community danach
nicht mehr. Die anderen sehen, dass du gegangen bist.“) (`group.leaveConfirm`); the group/community leaves her list, she is
taken up to Friends. The full info sheet with the notification opt-in is Gruppeninfo.
Errors (German, `data/groupErrors.ts` and `copy/communities.ts`): „Diese Gruppe gibt es nicht mehr.“ · „Das dürfen nur Admins.“ ·
„Wähle mindestens zwei aus.“ · „Gib der Gruppe einen Namen mit höchstens 60 Zeichen.“ · „Eine Gruppe hat höchstens 30 Mitglieder.“ ·
„Dieses Mitglied kannst du gerade nicht hinzufügen.“ (the add picker offers only `addable_members()`; the old „… nur Mitglieder, mit
denen du verbunden bist.“ is gone) · „Diese Gruppe ist voll.“ · „Du hast heute schon viele Gruppen erstellt. Versuch es morgen
wieder.“ · „Die Gruppe braucht mindestens einen Admin.“ · „Deine Nummer teilst du nur in Chats zu zweit.“ · „Das darf nur, wer den
Aufruf gepostet hat.“ A community adds: „Eine Community hat höchstens 200 Mitglieder.“ / „Diese Community ist voll.“ · „Du hast
heute schon drei Communities erstellt. Versuch es morgen wieder.“ · „Du bist heute schon zu vielen Communities beigetreten.
Versuch es morgen wieder.“ · „Du wurdest aus dieser Community entfernt. Ein Admin muss dich erneut hinzufügen.“ · „Gib der
Community einen Titel mit höchstens 60 Zeichen.“ · „Gib eine Beschreibung mit 1 bis 200 Zeichen an.“ · „Diese Community gibt es
nicht mehr.“ · „Das ist in einer Community nicht möglich.“ · „Eine Gruppe kannst du nicht ausblenden. Verlass sie stattdessen.“
IDs: `inbox.conversation` (`data-kind="group"`, `data-muted`), `inbox.conversationAvatar`, `inbox.conversationLink`, `inbox.muted`,
`inbox.pinMark`, `inbox.publicMark`, `group.face` / `group.facePhoto` / `group.faceCover` / `group.facePair` / `group.faceSingle` / `group.faceNone`, `group.head`, `chat.publicMark`, `group.infoButton`, `group.info`, `group.infoBody`,
`group.title`, `group.meta`, `group.description`, `group.publicMark`, `group.book`, `group.membersHeading`, `group.member`, `group.footnote`, `group.leave`, `group.leaveConfirm`
Flow: none of its own (the journey „create a group, send in it, it arrives live“ is G4's one e2e); the 1:1 flows run unchanged
(`web/e2e/chat.spec.ts`, `inbox.spec.ts`, `chat-media.spec.ts`, `chat-voice.spec.ts`, `safety.spec.ts`). Rules: `web/tests/groups-data.test.ts`
(mappers, previews, system lines, order, events, error keys), `chat-groups.test.ts` (the calls against the stack, the layer's adapter),
`chat-store-groups.test.ts`, `inbox-store-groups.test.ts` (the stores, live), pgTAP `supabase/tests/chat_groups_authors_test.sql` (former members, the stand-in when members are deleted together), `tests/components/group-row.test.ts`, `group-chat.test.ts`
(components), the layer: `chat-layer.test.ts` (the guard), `chat-layer-thread.test.ts`, `chat-layer-queue*.test.ts`; screenshots (made locally, not committed):
`web/scripts/groups-shots.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Gruppeninfo  (web: `components/chat/ChatGroupInfo.vue`, `components/chat/ChatGroupMute.vue`, `components/photo/PhotoCrop.vue` (over the base's `UiImageCrop`), `stores/chat.ts` (`setGroupPhoto`, `removeGroupPhoto`, `setGroupMute`, `renameGroup`, `setGroupAdmin`, `removeGroupMember`), `stores/communities.ts` (`setNotify`), `data/groupPhoto.ts`, `data/communities.ts`, `utils/groupMute.ts`, `copy/groups.ts`, `copy/communities.ts`; docs/plans/groups.md, G4, G5, G9; docs/plans/chat-list-and-communities.md, C1–C3, mock g4–g5, C3)
Purpose: who is in the group and what she may change. Read-only for a member except her own leave, the mute, the community notification opt-in and the buddy reads she may see; admins change the picture, the name and the members (D5: several admins are normal, the last one stays). The same sheet serves a community: title „Community-Info“, description, public mark, a notifications switch (opt-in, default off for added/joined members, on for the creator), picker up to 200 members, no buddy reads.
Rows, top to bottom:
- The head: the group's face (the picture, else the call's cover, else two faces: `group.face`, `group.facePhoto` / `group.faceCover` / `group.facePair`), the title (`group.title`), the mono line „Gruppe · 4 Mitglieder“ or „Buddy-Read · 6 Mitglieder“ (`group.meta`). For a call's group the book row (`group.book`, „Buch“). For a community: the globe mark (`group.publicMark`, „Öffentlich“), the description under the title (`group.description`, 1–200 characters), the mono line „Community · n Mitglieder“.
- Buddy-Reads (`group.buddy`, private groups only, when there are any or she is admin): the active ones with her chapter and the news (`group.buddyRow`), „Abgeschlossen“ (`group.buddyFinished`), „Frühere Buddy-Reads“ (`group.buddyArchived`); for admins „Neuer Buddy-Read“ (`group.buddyNew`), and at three active reads „Höchstens drei Buddy-Reads gleichzeitig in einer Gruppe.“ (`group.buddyFull`). See Buddy-Reads. A community hides the section, does not read the buddy list and starts no read (the database refuses with „Das ist in einer Community nicht möglich.“).
- The picture at the top is a button for an admin (`group.picture`, „Gruppenbild ändern“ / community „Community-Bild wählen“ in the crop, 44 px) that opens the same chooser as the row below; for a member it is no button. (Profil bearbeiten: her avatar `profileEdit.avatar` already opens her photo flow.)
- The picture (G9; admins only, `group.photo`, „Gruppenbild“ → „Bild wählen“ / „Bild ändern“): the file, then `PhotoCrop` (the base's `UiImageCrop`, title „Gruppenbild wählen“, hint „Verschieben und zoomen, bis es passt.“), then the upload; the picture is cut to 1024 px and its 256 px face beside it (the bucket holds both). „Bild entfernen“ (`group.photoRemove`, danger) for a set one; the line „Das Gruppenbild ist geändert.“ for the others; a refusal is `group.actionError`. The others get a system line („… hat das Gruppenbild geändert.“).
- Name (`group.rename`, admins): the value is the name, chevron → the sheet „Name ändern“ with „Sichern“ (`group.renameSheet`, `group.renameField`, `group.renameError`).
- Benachrichtigungen (`group.mute`, every member, D12): the row „Benachrichtigungen“ with its value: „Ton an“, „Immer stumm“, „Stumm bis 18:30“ (today) or „Stumm bis 03.11.“ (later). The sheet „Gruppe stumm schalten“ (`group.muteSheet`) has four native radio choices (`group.mute.<choice>`, legend „Stumm schalten für“): „8 Stunden“, „1 Woche“, „Immer“, „Ton an“; a choice saves at once and closes the sheet; a refusal is `group.muteError`. Note (`group.muteNote`): „Eine stumme Gruppe schickt keine Benachrichtigung und leuchtet nicht im Punkt bei Freunde. Ungelesenes siehst du weiter in der Liste.“ · „Fertig“ closes. A muted group still counts its unread in its row (`inbox.muted`: „stumm“ for a screen reader). **A community keeps two controls apart:** the section „Einstellungen“ (`group.communitySettings`) has a switch row „Benachrichtigungen“ (`group.notify`, `role="switch"`, `aria-checked`; optimistic through `set_group_notify`, refusal puts it back in `group.actionError`) with the note „Schalte Benachrichtigungen ein, wenn du über neue Nachrichten informiert werden möchtest.“ (`group.notifyNote`), and below it the separate mute row „Stumm“ (`group.mute`, sheet „Community stumm schalten“; same four choices and note with „Community“ for „Gruppe“).
- Members (`group.membersHeading`, count in the eyebrow): one row per member she may see (`group.member`, `data-member-id`), with „Admin“ and „Du“; the face opens her member sheet (`group.memberOpen`) for others. Former members who wrote in her window stay named on their old lines, not in this list (`former_members`). For admins a ⋯ on each other member (`group.memberMenu`, „Optionen für Lena“) → the sheet `group.menu`: „Zum Admin machen“ (`group.makeAdmin`, on a member), „Als Admin entfernen“ (`group.removeAdmin`, on an admin; **never while she is the only admin**, and never on herself alone: then there is no ⋯ at all), „Aus der Gruppe entfernen“ (`group.remove`, never on herself) → `UiConfirm` „Lena aus der Gruppe entfernen?“ / „Sie sieht die Gruppe danach nicht mehr. Alle sehen, dass du sie entfernt hast.“ / „Entfernen“ (`group.removeConfirm`).
- „Mitglieder hinzufügen“ (`group.add`, admins; every addable member not in the group/community from `addable_members()`, not only her connections, up to the room left; at 30 / 200 the row is gone and „Diese Gruppe ist voll.“ / „Diese Community ist voll.“ stands under the list, `group.full`). Picker and rules: see Neue Gruppe and Neue Community.
- The footnote for members (`group.footnote`): „Nur Admins ändern Name und Bild, fügen Mitglieder hinzu und kümmern sich um die Buddy-Reads.“ In a community: „Nur Admins ändern Name und Bild und fügen Mitglieder hinzu. Buddy-Reads gibt es in einer Community nicht.“
- „Gruppe verlassen“ / community „Community verlassen“ (`group.leave`, `tone="danger"`) → `UiConfirm` „Gruppe verlassen?“ / „Community verlassen?“ (`group.leaveConfirm`); the row leaves her list and she is taken to Friends.
- States: loading (`group.infoLoading`, placeholders) · content · error (`group.infoError`, the database's sentence). Every change reads the group again, so the sheet shows what the database has.
IDs: `group.info`, `group.infoBody`, `group.infoLoading`, `group.infoError`, `group.publicMark`, `group.description`, `group.photo`, `group.photoRemove`, `group.rename`, `group.renameSheet`, `group.renameField`, `group.renameError`, `group.mute`, `group.muteSheet`, `group.mute.<choice>`, `group.muteNote`, `group.muteError`, `group.communitySettings`, `group.notify`, `group.notifyNote`, `group.membersHeading`, `group.member`, `group.memberOpen`, `group.memberMenu`, `group.menu`, `group.makeAdmin`, `group.removeAdmin`, `group.remove`, `group.removeConfirm`, `group.add`, `group.full`, `group.footnote`, `group.leave`, `group.leaveConfirm`, `group.actionError`
Flow: none of its own (G4's e2e journey covers the group chat and its info). Rules: `web/tests/group-mute.test.ts` (the mute values and the sheet), `group-photo.test.ts` (the upload path, the face), `group-manage.test.ts` and `group-manage-store.test.ts` (the admin entries, the last admin, the calls against the stack), `tests/components/group-chat.test.ts`, `web/tests/components/group-mute.test.ts`, `web/tests/components/community-info.test.ts` (community wording, description, notify switch, no buddy reads, cap 200, separate mute, leave ask); pgTAP `chat_group_photos_test.sql` (member reads, admin writes, the trash), `chat_groups_push_test.sql` (the mute), `communities_test.sql`; screenshots (made locally, not committed): `web/scripts/groups-shots.spec.ts`, `groups-g4-shots.spec.ts`.
- [x] Web  - [ ] iOS  - [ ] Android

### Neue Gruppe and management  (web: `components/group/GroupNewSheet.vue`, `GroupMemberPicker.vue`, `components/chat/ChatGroupInfo.vue`, `stores/groupNew.ts`, `stores/chat.ts` (`renameGroup`, `addGroupMembers`, `removeGroupMember`, `setGroupAdmin`), `data/groupManage.ts`, `data/groups.ts` (`create`, `rename`, `addMembers`, `removeMember`), `copy/groups.ts`; docs/plans/groups.md, G4, mock g3–g5)
Purpose: a member makes a group by hand and an admin manages it. Everybody she picks is in at once (D3 relaxed: any addable
visible member from `addable_members()`, not only her connections), 2–29 others (D13 still holds for a hand-made private
group, D4), her name is the group's first admin; several admins are normal and the last one stays (D5).
States: Friends' „Neue Gruppe“ button · step 1 „Wer ist dabei?“ (nobody addable: „Es gibt gerade niemanden, den du hinzufügen kannst.“ · loading/retry · list · fewer than two: „Weiter“ waits) · step 2 „Name und Bild“ (refusal as a banner, busy, retry) · the new chat.
- Entry: the Friends heading row carries the round plus „Neue Gruppe“ (`inbox.newGroup`) beside the Communities globe; it is no longer in a „Gespräche“ heading.
- One `UiSheet` (`groupNew`), two steps. Step 1: the heading takes the focus; the faces of the chosen as one image (`UiAvatarStack`, named
  „Ausgewählt: Berit, Clara“); `GroupMemberPicker`, a thin wrapper over the base's `UiCheckList` (a `<fieldset>`, a filter field „Filtern“ that
  ignores case and accents, native checkbox rows with her face and name, 44 px, the count line as a polite live region: „2 von 29 ausgewählt“
  and „Wähle mindestens 2 aus.“ while fewer than two; at 29 the rest are disabled). The list is read once when the sheet opens
  from `addable_members()` — every complete, visible, non-banned, non-hidden member she may add (not only her connections);
  the host's row and deleted accounts are left out, and the city the mock shows is not in those rows and is left out. Loading,
  a failed read with retry and an empty list have their own sentences (`groupNew.none`). The sheet's action is „Weiter“
  (disabled until two).
- Step 2: „Zurück“ where Cancel stands (the base's `UiSheet` `back`, v0.8.0: its own left word, `groupNew.back`, instead of „Abbrechen“, which would drop the choice; the choice and the name stay),
  heading „Name und Bild“ (takes the focus), the field „Name der Gruppe“ (60, counter, „z. B. Krimi-Runde“), the note „Alle, die du wählst, sind
  sofort in der Gruppe und können sie jederzeit verlassen.“; the picture is G9's. The action is „Erstellen“ (disabled until the name is
  1–60 characters): `create_group(title, members, client_id)`; the `client_id` is made once per opening, so a retry after a lost answer finds
  the same group. Then she is in the new chat (`/friends/<id>`); Friends reads the list again. A refusal is the banner `groupNew.error` in
  the database's sentence (`data/groupErrors.ts`).
- Info sheet, admins: the row „Name ändern“ (`group.rename`, value the name → a sheet „Name ändern“ with „Sichern“), a ⋯ on each member's row
  (`group.memberMenu`, „Optionen für Lena“; the face still opens her member sheet) → a sheet with the entries: „Zum Admin machen“ (on a member),
  „Als Admin entfernen“ (on an admin, **never while she is the only admin**: on herself alone there is no ⋯ at all), „Aus der Gruppe entfernen“
  (never on herself) → `UiConfirm` „Lena aus der Gruppe entfernen?“ / „Sie sieht die Gruppe danach nicht mehr. Alle sehen, dass du sie entfernt
  hast.“ / „Entfernen“; the last row „Mitglieder hinzufügen“ (`group.add`; every addable member not in it (not only her connections), 1 up to the room left; at 30
  members the row is gone and „Diese Gruppe ist voll.“ stands under the list). Each call reads the group again, so the sheet shows what the database
  has; the others get the system line and `group.changed`. A refusal is the banner `group.actionError` (or the sheet's own).
- Members see no entry and no ⋯, only the footnote „Nur Admins ändern Name und Bild, fügen Mitglieder hinzu und kümmern sich um die Buddy-Reads.“
IDs: `inbox.newGroup`, `groupNew` (`.cancel`, `.action`), `groupNew.who`, `groupNew.nameStep`, `groupNew.heading`, `groupNew.picker` (`.filter`, `.count`,
`.option.<id>`, `.chosen`), `groupNew.none`, `groupNew.back`, `groupNew.title`, `groupNew.counter`, `groupNew.error`; `group.rename`, `group.renameSheet`,
`group.renameField`, `group.renameError`, `group.memberMenu`, `group.memberOpen`, `group.menu`, `group.makeAdmin`, `group.removeAdmin`, `group.remove`,
`group.removeConfirm`, `group.add`, `group.addSheet`, `group.addPicker`, `group.addNone`, `group.addError`, `group.full`, `group.actionError`
Flow: `web/e2e/chat.spec.ts`, „a group made by hand“: Ida makes a group with Berit and Clara and writes; Berit sees it arrive live in her list and
in the chat and answers; Ida sees Berit's name over it. Rules: `web/tests/group-manage.test.ts` (the picker's list, the admin entries per row, the
last admin), `group-manage-store.test.ts` (the create flow and the management calls against the stack), `tests/components/group-picker.test.ts` (the
wrapper over the real `UiCheckList`), pgTAP `chat_groups_*`; screenshots (made locally, not committed): `web/scripts/groups-g4-shots.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android


### Communities (discovery)  (web: `app/pages/communities/index.vue`, `components/communities/CommunityRow.vue`, `CommunityNewSheet.vue`, `stores/communities.ts`, `stores/communityNew.ts`, `data/communities.ts`, `copy/communities.ts`, `components/inbox/InboxGroupFace.vue`; server: `communities()`; docs/plans/chat-list-and-communities.md, C1/C2/C4, mock C1/C5)
Purpose: find and join public communities and create one. Opened from the globe in the Friends heading (`inbox.communities`), route `/communities`, inside the shell gate (locked until her profile is complete), no tab or segment. Back goes to Friends.
States: loading (skeleton rows) · error (banner + „Erneut laden“) · empty („Noch keine Communities“ / „Sobald jemand eine Community eröffnet, findest du sie hier.“) · content · search with no hit („Keine Community gefunden“).
Layout: a pushed screen with the top bar title „Communities“ and back „Zurück zu Friends“; then a pill search field (placeholder „Community suchen“, clear button), a full-width primary button „Neue Community“ (`communities.create`, opens the create sheet), then two sections: „Deine Communities“ (joined rows first, `communities.joined`) and „Entdecken“ (the others, `communities.discover`), in the store's order (joined first, then recent activity, then newest). Search is local over title and description, folded case/accent-insensitively.
Row (`communities.row`, `data-conversation-id`, `data-joined`): the face (picture or title initials, `InboxGroupFace`), the title with the accent globe mark (`communities.rowPublicMark`, „Öffentlich“), a one-line description snippet when there is one, the member count („1 Mitglied“ / „n Mitglieder“), and the state „Dabei“ for a joined community or „Offen“ for another. A tap on a joined row opens the chat `/friends/<id>`; on an unjoined row the public preview `/communities/<id>`. The name says „Community <Titel> öffnen“.
Live: read on open, on returning to the foreground/focus and on `group.changed`/`resync`; quiet while rows are already shown. Create is in „Neue Community“ below.
IDs: `communities`, `communities.back`, `communities.searchField`, `communities.search`, `communities.searchClear`, `communities.create`, `communities.loading`, `communities.error`, `communities.retry`, `communities.empty`, `communities.searchNone`, `communities.joined`, `communities.discover`, `communities.row`, `communities.rowPublicMark`, `communities.rowTitle`, `communities.rowDescription`, `communities.rowCount`, `communities.rowState`
Flow: none of its own. Rules: `web/tests/components/communities-screens.test.ts` (order, marks, search, joined → chat / unjoined → preview, loading/error/retry, gate, back), `web/tests/communities-store.test.ts`; pgTAP `communities_test.sql` (discovery order, visibility, blocks stay listed).
- [x] Web  - [ ] iOS  - [ ] Android

### Community preview  (web: `app/pages/communities/[id].vue`, `components/communities/CommunityPreview.vue`, `stores/communities.ts`, `data/communities.ts`, `copy/communities.ts`; server: `community_public()`, `join_community()`; docs/plans/chat-list-and-communities.md, C2/C4, mock C2)
Purpose: the public face of a community for a complete member who is not in it, and the one-tap join. Address `/communities/<id>`; a member who lands there is sent on to `/friends/<id>` at once. Back leads to discovery.
States: loading · ready · error with retry · missing („Diese Community gibt es nicht mehr.“ + „Zu den Communities“).
Content: the face (picture or initials), the globe + „Öffentlich“ mark, the title (serif), the description, the member count, and the primary button „Beitreten“ (`communityPreview.join`; busy „Wird beigetreten …“). No roster, no messages, no chat media. A refusal keeps the preview and shows its sentence in a banner (`communityPreview.joinError`), e.g. the 200-member cap „Eine Community hat höchstens 200 Mitglieder.“ or „Du wurdest aus dieser Community entfernt. Ein Admin muss dich erneut hinzufügen.“ Join is optimistic in the store and opens `/friends/<id>` on success.
IDs: `communityPreview`, `communityPreview.back`, `communityPreview.loading`, `communityPreview.error`, `communityPreview.retry`, `communityPreview.missing`, `communityPreview.toCommunities`, `communityPreview.title`, `communityPreview.description`, `communityPreview.memberCount`, `communityPreview.publicMark`, `communityPreview.join`, `communityPreview.joinError`
Flow: none. Rules: `web/tests/components/communities-screens.test.ts` (preview content, join success and cap refusal, joined redirect, loading/error/missing), `web/tests/communities-store.test.ts`; pgTAP `communities_test.sql` (preview, join, cap, removed, photo signing).
- [x] Web  - [ ] iOS  - [ ] Android

### Neue Community  (web: `components/communities/CommunityNewSheet.vue`, `stores/communityNew.ts`, `data/communities.ts` (`createCommunity`, `descriptionValid`), `data/groups.ts` (`addableMembers`, `setPhoto`), `data/groupManage.ts`, `copy/communities.ts`; server: `addable_members()`, `create_community()`, `set_group_photo()`; docs/plans/chat-list-and-communities.md, C2, mock C5)
Purpose: any complete member creates a public community (title, required description, optional picture, optional initial members), rate-limited to 3 per rolling 24 h (Orga admins unlimited).
States: closed · open with loading/ready/failed options for the picker · busy · error banner in the sheet · success opens the new chat.
- Entry: „Neue Community“ (`communities.create`) on the discovery screen. One `UiSheet` „Neue Community“ (`communityNew`), no steps.
- Fields: „Titel“ (`communityNew.title`, 1–60 with counter `communityNew.titleCounter`, invalid sentence „Gib der Community einen Titel mit höchstens 60 Zeichen.“), „Beschreibung“ (`communityNew.description`, 1–200 with hint „1 bis 200 Zeichen“ and counter `communityNew.descriptionCounter`, invalid „Gib eine Beschreibung mit 1 bis 200 Zeichen an.“), optional picture (`communityNew.photo`: „Bild wählen“ / „Bild ändern“ / „Bild entfernen“, crop title „Community-Bild wählen“, hint „Verschieben und zoomen, bis es passt.“; uploaded after the community exists), optional initial members section „Mitglieder hinzufügen“ (`communityNew.chosenCount`: „n ausgewählt · Die ausgewählten Personen sind sofort dabei.“) from `addable_members()` up to 199 others, with loading/retry/none sentences.
- Actions: primary „Community erstellen“ (`communityNew.submit`, disabled until title 1–60, description 1–200 and ≤199 picked; busy); plain „Leer starten“ (`communityNew.emptyStart`) clears the picked members and creates with none. `create_community(title, description, members, client_id)` with one client id per opening (a retry after a lost answer meets the same community; a private group's client id is refused). Success closes the sheet, reads the inbox quietly and opens `/friends/<new id>`; a refusal stays in the sheet as `communityNew.error` (e.g. rate limit „Du hast heute schon drei Communities erstellt. Versuch es morgen wieder.“, a blocked/hidden member „Dieses Mitglied kannst du gerade nicht hinzufügen.“). Closing resets the form.
IDs: `communityNew`, `communityNew.body`, `communityNew.title`, `communityNew.titleCounter`, `communityNew.description`, `communityNew.descriptionCounter`, `communityNew.photo`, `communityNew.photoPreview`, `communityNew.photoRemove`, `communityNew.chosenCount`, `communityNew.loading`, `communityNew.retry`, `communityNew.none`, `communityNew.optionsError`, `communityNew.emptyStart`, `communityNew.submit`, `communityNew.error`
Flow: none. Rules: `web/tests/components/communities-create.test.ts` (fields, counters, validation, picture optional, picker states, empty start, create with members, refusal, reset), `web/tests/communities-store.test.ts`, `web/tests/communities-data.test.ts`; pgTAP `communities_test.sql` (create, rate limit, Orga bypass, idempotency, initial members, description 1–200).
- [x] Web  - [ ] iOS  - [ ] Android

### Gruppenchat aus einem Aufruf  (web: `components/feed/FeedBookCall.vue`, `FeedBookChat.vue`, `FeedBookChatMenu.vue`, `FeedBookJoinerList.vue`, `FeedBookHost.vue`, `stores/feed.ts`, `copy/feedBook.ts`, `data/feedBook.ts`, `components/feed/inviteState.ts`; server: `create_buddy_group`, `join_buddy_group`, `dismiss_buddy_group_invite`, `set_book_chat`, `feed_book` / `feed_post`; docs/plans/groups.md, „From a call to a group“, G6, mock g8, g15–g17)
Purpose: the author of a „Wer liest mit?“ call makes its group once somebody is dabei, and the joiners are **invited, not added** (D24): nobody lands in a chat she did not choose. The line under the card (in the call's card and in its sheet) says what she can do next. No button before „Ich bin dabei“.
States, the chat line (`feed.bookChat`) of the card and the sheet:
- Author, nobody dabei yet: „Noch kein Gruppenchat“ and „Erstellen kannst du ihn, sobald jemand dabei ist.“ (`feed.bookChatNone`, `feed.bookChatNote`); no button.
- Author, somebody dabei, no group: „Gruppenchat erstellen“ (`feed.bookChatCreate`) and under it who is invited: „Lena, Sofia und 4 weitere bekommen eine Einladung.“ (`feed.bookChatInvites`). The question first (`feed.createChatAsk`): „Gruppenchat erstellen?“ · „… Wer später „Ich bin dabei“ sagt, wird auch eingeladen.“ · „Erstellen“. She is in as admin, alone; the joiners get their invitation.
- Author, group open: „Gruppenchat öffnen“ (`feed.bookChatOpen`); in „Wer liest mit?“ a small „im Chat“ after each joiner who is in (`feed.joiner`, `feed.joinersList`; nothing marks the others).
- Author's ⋯ (`feed.chatMenu`, the author only): „Keine neuen Mitglieder im Gruppenchat“ (`feed.chatClose`) with „Wer schon drin ist, schreibt weiter.“; closed: „Gruppenchat für Mitlesende öffnen“ (`feed.chatOpen`). Closed, for anybody: „Der Gruppenchat nimmt gerade niemanden neu auf.“ (`feed.bookChatClosed`). The group stays as it is; a system line tells the members.
- A member who joined the read and is invited: „Gruppenchat beitreten“ (`feed.bookChatJoin`): one tap joins and opens nothing else (no prompt).
- A member in the group: „Zum Gruppenchat“ (`feed.bookChatEnter`).
- A member not dabei, or dabei with no group yet: „Wer mitliest, wird in den Gruppenchat eingeladen.“ (`feed.bookChatNote`), or „Noch kein Gruppenchat. Eröffnet Mira einen, wirst du eingeladen.“ (the sheet).
- Leaving the read (`feed.leaveReadAsk`): „Doch nicht dabei?“ · „Du verlässt damit auch den Gruppenchat.“ · „Nicht mehr dabei“. Taking „Ich bin dabei“ back leaves the group; leaving the chat makes her invited again (the button brings her back).
- A late „Ich bin dabei“ while a group is open: the prompt rises at once (see Einladung below). The author's group is always open to her, also when closed.
- Errors (`groupErrors.ts`): „Erstellen kannst du den Gruppenchat, sobald jemand dabei ist.“ · „Zu diesem Aufruf kommt gerade niemand neu in den Gruppenchat.“ · „Du bist nicht mehr in diesem Gruppenchat.“ · „Diese Gruppe ist voll.“
IDs: `feed.bookChat`, `feed.bookChatNone`, `feed.bookChatNote`, `feed.bookChatCreate`, `feed.bookChatInvites`, `feed.createChatAsk`, `feed.bookChatOpen`, `feed.bookChatJoin`, `feed.bookChatEnter`, `feed.bookChatClosed`, `feed.chatMenu`, `feed.chatClose`, `feed.chatOpen`, `feed.joinersList`, `feed.joiner`, `feed.leaveReadAsk`
Flow: none (a chat-only journey is G4's). Rules: `web/tests/feed-book.test.ts` (create, invited, join, dismiss, close and open, a join at the same moment as the creation: one group, invited once), `chat-layer-invite-state.test.ts` (every state, plain Node), `tests/components/feed-book-call.test.ts` (every state above, the prompt, the leave question, „im Chat“, the ⋯); pgTAP `chat_groups_buddy_test.sql` (only the author creates, `call_needs_joiner`, one group and one push per invited joiner, the derived invitation per case, the closed call, the unique key, the author's return); screenshots (made locally): `web/scripts/groups-g6-shots.spec.ts`.
- [x] Web  - [ ] iOS  - [ ] Android

### Einladung zum Gruppenchat  (web: `components/feed/FeedBookCall.vue` (the prompt, `feed.chatPrompt`), `components/inbox/InboxInvitation.vue`, `pages/feed/[id].vue` (`?gruppenchat`), `stores/feed.ts`, `copy/feedBook.ts` → `prompt`, `copy/inbox.ts` → `invitation`, `data/feedBook.ts`; server: `join_buddy_group`, `dismiss_buddy_group_invite`, push `group_invite`; docs/plans/groups.md, „The invitation“, mock g17–g18)
Purpose: a joiner learns that the author opened a group for the read, and decides for herself: „Beitreten“ or „Nicht jetzt“. There is no push to the author for a join or an answer.
- **Push** (`group_invite`, switch „Nachrichten in Gruppen“): title the book's title, body „Mira hat einen Gruppenchat für euer nächstes Buch eröffnet. Magst du beitreten?“; the tap opens `/feed/<post>?gruppenchat`, the call with the prompt. One push per invited joiner, none for a later one.
- **The prompt** (`feed.chatPrompt`, a `UiSheet` dialog; its heading takes the focus; Escape, Back and a swipe mean „Nicht jetzt“): the cover; „Gruppenchat“; „Mira hat einen Gruppenchat für „Effi Briest“ eröffnet. Beitreten?“ (`feed.chatPromptText`); the members „Lena und 2 weitere sind schon drin“ (`feed.chatPromptMembers`; `Lena und Sofia sind schon drin` with two or fewer); „Du liest alles, was bisher geschrieben wurde. Verlassen kannst du die Gruppe jederzeit.“; „Beitreten“ (primary, `feed.chatPromptJoin`: `join_buddy_group`, then the chat opens) and „Nicht jetzt“ (`feed.chatPromptLater`: `dismiss_buddy_group_invite`, the row in Friends and its dot go, the call's button stays). „Einen Moment …“ while it answers.
- The prompt rises right after a late „Ich bin dabei“ (the same sheet, no push), from the push's `?gruppenchat`, and not at all when she is already in: then the chat opens. „Nicht jetzt“ after a late „Ich bin dabei“ leaves the card's button and adds no row in Friends.
- **The row in Friends** (`inbox.invitation`, `InboxInvitation`): see Friends. It lights the dot like a request until she answers.
- Refused: a closed call („Zu diesem Aufruf kommt gerade niemand neu in den Gruppenchat.“), a removed member („Du bist nicht mehr in diesem Gruppenchat.“), a full group („Diese Gruppe ist voll.“, 30 members). An invitation lapses when the author closes the group or the post goes; the group itself stays.
- In the chat the others see „Lena ist dazugekommen.“ when she joins; the group's first line is „Mira hat einen Gruppenchat für euer nächstes Buch eröffnet: Effi Briest.“ (`call_group_created`).
IDs: `feed.chatPrompt`, `feed.chatPromptText`, `feed.chatPromptMembers`, `feed.chatPromptJoin`, `feed.chatPromptLater`, `inbox.invitation`, `inbox.invitationCover`, `inbox.invitationText`, `inbox.invitationJoin`, `inbox.invitationLater`
Flow: none. Rules: `web/tests/components/feed-book-call.test.ts` (the prompt right after a late „Ich bin dabei“, „Nicht jetzt“ leaves the button, the prompt not opened when in), `web/tests/push-payload.test.ts` (the `group_invite` tap), `web/tests/inbox-store-groups.test.ts` (the row, its dismissal); pgTAP `chat_groups_push_test.sql` and `chat_groups_buddy_test.sql`.
- [x] Web  - [ ] iOS  - [ ] Android

### Buddy-Reads  (web: `app/pages/lesen.vue` at `/friends/:id/lesen/:read`, `app/pages/lesen-kapitel.vue` at `/friends/:id/lesen/:read/:position` (the chat page in chapter mode: `components/chat/ChatPage.vue`), `components/buddy/*`, `stores/buddyRead.ts`, `stores/chat.ts`, `data/buddyReads.ts`, `data/chat.ts`, `data/realtime.ts`, `copy/buddyRead.ts`; the logic in the chat layer `@fabkho/chat` (`chapters.ts`, `veil.ts`, `useBuddyRead.ts`); docs/plans/groups.md, G11 and G12, mock g10–g14)
Purpose: one book and its chapters inside a group, nothing that tracks reading. Her marker „Bis Kapitel n“ (sheet „Wie weit bist du?“) is the one thing she records; it opens
the threads up to n, every other chapter is veiled by the app (not the database: a courtesy among readers) until she opens it anyway.
States: the pill (none · one read · several) · the buddy read (loading · ready · error · no chapters) · a chapter's thread (loading · veiled · ready · unavailable)
· the sheets (marker, divide, new, edit, the admins' menu).
- **The pill** (`buddy.pill`, in `UiChatThread`'s `banner` slot under the group chat's top bar): „Buddy-Read · Effi Briest · bis Kapitel 6 · 4 neu“ (a part is
  left out when it has nothing to say); with several active reads „3 Buddy-Reads · 4 neu“, which opens a sheet that lists them (`buddy.pillSheet`). Counts and names
  only, never a comment's words. The group's list is `group_buddy_reads`, kept fresh by `buddy_read.changed` and `chapter.message.new`.
- **The buddy read** (`buddy.screen`): the head (cover, title in the serif, author, the mono line „Buddy-Read · 22 Kapitel · ab 23. Oktober“, „Zum Aufruf“ when she may read
  the call), „Dein Stand“ as a row (→ „Wie weit bist du?“), „Kapitel“ as one `UiRowGroup` of `UiThreadRow`: the number in mono, the title, the faces of who is
  there (the members whose marker stands on it: one image named „Lena und Sofia sind hier“), the count and a „neu“ dot (open rows only); „Das ganze Buch“ last
  („Ende“ in the list), open once she has read the last chapter. A veiled row is a button named „Kapitel 9, 12 Kommentare, verborgen“: its number, count and faces
  only (an eye-off in the title's place), never the title (a renamed one can spoil) nor a dot. A tap on one asks (`UiConfirm` „Kapitel 9 kann dir etwas verraten.“ /
  „Du bist bis Kapitel 6.“ / „Trotzdem öffnen“ / „Lieber nicht“); the choice is remembered on this device (`localStorage`, per member) for that chapter and her
  marker does not move. Without chapters: „Noch keine Kapitel.“ with „Kapitel einteilen“ for admins, „Die Admins teilen sie ein.“ for members.
- **A chapter's thread** (`chat.screen` in chapter mode): the head „Kapitel 7“, its title, the book and „12 Kommentare“; names over runs and faces as in the group; the
  composer with `gifs` and `photoAccept`, **no microphone**, and two chips next to Foto and GIF: „Stelle“ (the book card, `quote` only, the buddy read's book fixed)
  and „Spoiler“ (a toggle, `aria-pressed`, for the next comment or photo, then off again). A spoiler comment of somebody else is `UiBubble` `veiled` („Spoiler · Zum
  Lesen antippen“, a button; its words and photo are not in the accessibility tree until tapped); hers is shown to her. **A photo in a veiled chapter is never signed**, a
  spoiler photo only after the tap (`@fabkho/chat` `mayLoadMedia`): no thumbnail, no egress. A thread opened ahead of her marker ends above the composer with
  „Kapitel 7 gelesen“, which moves her marker on her word only. Archived: read-only (the composer's place says so). Reached by its address (a push, a card) with the
  chapter veiled, the page asks first (`buddy.veiled`). Her reads move her own cursor per chapter (`mark_read` with `p_chapter`), never the chat's.
- **„Wie weit bist du?“** (`buddy.markerSheet`): native radios in one `fieldset` („Noch nicht angefangen“ first, then „Bis Kapitel n“), „Sichern“, the footnote „Die anderen
  sehen nur das Kapitel, nie die Seite.“ The whole book is no choice. A refused marker (out of range) goes back as it was, with the database's sentence.
- **Admins only** (D21; members see none of this, the database refuses it as „Das dürfen nur Admins.“): the ⋯ of the buddy read's top bar → „Kapitel bearbeiten“ (titles, one
  more at the end, one taken away: refused with comments), „Buddy-Read abschließen“ / „Archivieren“ (each behind `UiConfirm`: „Alle können weiter kommentieren.“ /
  „Danach nur noch lesbar, unter „Frühere Buddy-Reads“.“) and either one taken back („Wieder öffnen“); „Kapitel einteilen“ (`UiSegmented` „Nach Kapiteln“ / „Nach Seiten“,
  1–100 chapters or a page count with the pages a part (50), the preview with „Das ganze Buch“ last, above 30 chapters „je 2 / je 3 zusammen“) and „Neuer Buddy-Read“
  (the same sheet with the book first, from the group info; at most three active, then the row is gone and the sentence stands under the list).
- **The group info** has „Buddy-Reads“ (the active ones with her chapter and the news, „Abgeschlossen“, „Frühere Buddy-Reads“ for archived) and, for admins, „Neuer Buddy-Read“.
  The „Wer liest mit?“ sheet of a call has the row „Buddy-Read: 22 Kapitel“ for members of its group. A book card in the group chat that points at a chapter reads „Kapitel 7“ and opens that
  thread, under the same veil. The group chat's own line says „Lena hat einen Buddy-Read gestartet: Emma.“
- **Push and settings:** the switch „Antworten in Buddy-Reads“ (`buddyReplies`, on) in Einstellungen; the push is `chapter_reply` only (the answer to her comment). No unread of a chapter reaches
  Friends' list or the tab dot.
- **Live:** `chapter.message.new` / `.reaction` / `.read` (not `message.*`) and `buddy_read.changed`.
IDs: `buddy.pill`, `buddy.pillText`, `buddy.pillSheet`, `buddy.pillRow`, `buddy.screen`, `buddy.head`, `buddy.title`, `buddy.meta`, `buddy.toCall`, `buddy.stand`, `buddy.chapters`,
`buddy.chapter.row` (`data-veiled`), `buddy.peek` (`.confirm`, `.cancel`), `buddy.empty`, `buddy.divide`, `buddy.menu`, `buddy.menuSheet`, `buddy.ask`, `buddy.editSheet`, `buddy.markerSheet`,
`buddy.markerOption.<n>`, `buddy.setup` (`.action`), `buddy.setupCount`, `buddy.setupPages`, `buddy.setupPreviewRow`, `buddy.threadLabel`, `buddy.spoilerChip`, `buddy.quoteChip`, `buddy.markRead`,
`buddy.veiled`, `chat.veil`, `chat.bookChapter`, `group.buddy`, `group.buddyRow`, `group.buddyNew`, `settings.pref.buddyReplies`
Flow: `web/e2e/chat.spec.ts`, „a group made by hand“, one more step: Ida, admin, starts „Emma“ with three chapters, marks chapter 1 and comments on it; Berit sees the pill, opens chapter 1 through the
confirm and sees the comment arrive. Rules: `web/tests/chat-layer-chapters.test.ts`, `chat-layer-veil.test.ts` (plain Node), `buddy-reads.test.ts` (the data layer and the live events against the stack),
`chat-store-buddy.test.ts` (routing by chapter, counts, marker, a veiled photo never signed), `tests/components/buddy-read.test.ts` (the veiled row, the spoiler veil, the pill, the radios, the divide sheet, no admin entries for a
member), pgTAP `buddy_reads_test.sql`; screenshots (made locally, not committed): `web/scripts/groups-g12-shots.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Kapitel  (web: `app/pages/lesen-kapitel.vue` (the chat page in chapter mode, `components/chat/ChatPage.vue`), `components/buddy/BuddyChapterHead.vue`, `BuddyChaptersSheet.vue`, `stores/buddyRead.ts`, `stores/chat.ts` (`threadKey(conversation, chapter)`), `copy/buddyRead.ts` → `chapter`, `setup`; the rules in the chat layer `@fabkho/chat` (`chapters.ts`, `veil.ts`); docs/plans/groups.md, G11 and G12, mock g12, g14)
Purpose: one chapter is one comment thread inside the buddy read; the book's chapters are numbered (1 to 100) and „Das ganze Buch“ comes last. Nothing is read for her but the thread she opens.
- The head: the chapter's title („Kapitel 7“, „Prolog“; the mono line; `buddy.threadLabel`), the book and „12 Kommentare“ (`chat.bookChapter`); no cover (it sat under the top bar). „Das ganze Buch“ is „Ende“ in the chapter list.
- The thread is the chat page in chapter mode: names over runs and faces as in the group; the composer with Foto and GIF and two chips, „Stelle“ (`buddy.quoteChip`: the book card, quote only) and „Spoiler“ (`buddy.spoilerChip`, a toggle with `aria-pressed`, for the next comment or photo); **no microphone** (the database refuses a voice message with „Sprachnachrichten gehören in den Gruppenchat.“).
- A spoiler comment of somebody else is `UiBubble` `veiled` („Spoiler · Zum Lesen antippen“, `chat.veil`, a button); its words and photo are not in the accessibility tree until tapped. Hers is shown to her.
- **The veil is the app's, not the database's** (a courtesy among readers): a chapter above her marker opens only after the confirm (see Buddy-Reads). **A photo in a veiled chapter is never signed**, a spoiler photo only after the tap (`mayLoadMedia`).
- A thread opened ahead of her marker ends above the composer with „Kapitel 7 gelesen“ (`buddy.markRead`), which moves her marker on her word only. Her reads move her own cursor per chapter (`mark_read` with `p_chapter`), never the chat's; no unread of a chapter reaches Friends' list or the tab dot.
- Archived: read-only, the composer's place says so. Reached by its address (a push, a book card) with the chapter veiled, the page asks first inline (`buddy.veiled`, „Lieber nicht“).
- Admins only: „Kapitel einteilen“ (`buddy.divide`: by count „Nach Kapiteln“ or by pages „Nach Seiten“, the preview with „Das ganze Buch“ last) and „Kapitel bearbeiten“ (titles, one more at the end, one put in anywhere (below), one taken away: refused with comments). Members see neither (`buddy.menu` is admins only).
- **Custom chapters (groups.md D26): „Kapitel einfügen“** (`buddy.insertSheet`, admins; `BuddyInsertSheet.vue`). In „Kapitel bearbeiten“ every chapter has a + (`buddy.editInsert.<position>`, named „Kapitel bei Kapitel 3 einfügen“, also on „Das ganze Buch“); it opens the sheet with `UiSegmented` „Davor“ / „Danach“ (`buddy.insertPlacement`; only „Davor“ at „Das ganze Buch“), the line that says where („Nach „Kapitel 3““, `buddy.insertWhere`), the quick picks „Prolog“ / „Epilog“ / „Zwischenspiel“ (`buddy.insertPick.<name>`, a tap fills the title), the free title (`buddy.insertTitle`, 1–120, „Name des Kapitels“) and „Einfügen“. The edit sheet makes way for it and comes back after. Server: `add_buddy_chapter(read, title, before)`; „danach“ is „davor“ of the next chapter, so „Das ganze Buch“ is the last chapter's follower. The later chapters move one down in one statement, the titles of the others stay. **A marker never moves to another chapter**: `buddy_read_marks.read_through` is a position, so the same statement shifts every marker at or beyond the new position (a removal moves them back); the chapter just ahead of her marker, an Epilog at the end, is new to her and veiled, one before her marker is open. Comments, peeks and cursors hang on the chapter's id. The whole list keeps „Kapitel 1“ … as its titles; a position is no number any more.
- **A chapter is called by its title** (`copy.chapterName`): the row's number column says the division's own number („3“, „1–2“) or a dot for a custom chapter, the head, the thread's page title, the marker sheet („Bis Prolog“), „Prolog gelesen“ at the foot, the pill („bis Prolog“), a book card, the push („Effi Briest · Prolog“) and the Orga's excerpt first line („Prolog“) all say the title. A **veiled** row never says a title that may spoil: a division's own („Kapitel 3“) it keeps, any other is „Kapitel“ in its name and „Dieses Kapitel kann dir etwas verraten.“ in the question. **The server keeps a veiled custom title back** (review of #337): `buddy_read()` gives a member `title` null for a chapter ahead of her marker unless it is a division's own („Kapitel 3“, „Kapitel 1–2“); admins, „Das ganze Buch“ and the chapters up to her marker have it. The app maps null to an empty title (a row says „Kapitel“, the question „Dieses Kapitel“, the marker sheet „Bis Kapitel 7“, the owner’s word); a chapter she opens anyway (the confirm, or one peeked before on this device) asks `buddy_chapter_title` for that one and the thread's head shows it. The other payloads carry no foreign title: the pill names only the chapter her marker stands on, a push goes to the writer of the answered comment (who was in that chapter), the Orga's excerpt is the reported comment's. An open thread's address is a position: `ChatPage` follows its chapter when a `buddy_read.changed` read moves it. „Neu einteilen“ drops custom chapters too (only while nobody has commented; the note says so).
IDs: `buddy.chapter.row` (`data-veiled`), `buddy.threadLabel`, `buddy.spoilerChip`, `buddy.quoteChip`, `buddy.markRead`, `buddy.veiled`, `buddy.peek` (`.confirm`, `.cancel`), `chat.veil`, `chat.bookChapter`, `buddy.divide`, `buddy.setup` (`.action`), `buddy.setupCount`, `buddy.setupPages`, `buddy.setupPreviewRow`, `buddy.editSheet`
Flow: `web/e2e/chat.spec.ts`, the buddy-read step of the group journey (Ida, admin, comments on chapter 1; Berit opens it through the confirm and sees the comment arrive). Rules: `web/tests/chat-layer-chapters.test.ts` (the division by count and pages, the end thread, the page ranges), `chat-layer-veil.test.ts` (open / veiled per marker, peeks, a veiled photo never signed, a spoiler photo signed on tap), `chat-store-buddy.test.ts` (routing by chapter), `tests/components/buddy-read.test.ts` (the veiled row, the spoiler veil, no admin entries for a member); pgTAP `buddy_reads_test.sql` (admins only for starting, dividing, renaming, finishing), `buddy_custom_chapters_test.sql` (an insert at the start, in the middle and at the end: positions 1…n, titles unchanged, every marker and the chapters open to each member unchanged, comments in their chapters, a removal moves them back, admins only, also with comments, 100 chapters, the report's label, the push delivery's title, the pill's title); Vitest `buddy-reads.test.ts` (the calls against the stack), `chat-layer-chapters.test.ts` (`numberedTitle`, `chapterAt`, `insertBefore`), `tests/components/buddy-read.test.ts` (the insert sheet, the + in the edit sheet, the whole flow from the ⋯, the labels, no entry for a member).
- [x] Web  - [ ] iOS  - [ ] Android

### Wie weit bist du?  (web: `components/buddy/BuddyMarkerSheet.vue`, `pages/lesen.vue` (the row „Dein Stand“), `stores/buddyRead.ts` (`setMarker`), `data/buddyReads.ts` (`setMarker`), `copy/buddyRead.ts` → `marker`; server: `set_buddy_mark`; docs/plans/groups.md, G11 and G12, mock g13)
Purpose: a member tells the others how far she is, and nothing more: a chapter, never a page.
- The row „Dein Stand“ on the buddy read's screen (`buddy.stand`) opens the sheet „Wie weit bist du?“ (`buddy.markerSheet`).
- Native radios in one `fieldset` (`buddy.markerGroup`, legend „Dein Stand“): „Noch nicht angefangen“ first, then „Bis <Titel>“ for each chapter („Bis Kapitel 7“, „Bis Prolog“; `buddy.markerOption.<position>`, the value is the position). The whole book is no choice; the end is „Ende“ in the list.
- Footnote (`buddy.markerNote`): „Die anderen sehen nur das Kapitel, nie die Seite.“ · „Sichern“ saves at once and closes. A refusal (a chapter that no longer exists) goes back as it was, with the database's sentence (`buddy.markerError`).
- The marker opens the threads up to it for her, and only for her (the veil, see Kapitel). Her marker is hers to move; it moves back too.
IDs: `buddy.stand`, `buddy.markerSheet`, `buddy.markerGroup`, `buddy.markerOption.<n>` (also `.0`), `buddy.markerNote`, `buddy.markerError`
Flow: none of its own. Rules: `web/tests/components/buddy-read.test.ts` (the radios, the sheet), `web/tests/buddy-reads.test.ts` (the marker against the stack); pgTAP `buddy_reads_test.sql` (her own row, the range, D6 per pair).
- [x] Web  - [ ] iOS  - [ ] Android

### Feed  (web: `app/pages/feed/index.vue`, `[id].vue`, `components/feed/*`, `components/ReactionBar.vue`, `stores/feed.ts`, `copy/feed.ts`, `data/feed.ts`, `data/photo.ts`; waves F1 to F3, docs/plans/feed.md)
Purpose: the members' tab: text and photo posts, newest first, for „Alle“ or „Nur Freunde“; reactions; the Orga's pinned announcement.
Frame (layout C): the head as Friends and the Orga carry theirs (date in mono over the large title „Feed“, `feed.date`,
`feed.title`), the round ink pencil `feed.compose` (40, `shadow-button`) at its end; `UiSegmented` „Alle“ · „Nur Freunde“
(`feed.filter`, `feed.filter.all|friends`); under it the pinned card and the post cards in `UiListMotion`.
States: loading (three card-high skeletons, `feed.skeleton`) · error (banner `feed.error` + „Erneut laden“ `feed.retry`) ·
empty (lamp, „Noch nichts im Feed“ / „Noch nichts von deinen Friends“, „Ersten Beitrag schreiben“ `feed.emptyCompose`;
`feed.emptyState`) · list · locked (profile unfinished: the lamp, „Der Feed ist noch zu“, `locked.feed`) · end („Das war
alles.“ `feed.end`) · a page that fails („Nochmal versuchen“ `feed.moreRetry`).
Card (`feed.post`, `data-post-id`, `data-visibility`, `data-hidden`): her face (`feed.face` → the member sheet), name in the
serif italic (`feed.author`), mono line `feed.meta`: „vor 3 Std“ (gerade eben · vor n Min · vor n Std · gestern · vor n Tagen ·
then „12.03.“) · globe/people + „Alle“/„Nur Freunde“ (`feed.visibility`) · „bearbeitet“ (`feed.edited`); the „⋯“ `feed.menu`;
the text in the serif (`feed.body`, ten lines in the list, whole on the post's page; the body is a button → `/feed/<id>`,
`feed.open`; a body that does not fit ends on its last line with „… mehr“ (`feed.more`, the card's own surface fading in
behind it, `inkFaint`) — a button with `aria-expanded` that shows all of it, paragraphs and all, in place and then reads
„weniger“; the preview is one paragraph, so no break ever leaves the cue alone on a line, and a body that fits has no cue);
reactions chip (`feed.reactions`, the top three emoji and `feed.reactionCount`, hers in `accentSoft` → the sheet
„Reaktionen“, `feed.reactorsSheet`, `feed.reactors`, `feed.reactor`); the heart `feed.react` (or her emoji, `feed.mine`) opens the
capsule (`ReactionBar testid="feed"`: `feed.reactionBar`, `feed.reactionPick` with `data-emoji`; one at a time; closes on pick,
Escape or a tap outside). A hidden post (Orga) for its author: greyed, „Von der Orga ausgeblendet. Nur du siehst diesen Beitrag
noch, du kannst ihn löschen.“ (`feed.hiddenNote`), no reactions.
Photos (F3; `components/feed/FeedImages.vue`, layout `imageGrid.ts`): a photo post shows one to four photos under its caption (`feed.images`, `data-count`; each tile a
button `feed.image` with „Foto 2 von 3 von Anna, groß ansehen“; a skeleton until its signed URL is there; a GIF from her gallery carries a small „GIF“): **1** in its own
proportions held between 4:5 and 16:9, **2** side by side (3:2 together), **3** the first large on the left and two stacked on the right (4:3), **4** two by two
(squares); tiles are `rounded-md`, `gap-xs`, `object-fit: cover`. A tap opens the photo whole in `UiMediaViewer` (`feed.viewer`, `.viewerImage`, `.viewerClose`), growing out of the tile
(its own corner radius, 340 ms in, 240 ms out; a cross-fade under Reduce Motion), Esc / tap / swipe down close it; one photo at a time (close, tap another). The URLs are signed
for 15 minutes and asked for again once ten minutes old, and when a photo fails to load (a URL that ran out: it is signed again unless it was made seconds ago, so the file is gone — `data/media.ts`). A photo post without a caption has no text at all. The post page and the pinned card show the
same grid. Photos cannot be edited: „Bearbeiten“ changes the caption only (`feed.composerEditNote`: „Du änderst nur die Bildunterschrift. Die Fotos lassen sich nicht ändern: lösch den
Beitrag und teile ihn neu. …“); the delete question says „… mit seinen Reaktionen und Fotos.“
Reaction: optimistic, a refusal rolls it back with „Deine Reaktion ist nicht angekommen. Bitte versuch es noch einmal.“
(`feed.actionError`); while her own profile is hidden the database refuses every reaction (the policy on `feed_reactions`
asks `feed_may_react`), and then the rule is what she reads: „Solange dein Profil für Mitglieder ausgeblendet ist, kannst
du nichts posten, kommentieren oder reagieren.“ The same emoji again takes it back.
Pinned (`feed.pinned`): Libellus' lit card (`UiAmbient` with `announcePoolA/B`, `--opacity-announce`), mono eyebrow „Angepinnt ·
Ankündigung“, the first line as a serif headline (`feed.headline`; a short text without a break is all headline, a long one has none),
the rest in Geist (six lines), the author and time, the reactions; above the list in both views, not part of the pages.
Pill: another member's new post (`feed.new` live) raises „Neue Beiträge“ (`feed.new`), a tap reads page 1 and scrolls to the top.
Composer (`UiSheet`, `feed.composer`, `.cancel`, `.action` „Teilen“): the kind pills `feed.kind.text|image` („Text“, „Foto“; `feed.kinds`, not while editing; „Foto“ with none yet opens the
gallery at once); with „Foto“ a strip of up to four tiles `feed.composerPhotos`: each photo `feed.composerPhoto` with a ✕ `feed.composerPhotoRemove`, a skeleton while a file is made ready,
and the tile `feed.composerAddPhoto` („+ 3 / 4“) → the gallery (`feed.photoInput`, several files at once); the sentence under it says the photos shrink on the phone, lose place and camera
data and cannot be changed after sharing (`feed.composerPhotoNote`; „Fotos werden hochgeladen …“ while sharing); the text field is then „Bildunterschrift (optional)“ and „Teilen“ is on with one
photo and no words. Errors in `feed.composerError`: a file that is no photo „Bitte wähle ein Foto (JPEG, PNG, WebP) oder ein GIF.“, one that cannot be opened, one too large, a fifth photo „Es
passen höchstens 4 Fotos in einen Beitrag.“, a failed upload „Ein Foto konnte nicht hochgeladen werden. Bitte versuch es noch einmal.“ (the photos already up are not uploaded again on a retry). The layer's text area `feed.composerText` in the serif, counter
`feed.composerCount` (n / 2000), „Wer sieht das?“ with two pills `feed.visibility.all|friends` and the sentence what it means (`feed.composerWhy`:
„Alle Mitglieder aus allen Wochenenden. Nie öffentlich im Netz.“ / „Nur die Mitglieder, mit denen du verbunden bist.“); the default is her last
choice on this device, the first time „Alle“; „Teilen“ is off while the text is empty; her text survives Cancel (until the app restarts).
Refusals in `feed.composerError` (German, `translateFeedError`). Hers is on top at once. Edit (`feed.edit`): the same sheet „Beitrag
bearbeiten“ with her text, no visibility, „Speichern“; the card then reads „bearbeitet“.
Menu (`UiSheet`, `feed.menuSheet`, title „Beitrag von <Vorname>“): her own: Bearbeiten (`feed.edit`), Löschen (`feed.delete`);
anybody's: „Beitrag melden“ (`feed.report` → the report sheet, title „Beitrag melden“, the chat's reasons, note, thanks and the offer
to block) and „<Vorname> blockieren“ (`feed.block` → the block question; her posts leave the list at once); the Orga's group „Orga“:
Anpinnen (`feed.pin`, „ersetzt die jetzige“) / Lösen, Ausblenden (`feed.hide` → `UiConfirm` `feed.hideConfirm`), Löschen on another's post
(`feed.orgaDelete` → `feed.deleteConfirm`); pinning only for „Alle“ and not hidden. Delete: `UiConfirm` „Beitrag löschen?“ → optimistic.
Post page (`/feed/<id>`, `feed.detail`, `data-status`): `UiTopBar` (`feed.back`), the large title „Beitrag“ (`feed.detailTitle`), the card whole;
a post that is gone or not hers to read is one screen: „Diesen Beitrag gibt es nicht mehr“ (`feed.gone`, `feed.toFeed`). The page is the chat's screen
(F2): fixed on the keyboard, scrolling under round glass buttons and a veil, no tab bar; under the card the comments, then the bar.
Comments (F2, for every post kind, polls included; `components/feed/FeedCommentItem.vue`, store `comments`, `commenter`):
- Heading `feed.commentsHeading` („7 Kommentare“, mono eyebrow; „Kommentare“ while there are none); states: loading (two skeletons) · error (banner
  `feed.commentsError` + „Erneut laden“ `feed.commentsRetry`) · empty („Noch keine Kommentare. Schreib den ersten.“ `feed.commentsEmpty`) · list `feed.commentList`.
- A comment `feed.comment` (`data-comment-id`, `data-reply` for a reply, `data-deleted`, `data-hidden`): her face 32 (reply 30, one level in; `feed.commentFace` → the member
  sheet), name (`feed.commentAuthor`) and time in mono, „· bearbeitet“ (`feed.commentEdited`), the text in the sans (`feed.commentBody`), a leading „@Name“ in the accent, „Antworten“
  `feed.commentReply` (a small label with a 44 hit area), the „⋯“ `feed.commentMenu`. A reply to a reply hangs under the same top-level comment and starts with „@Name“ (the
  first name; the database also stores which reply it answers, to push her). Under a comment the first reply shows and „2 weitere Antworten“ (`feed.moreReplies`) opens the rest.
- A tombstone (the comment has replies): a neutral face, „Kommentar gelöscht“ (`feed.commentDeleted`), no menu, the replies stay. A comment the Orga hid: its author reads her text
  greyed with „Von der Orga ausgeblendet. Nur du siehst diesen Kommentar noch, du kannst ihn löschen.“ (`feed.commentHiddenNote`); everybody else only „Von der Orga
  ausgeblendet“ (`feed.commentHidden`). A GIF (`feed.commentGif`, loaded from KLIPY, in its own proportions, 3/5 of the column) stands under the words or alone. The count under a card (`feed.commentsButton`, the bubble and `feed.commentCount`, opens the post) leaves tombstones out.
- The bar is `ChatComposer` in `comment` mode (`testid="feed.comment"`: `feed.comment.composer`, `.input`, `.send`, `.note`, `.noteClose`; 1000 characters; „Kommentieren …“ /
  „Antworten …“): the same glass capsule, round send button, growth to five lines, Return only on a desktop; no Foto or microphone; one chip „GIF“ (`feed.comment.gifButton`, not while she changes a comment; the `klipy-gif` function has no key gate) opens the chat's picker sheet and a pick is posted as a comment or reply at once (F3). The pill above it
  is „Antwort an <Vorname> ×“ or „Kommentar bearbeiten ×“; a ✕ takes back the offered mention. Sending waits for the database (the text stays and `feed.commentError` says why when
  refused: „Dein Kommentar darf höchstens 1000 Zeichen lang sein.“ …), then the thread is read again; her new top-level comment is scrolled to. A post the Orga hid takes no comment
  („Unter diesem Beitrag kannst du nicht mehr kommentieren.“ `feed.commentsClosed`). Dragging the page closes the keyboard, as in the chat.
  The bar stands on the keyboard above its accessory pill for every post, also one opened from far down the Feed (r10: the pin held the
  Feed list's scroll and dragged the window there once the keyboard was up; `pinHold`, utils/keyboard.ts).
- Comment menu (`UiSheet` `feed.commentMenuSheet`, „Kommentar von <Vorname>“): her own: Bearbeiten (`feed.commentEdit`, into the bar), Löschen (`feed.commentDelete` → `UiConfirm`
  `feed.commentDeleteConfirm`: „Antworten darunter bleiben stehen, mit „Kommentar gelöscht“ an seiner Stelle.“); on a comment under her post: Löschen; anybody's: „Kommentar melden“
  (`feed.commentReport` → the report sheet titled „Kommentar melden“) and „<Vorname> blockieren“ (`feed.commentBlock`; her comments leave at once); the Orga's group: Ausblenden
  (`feed.commentHide` → `feed.commentHideConfirm`) / Wieder einblenden (`feed.commentUnhide`), Löschen on another's comment (`feed.commentOrgaDelete`).
- Live: `feed.comment` (post) reads the open page's comments again; also on a return to the app and a resync.
- Refusals (German, `translateFeedError`): „Diesen Kommentar gibt es nicht mehr.“ · „Die Orga hat diesen Kommentar ausgeblendet. Du kannst ihn nicht mehr ändern.“ · „Schreib erst etwas, bevor
  du es abschickst.“ · „Dein Kommentar darf höchstens 1000 Zeichen lang sein.“ · „Du hast in den letzten 24 Stunden schon 100 Kommentare geschrieben. Versuch es morgen wieder.“ · „Auf
  diesen Kommentar kannst du nicht mehr antworten.“
Tab: `tabs.feed` (icon `feed`); the dot `tabs.feedDot` only for a pinned post not seen on this device (`localStorage`, per member; seen once the
Feed shows it, or when she pins it); read again on a tab change once the last read is a minute old, and after a live resync; label „Feed, neue Ankündigung“. Five tabs (admins):
`tabCompact` 62 each.
Realtime: `feed.new` (post, author, visibility) to each member who may read the post; the page also reads again when the app comes back
(the live channel's resync; the page's own listener only when the last read is older than 30 s, and both share one read).
Poll (F4, kind `poll`; `components/feed/FeedPoll.vue`, store `vote`, `votersFor`, `confirmEndPoll`, composer `poll`; `data/feedPoll.ts`):
- In the card and on the post's page (`feed.poll`, `data-poll-state` open | voted | closed): the mono eyebrow „Umfrage · eine Antwort“ / „· mehrere Antworten“ / „· beendet“, the question
  in the serif (`feed.pollQuestion`; in the list it opens the post), the answers as hairline rows (`feed.pollOption`: a ring for one answer, a square for several; a book answer with its
  cover, title and author). Before her vote and while the poll is open: tick, then „Abstimmen“ (`feed.pollVote`, disabled with no tick, „Wird gezählt …“ while sending), the hint
  „Das Ergebnis siehst du, sobald du abgestimmt hast. Deine Stimme ist endgültig.“ and „endet Fr, 18:00“ (`feed.pollMeta`); **no count, no bar, not even the number of voters**.
- Result (`data-results`: she voted, she wrote the poll, or it is closed): behind each row a bar (`feed.pollBar`, width = share of the voters, hers in the accent wash) with the percent
  (`feed.pollPercent`, a multi-select poll adds up to more than 100) and a check on her choice (`feed.pollMine`); „14 Stimmen · endet Fr, 18:00“ / „… · beendet“. Closed: the
  answers in front stay ink, the others quiet. The creator who has not voted sees the result and can still vote.
- The creator's total is a button (`feed.pollVoters`) → `UiSheet` „Wer hat was gewählt?“ (`feed.votersSheet`, „Fertig“): each answer with its count and the faces (`feed.voter`), „Nur du siehst das.
  Alle anderen sehen nur die Zahlen.“, the lock note and „Umfrage beenden“ (`feed.votersEnd`) → `UiConfirm` `feed.endConfirm` „Umfrage beenden?“ (also in the post's menu `feed.endPoll`).
- Composer (`feed.kind.poll`, `feed.composerPoll`): the question (300, `feed.pollQuestionInput`), 2–6 answers (`feed.pollDraftInput`; a book icon `feed.pollDraftFindBook` opens the book search as a
  palette over the sheet, a pick becomes a book answer with its cover (`feed.pollDraftBook`, ✕ takes it back); `feed.pollDraftRemove` over two answers; „Antwort hinzufügen“ `feed.pollAddOption`), the switch
  „Mehrere Antworten möglich“ (`feed.pollMulti`), „Mit Ende“ (`feed.pollEnds`: day `feed.pollEndDay`, time `feed.pollEndTime`, tomorrow 18:00 to start), the note about the final vote, then „Wer sieht das?“. „Teilen“ waits for a question,
  two different answers and a valid end; duplicates and a wrong end say so (`feed.pollProblem`). Changing a poll (menu „Bearbeiten“, not once closed): the question (not once a vote exists) and the end
  (once a vote exists only earlier); the answers are shown, not editable; „bearbeitet“ follows a changed question.
- A pinned poll is drawn as an ordinary poll card first in the list (no lit headline card).
- When the end time comes while the card is on screen the post is read again (closed state and result arrive). Refusals (German, `translateFeedError`): „Diese Umfrage ist beendet.“ · „Du hast schon abgestimmt. Eine Stimme
  lässt sich nicht mehr ändern.“ · „Wähle mindestens eine Antwort aus.“ · „Bei dieser Umfrage zählt nur eine Antwort.“ · „Seit der ersten Stimme lässt sich die Umfrage nicht mehr ändern, nur früher beenden.“ ·
  „Eine Umfrage hat zwei bis sechs verschiedene Antworten.“ · „Schreib eine Frage mit höchstens 300 Zeichen.“ · „Wähle ein Ende in der Zukunft: frühestens in 5 Minuten, spätestens 30 Tage nach dem Beitrag.“
Book post (kind `book`; `components/feed/FeedBookReading.vue`, `FeedBookCall.vue`, `FeedBookQuote.vue`, `FeedBookShelf.vue`, `FeedBookFields.vue` (composer), `FeedBookHost.vue` (sheets); store `bookFor`, `quoteFor`, `joinersFor`, `setJoined`, composer `book`; `data/feedBook.ts`):
- In the card (`feed.bookPost`, `data-status` reading | finished | next | buddy | quote): the book is a button (`feed.book`; a tap opens the profile's book sheet `book.sheet`: cover, Klappentext, „In <App> öffnen“) — a large cover (`UiCover` lg) at the left, the status
  as the accent chip (`feed.bookStatus`: „Lese gerade“ / „Gerade beendet“ / „Lese ich als Nächstes“ / „Wer liest mit?“), the title in the serif, the author. **Lese gerade**: with a page the mono line „Seite 320 / 1008 · 32 %“ with the hairline `UiProgress`
  (`feed.bookProgress`), with the page alone „Seite 320“ and no bar. **Gerade beendet**: her stars as text „★★★★☆“ (`feed.bookStars`, `aria-label` „4 von 5 Sternen“) and the verdict as an italic serif line with an accent rule (`feed.bookVerdict`).
  Her words are the card's body under it (the cut and „… mehr“ as for a text post).
- **Wer liest mit?** (`FeedBookCall`): her words first, then the book as a raised block (smaller cover, chip, title, author, `feed.bookFrom` „ab 1. November“ / „ab heute“ / „ab morgen“), then the answer row: up to three overlapping faces and one line „Lena, Sofia und 3 weitere
  sind dabei“ / „Noch niemand dabei. Sei die Erste.“ (`feed.bookJoiners` → `UiSheet` `feed.joinersSheet` „Wer liest mit?“: the book, „n Mitleserinnen“, one row per member (`feed.joiner`, a tap opens her member sheet; for the call's author, once the group exists, „im Chat“ after each joiner who is in), then the same chat button and line as the card) and the full-width button
  `feed.bookJoin` „Ich bin dabei“ → „Du bist dabei“ (`aria-pressed`, a second tap takes it back; „Einen Moment …“ while it is sent). Not on her own call and not on a post the Orga hid. The count and faces are the database's answer.
- **Stelle** (`FeedBookQuote`): a panel (`feed.quote`) with the blurred cover of the book as its ground (`--blur-halo`, saturated, under a veil of the card colour), the quote mark, the passage in the serif italic (`feed.quoteText`), the small cover with title and author and, if given,
  „Seite 299“; a tap opens the passage large (`UiSheet` `feed.quoteSheet`, „Stelle“ / „Fertig“) with „Zum Buch“ (`feed.quoteToBook` → the book sheet).
- **Shelf hint** (`feed.shelfHint`, `data-shelf` sub | top): under a post that is not hers, when the book is on her own SuB („Steht auch auf deinem SuB“) or among her Lieblingsbücher („Eines deiner Lieblingsbücher“); mono, accent ink; never for „Nicht meins“; computed on her phone.
- Composer (`feed.kind.book` „Buch“, `feed.composerBook`): the book as a row (`feed.composerBookRow`, „Ändern“) or „Buch suchen“ (`feed.composerBookSearch`) → the profile's `BookSearchPalette` (`feed.bookSearch*`; a pick takes title, author, cover source, ISBN, Klappentext; „… so eintragen“ takes a title only);
  „Was möchtest du teilen?“ as five pills (`feed.bookStatus.<status>`); only that status's fields — **Lese gerade**: „Auf Seite“ (`feed.bookPage`) and „von“ (`feed.bookPageCount`), digits only, both optional (a total needs a page, the page may not pass it);
  **Gerade beendet**: five star buttons (`feed.bookStar.<n>`, a second tap on the same star clears) and „Dein Urteil in einem Satz“ (`feed.bookVerdictInput`, 140); **Lese ich als Nächstes**: nothing; **Wer liest mit?**: „Start“ day row (`feed.bookStartsOn`, from today, optional, „Kein Starttag“ clears);
  **Stelle**: „Die Stelle“ (`feed.bookQuoteInput`, 400 with counter) and „Seite der Stelle“ (`feed.bookQuotePage`). Then „Deine Worte (optional)“, the note that the book and its fields cannot change after sharing, and „Wer sieht das?“. „Teilen“ waits for a book and valid fields (`feed.bookProblem`).
  Changing a book post (menu „Bearbeiten“): her words only, „bearbeitet“ follows.
- Refusals (German, `translateFeedError`): „Dieser Buch-Beitrag konnte nicht geteilt werden. Bitte wähle das Buch noch einmal.“ · „Prüf die Seitenzahlen: Du kannst nicht weiter sein als das Buch lang ist.“ · „Gib 1 bis 5 Sterne und ein Urteil mit höchstens 140 Zeichen an.“ ·
  „Wähle einen Starttag ab gestern, höchstens ein Jahr voraus.“ · „Schreib eine Stelle mit höchstens 400 Zeichen.“ · „Du liest bei deinem eigenen Aufruf ohnehin mit.“
- **The call's group chat** (`FeedBookChat`, docs/plans/groups.md G6; the state is the chat layer's `inviteState`, from `feed_book`'s `group_id`, `in_group`, `invited`, `group_open`): under „Ich bin dabei“, a second button (`feed.bookChat*`; `aria-pressed` stays the join's) only for a member who joined the read (D15) —
  **invited** „Gruppenchat beitreten“ (`feed.bookChatJoin`: one tap joins, no prompt), **in** „Zum Gruppenchat“ (`feed.bookChatEnter`), **closed** (D17) the line „Der Gruppenchat nimmt gerade niemanden neu auf.“ (`feed.bookChatClosed`), **removed by an admin** nothing; the author sees „Noch kein Gruppenchat“ with „Erstellen kannst du ihn, sobald jemand dabei ist.“ and no button while nobody is dabei (`feed.bookChatNone`),
  then „Gruppenchat erstellen“ (`feed.bookChatCreate`, „Lena, Sofia und Greta bekommen eine Einladung.“) → `UiConfirm` `feed.createChatAsk` („Gruppenchat erstellen?“ / „Erstellen“) → the chat opens; with the group „Gruppenchat öffnen“ (`feed.bookChatOpen`). Taking „Ich bin dabei“ back while in the chat asks first (`feed.leaveReadAsk` „Doch nicht dabei?“ / „Nicht mehr dabei“) and leaves the chat too.
  **The prompt** (`UiSheet` `feed.chatPrompt`, mock g18): „Mira hat einen Gruppenchat für „Effi Briest“ eröffnet. Beitreten?“, who is in („Lena und 2 weitere sind schon drin“), „Du liest alles, was bisher geschrieben wurde …“, „Beitreten“ (`feed.chatPromptJoin`) / „Nicht jetzt“ (`feed.chatPromptLater`; Escape, Back and a swipe count as it); it rises right after a late „Ich bin dabei“ while a group is open and when the push opens `/feed/<post>?gruppenchat` (in the group already: the chat opens instead).
  **Friends** (`inbox.invitation`, mock g17): a row beside „Wartet auf dich“ with the cover, „Mira hat einen Gruppenchat für „Effi Briest“ eröffnet.“, „Beitreten“ and „Nicht jetzt“ (each named with the book), and the tab's dot until she answers. The author's „⋯“ on her call, once a group exists: „Keine neuen Mitglieder im Gruppenchat“ („Wer schon drin ist, schreibt weiter.“) / „Gruppenchat für Mitlesende öffnen“ (`feed.chatClose`, `feed.chatOpen`, mock g15).
  Refusals: „Erstellen kannst du den Gruppenchat, sobald jemand dabei ist.“ · „Tippe zuerst auf „Ich bin dabei“.“ · „Zu diesem Aufruf kommt gerade niemand neu in den Gruppenchat.“ · „Du bist nicht mehr in diesem Gruppenchat.“ · „Das darf nur, wer den Aufruf gepostet hat.“ · „Diese Gruppe ist voll.“
- Not here yet: a push when somebody joins a call, a book post on a pinned announcement (an ordinary card).
Push and Einstellungen (F2): see „Push-Benachrichtigungen“ and „Einstellungen“.
Flow: one step of `chat-media.spec.ts` (F3: Ida shares a photo with EXIF for her friends, Berit sees it in her Feed, opens it whole, the stored object has no metadata); otherwise none (the e2e diet removed `feed.spec.ts`, docs/plans/ci-cost.md §2 and §10): friends-only reaches her friend and not Clara,
edit „bearbeitet“, reaction, Berit's comment and Anna's answer under it, the Orga pins, the dot, the pinned card, Clara reports it —
`supabase/tests/feed_test.sql`, `supabase/tests/feed_comments_test.sql`, `supabase/tests/feed_push_test.sql`,
`supabase/tests/feed_media_test.sql`, `supabase/tests/feed_comment_gifs_test.sql`, `web/tests/feed.test.ts`, `web/tests/feed-store.test.ts`, `web/tests/feed-pure.test.ts`, `supabase/tests/feed_polls_test.sql` (F4: shapes, the result gate, final vote, voters for the creator only, lock, end, cron + push once, comments, block, report, export), `web/tests/feed-polls.test.ts`, `web/tests/feed-poll-pure.test.ts`,
`supabase/tests/feed_book_posts_test.sql` (book posts: shapes per status, joins, block, hidden, report, export, delete), `web/tests/feed-book.test.ts`, `web/tests/feed-book-pure.test.ts`,
`web/tests/feed-photos.test.ts`, `web/tests/feed-image-grid.test.ts`, `web/tests/ui-flip.test.ts`.
- [x] Web  - [ ] iOS  - [ ] Android

### Blockieren und Melden  (web: `components/safety/*`, `stores/safety.ts`, `copy/safety.ts`, `data/safety.ts`; the "⋯" in `components/member/MemberSheet.vue` and the chat head in `app/pages/friends/[id].vue`)
Purpose: block a member or report her to the organizer, from her profile sheet or from the chat with her (#19, #20,
spec 4.4). Silent: the other member is never told and nothing on her side can show that it happened.
States: the "⋯" (`member.menu` in the sheet's head corner, `chat.menu` at the right end of the chat head; absent in a
conversation whose member left, and while the profile is not shown) · action sheet · the question before a block · the
report sheet · the thank-you with the offer to block
Action sheet (layout C): a `UiSheet` titled "Mehr zu <Vorname>": Abbrechen at the left; the line "Beim Blockieren verschwindet
ihr füreinander von der Karte, und euer Chat endet." (`inkMuted`), then a `UiRowGroup` with "Blockieren" (ban icon) and
"Melden" (flag icon), both in `error`. It rises over the profile sheet (which sits just under the layer's sheets). Abbrechen, a tap on
the scrim, Esc, a swipe down and the system Back → closes, nothing happened. Motion: the layer's sheet.
Actions → result:
- "Blockieren" → the question rises over the menu (`UiConfirm`, a card at the bottom over its own scrim): "<Vorname> blockieren?" in the
  serif, "Wenn du <Vorname> blockierst, verschwindet ihr füreinander von der Karte, und euer Chat endet. <Vorname> erfährt es nicht.
  Du kannst es jederzeit in den Einstellungen rückgängig machen.", then "Blockieren" (danger) and "Abbrechen" (quiet) under it.
  A block is never one tap. Abbrechen closes both.
- "Blockieren" (confirmed) → optimistic: the sheet closes, she is gone from the map and the inbox (conversation, requests
  both ways, the counts of the tab dot) before the database answers. From the profile sheet: `?mitglied` goes (a sheet
  opened over a chat of hers leaves the chat as well). From the chat: `/friends`. Then the map and Friends are read again.
  Refused or offline → everything is back, the question stands open with the sentence under its text
  ("Dieses Mitglied gibt es nicht mehr." / the offline sentence), and the place she was in is restored.
- "Melden" → the report sheet (a `UiSheet`: Abbrechen · "<Vorname> melden" · "Melden" in the title row): "Deine Meldung sieht nur die
  Organisatorin. <Vorname> erfährt nichts davon.", "Worum geht es?" with five chips, one chosen at a time (radio):
  `belaestigung` Belästigung · `spam` Spam oder Werbung · `unangemessen` Unangemessene Inhalte · `fake` Falsches Profil ·
  `sonstiges` Etwas anderes (the reasons as `UiPill`s, radio; the heading a mono eyebrow); "Möchtest du etwas ergänzen?
  (freiwillig)" – a note in the layer's text area (her words in the serif italic), at most 1000 characters (the field
  stops there), counter "n / 1000" in mono under it. "Melden" in the title row is the action (disabled while it is sent).
- "Melden" without a reason → "Bitte wähle einen Grund aus." under the chips, nothing sent.
- sent → the same sheet turns into the thank-you (title "Danke", the action "Fertig" closes it, no Cancel): "Danke, dass du es uns sagst.", "Die Organisatorin schaut sich deine
  Meldung an.", a raised card "Auch blockieren?" – "Dann verschwindet ihr füreinander von der Karte, und euer Chat endet.
  <Vorname> erfährt es nicht." – with "Blockieren" (destructive, this is the block's confirmation: it blocks as above), and
  "Nicht jetzt" → closes; reported, not blocked.
- From the chat (or from a profile sheet opened over that chat) the conversation id is sent with the report.
- The report sheet refused (five a day: "Du hast in den letzten 24 Stunden schon 5 Meldungen geschickt. Wenn es dringend
  ist, wende dich bitte direkt an die Organisatorin.", or offline) → the sentence in a banner above the buttons; the
  sheet and what she typed stay.
Edge cases: nobody can see from the app that she was blocked or reported: the blocked member's inbox loses the
conversation, her sheet of the blocker reads "Dieses Profil ist gerade nicht zu sehen.", a chat she still had open refuses a
message with "Dieses Gespräch ist gerade nicht verfügbar." (the same as for a member who left) · a conversation whose member
deleted her account has no "⋯" (read-only, `departed`) · the sheets are modal layers above the profile sheet (the layer's `UiSheet` and `UiConfirm`).
IDs: `member.menu`, `chat.menu`, `safety.sheet` (+ `.cancel`), `safety.explain`, `safety.block`, `safety.report`,
`safety.confirm` (the question: `.title`, `.text`, `.error`, `.confirm`, `.cancel`), `safety.reportSheet` (+ `.cancel`,
`.action` — "Melden", or "Fertig" after it; the body carries `data-step`: `report` | `thanks`), `safety.reason.<key>`,
`safety.reasonError`, `safety.note`, `safety.noteCount`, `safety.error`, `safety.thanks`, `safety.offerText`,
`safety.offerBlock`, `safety.later`
Flow: `web/e2e/safety.spec.ts` (one journey: report with its conversation, block from the chat); the optimistic block, a refusal, a report's reason: `web/tests/safety-store.test.ts`, `web/tests/safety.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Blockierte Mitglieder  (web: `app/pages/profil/blockiert.vue` at `/profil/einstellungen/blockiert`, `stores/safety.ts`, `copy/safety.ts`)
Purpose: see whom she has blocked and lift a block (#19, spec 4.5). Reached from the row "Blockierte Mitglieder" in
Einstellungen. (The file sits next to the other profile pages; the route is set in the page's `definePageMeta`. It may move into
`pages/profil/einstellungen/` once the settings page is `einstellungen/index.vue`.)
Frame (layout C, `docs/design-sketches/sicherheit`): as Einstellungen — the round glass back button (→ `/profil/einstellungen`),
the large title "Blockierte Mitglieder", the tab bar.
States: loading (two row-high placeholders in the skeleton wave) · empty (Libellus' empty state, a shield drawn in hairlines
for its art: "Niemand blockiert" in the serif / "Wen du blockierst, findest du hier und kannst es jederzeit rückgängig
machen.") · list · load failure (banner + "Erneut laden")
List: the sentence "Ihr seht euch gegenseitig nicht auf der Karte, und euer Chat ruht. Die Mitglieder erfahren davon
nichts." (`body`, `inkMuted`), then one row group, a row per blocked member, newest block first: her face (`sm`, photo or
initials), her name, "Freigeben" (quiet pill, `sm`).
Actions → result:
- "Freigeben" → Libellus' confirmation (`UiConfirm`, its action in ink: it can be taken back): "<Vorname> freigeben?" (serif),
  "Dann seht ihr euch wieder auf der Karte, und euer Chat ist wieder da. <Vorname> erfährt es nicht.", "Freigeben" (ink
  pill) and "Abbrechen" (quiet; also the scrim, Escape, the system Back) — Abbrechen keeps the block
- "Freigeben" (confirmed) → optimistic: the row leaves at once (the list closes up over `standard`, `UiListMotion`), the
  map and the inbox are read again (the kept conversation is back with its history). Refused → the row returns, the
  sentence in a banner above the list.
Edge cases: a member who deleted her account is not on the list (a block goes with her) · the list is read afresh each
time the page opens and belongs to the signed-in member only.
IDs: `blocked.screen` (`data-status`), `blocked.back`, `blocked.title`, `blocked.loading`, `blocked.loadError`,
`blocked.retry`, `blocked.emptyTitle`, `blocked.empty`, `blocked.intro`, `blocked.list`, `blocked.item`, `blocked.name`,
`blocked.unblock`, `blocked.dialog` (`.title`, `.text`, `.confirm`, `.cancel`), `blocked.error`
Flow: `web/e2e/safety.spec.ts` (the same journey: "Freigeben" asks first); a refused one: `web/tests/safety-store.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### A weekend is a numbered Volume or has a title of its own (owner's rounds r5, r10)
Members know a weekend by its **number** — „Volume 3“ — (owner, 2026-10-13: always „Volume 1“, „Volume 2“ …) **or by a
title of its own** (owner, 2026-10-14: the London weekend is no Volume, has no number and reads „Weekend London“).
`weekends.volume` is filled once by `starts_on` (the earliest is Volume 1, ties by `created_at`), unique, 1 or more; a new
weekend takes the highest number + 1 unless the Orga gives one in the form or gives it a title instead; the Orga can change
it (refused with a sentence when another weekend has it). `weekends.title` carries how it reads: a trigger derives
`'Volume ' || volume` whenever the weekend has a number (`'Volume ' || volume`, also on every change of the number;
`20270320120000`), and for a weekend without one the Orga's form writes her title (2–40 characters; the column takes 2–80);
a blank title is no title. `weekends_volume_or_title` says a stored weekend always has a name; the seed and the fixtures
that write `title` beside `volume` still work (the number wins and derives the title).
- **The one rule for the name** is `public.weekend_name(title, volume)` in SQL and `weekendLabel()` in
  `app/copy/volumes.ts`: the title if it has one, else „Volume N“.
- Where members meet it: the facts row **„Wochenenden“** on Mein Profil and the member sheet („Volume 1 · Volume 3“,
  ascending, then the titled ones newest first; host: „Bei allen Wochenenden dabei, als Gastgeberin“; `member_profile()`
  returns `weekends` [{id, title, volume, starts_on}] beside the old `weekend_volumes`, which leaves the titled ones out),
  „Deine Wochenenden“ in Profil bearbeiten and the wizard („Volume 3 · Okt. 2026“, „Weekend London · Okt. 2026“), the map's
  filter chips („Volume 3“ / „Weekend London“, group label „Nach Wochenende filtern“, the empty state under a filter names
  the weekend), the redeem confirmation („Weekend London“ gehört jetzt zu deinem Profil.), the invitation copy („Warst du
  noch bei einem anderen Wochenende? …“) and „Was euch verbindet“ („Ihr wart beide bei Volume 1 und Weekend London“: the
  reason `weekend` carries `names` beside `volumes`, no longer `titles` alone).
- The Orga's screens keep „Wochenenden“: the form offers **Volume | Eigener Titel** (`OrgaSegments`, `weekendForm.kind`),
  the list, the member page's rows and choice and the invite form's weekend select show how each one reads. All of it
  through `app/copy/volumes.ts` (`weekendLabel`, `weekendsLine`, `weekendWhen`, `weekendCodeBase`, `byWeekend`).
- The **suggested invite code** comes from the name (`public.weekend_code_base()` / `weekendCodeBase()`): `VOLUME3` for a
  Volume, else the title upper-cased with its umlauts transliterated (ä → AE) and everything else that is not A–Z or 0–9
  dropped — „Weekend London“ → `WEEKENDLONDON`, „-2“ when taken; at most 27 characters, `WEEKEND` when too little is left.
  Still editable (`codeHint`).
- The seed names the weekends by `seed_weekend_names` (name → volume); a weekend the seed does not link to anyone stays a
  catalogue entry with nobody in it.
- **Not renamed on purpose:** the legal texts (the Bücher-Wochenenden are what Bookretreats holds; Datenschutz lists her
  data), the error sentences that say a code belongs to no weekend, the Protokoll's lines (Orga; they carry the name),
  and the plural „Volumes“ where it means the numbered ones (`export_my_data` carries `name`, `title` and `volume`).
- [x] Web  - [ ] iOS  - [ ] Android

### Mein Profil  (web: `app/pages/profil/index.vue`, `components/profile/*`)
Purpose: her own profile (layout C, the owner's option 4 of the profile sketches). Head and body are components
(`ProfileHead`, `ProfileBody`) that the map's profile sheet draws with someone else's facts; the Konto group belongs to
this screen. A tab of its own (no avatar in a header). **No counts, nothing said twice**: her emojis and her words
stand only in the head, her weekends only in the facts.
States: complete · incomplete (what she has so far) · profile could not be loaded
Content, in order (parts are left out when there is nothing in them):
- head, centred: her face (photo, or her initials from `initialsAvatar` in mono in a hairline ring on a solid fill,
  lifted like a cover), her name (`title`), her Beruf (`subhead`, `inkMuted`, `profile.job`; none: no line), one mono line in capitals "<age> · 🎂 <d. monat> · <city> · <zweiter Ort>" (her second place stands beside the first, "Hannover · Greifswald", `placeNames` in `app/utils/places.ts`; age exact, counted from her
  date of birth, `ageFrom`, as the database counts it; her own birthday shown the way the others see it: day and month; the cake
  is `UiIcon` `cake`, the birthday part carries aria-label „Geburtstag 12. März“, `profile.birthday`), her emojis large (24), her words ("Über mich") in the serif
  italic, balanced.
- an admin who hid her profile (Einstellungen, Sichtbarkeit) only: under her name, a quiet link (eye crossed out,
  `caption`, `inkFaint`, 44 high) "Für Mitglieder ausgeblendet" → `/profil/einstellungen`. It follows the switch
  without a reload.
- incomplete only: a raised card "Dein Profil ist noch nicht fertig" / "Karte und Friends öffnen sich, sobald du es
  abgeschlossen hast." with "Profil fertig machen" (primary, md) → `/profil/assistent`
- complete, while one of **photo, genres, Lieblingsbücher, Über mich** is still empty (`profileGaps`,
  `components/shell/missing.ts`: the one place the list lives; it decides nothing for the database, none of them is required):
  the calm card "Profil vervollständigen" (`ProfileCompletion.vue`, the same raised card as the unfinished one) with what is
  missing in one sentence, in the wizard's order ("Foto und Lieblingsbücher fehlen noch."; "Foto fehlt noch.";
  "Foto, Genres, Lieblingsbücher und Über mich fehlen noch.") and a secondary button "Weitermachen" that **resumes the wizard
  at the first of them** (`/profil/assistent/<step>`; chosen over opening Profil bearbeiten because she gets the guided flow
  with „Überspringen“ again, the wizard has to stay open to a complete profile anyway after Über dich, and a returning member
  steps through the filled steps with one tap each). It disappears by itself once all four are filled, never shows on
  anyone else's profile (the member sheet does not draw it) and is no banner or lock
- the facts sheet, as Libellus' book page lists a book's facts (a mono eyebrow on the left, 6rem; the value beside it,
  `subhead`; a hairline under each pair):
  "Liest" (her genres, all of them in her order, label or her own wording for "Andere", comma-separated, then " · auf
  Deutsch" / "auf Englisch" / "auf Deutsch & Englisch" for her reading language); "Format" (Lese-Format as words,
  „Print/Buch, Hörbuch“; `profile.format` per name); "Sub" („87 ungelesene Bücher“ when she gave the number, else the
  range „50–100 ungelesene Bücher“; `profile.subSize`); "Trinkt" (Drink der Wahl); "Hobbys";
  "Haustiere" („🐱 Katze, 🐰 Kaninchen“; „Keine“ in words; `profile.pets`);
  "Wochenenden" (how each weekend reads, the Volumes ascending by their number first and then the weekends with a title
  of their own, newest first, joined with " · ": "Volume 1 · Volume 3 · Weekend London", `OwnProfile.weekends`,
  `MemberProfile.weekends`; a retired weekend is not listed; the host: "Bei allen Wochenenden dabei, als Gastgeberin").
  Members know a Volume by its number („Volume 3“) and a titled weekend by its title ({'app/copy/volumes.ts': `weekendLabel`}).
- "Online" (eyebrow, then a second facts sheet in the same style as the one above — mono label left, value right, hairline under each row; not an inset settings group, it is a presentation; left out when she filled in no link; on someone else's profile only for a
  connected member): one row per filled platform in the order Goodreads, READO, Fable, Bookie, Instagram, TikTok: the
  platform's mark (`PlatformMark`, a monogram square, no logos) and name as label, "@<name>" at the right as a link in `accentInk` with an underline and a small ↗ (`external`, 14) after
  the text (Goodreads: "Profil öffnen" when she gave the link to her profile, her name as plain text — no link, no ↗ —
  when it is a legacy name); each row 44 pt tall, the whole value is the tap target (`<a target=_blank rel=noopener noreferrer>`,
  `platformUrl`), aria-label "@<name> auf <Plattform> öffnen" (Goodreads "Profil auf Goodreads öffnen"). The Orga's member page shows the same section. No line about who sees
  the links (the owner's test round 2): the form says it.
- Her books in three piles, each its own part under its own eyebrow (the owner's test round 2: Lieblingsbücher and SuB
  in one row made no sense; round 4: all three the same way, `ProfileShelf`, on Mein Profil and the member sheet alike).
  Each pile is one horizontal row of covers (`coverLg`, the stored cover or the generated cloth), the title under each
  (serif, two lines at most); with ten books the row scrolls sideways:
  - "Lieblingsbücher" (3 to 10): the covers with their light, then — while she has fewer than ten — a dashed "+" slot
    as tall as a cover ("Lieblingsbuch ergänzen"). Shown on her own profile even when empty (the "+" slot).
  - "SuB-Leichen" (0 to 10), under the heading "Gekauft, aber noch nicht gelesen." (`caption`, `inkFaint`; the owner asked
    what a SuB is): the same row, then — on Mein Profil, while she has fewer than ten — its own "+" slot ("SuB-Leiche
    ergänzen"). Empty: on Mein Profil only the "+" slot and the line; anywhere else left out.
  - "Hat mir nicht gefallen" (0 to 10): the same row, no grey filter, no rows any more (the earlier vertical rows with
    withdrawn covers are gone). Left out when empty; no "+" on the profile (Profil bearbeiten has it).
  No label under a cover any more ("Lieblingsbücher" / "SuB"): the headings say it. A complete profile's "+" opens the book
  search palette right here ("Buch <n> suchen", see "Buchsuche"; pressed, the slot scales to 0.97): the book picked
  (or a title as typed) joins that list in its first free place at once — `addBook` in the wizard store, the same
  write as Profil bearbeiten's (`submitEdit`: the whole list of Lieblingsbücher, or the whole "Mehr über dich" as stored plus the
  book), so a refusal puts the shelf back and shows the banner below, and offline shows the saving line. The
  suggestion's cover flies from the palette into its place on that shelf (docs/MOTION.md, "A book onto the shelf").
  An incomplete profile's "+" (Lieblingsbücher only) leads to `/profil/bearbeiten?feld=top` (and so to the wizard). The covers are
  the database's: after a save the shelf shows the list as stored (`setBooks`/`saveMore` answer with it), a picked
  cover as soon as our server has kept it (until then the suggestion's cover where the palette had loaded it).
- "Serien & Filme" (after the books): the same `ProfileShelf` as the books (`kind="screen"`: posters, no spine crease; up to ten,
  scrolling sideways), the title under each; the section is left out when she has none. Her own profile ends it with a „+“
  (`profile.addScreen`, „Serie oder Film ergänzen“) while there is room, leading to `/profil/bearbeiten?feld=screens`.
  IDs `profile.screens` (the section), `profile.screensShelf`, `profile.screen` (each place: poster and title).
- Konto (eyebrow, then one group of rows): "Bearbeiten" (pencil, chevron; complete members only) → `/profil/bearbeiten`;
  "Einstellungen" (gear, chevron) → `/profil/einstellungen`; "Papier-Theme" (drop, a switch row): on is Papier,
  Libellus' light room; off is Blau, Bookretreats' own colours and the default. The theme is a setting of this
  device (local storage `bookretreats.theme`, never the database, kept through sign-out), switches at once without
  a reload, and is on the page before the first paint on
  the next start. Only colours change, never layout.
Edge cases: no name yet → "Dein Name fehlt noch"; no photo → initials; profile fails to load → "Dein Profil konnte nicht geladen
werden. Bitte versuch es noch einmal." with "Erneut laden"
- after an edit (see Profil bearbeiten), under the head: a refused edit → the database's sentence in an error banner
  with "Zu „<Zeile>“" (→ `/profil/bearbeiten?feld=<row>`, where the row's sheet shows what she had entered) and
  "Ausblenden" (dismisses it); it survives a reload (kept with the queue) until answered or dismissed. Edits still
  waiting for a connection → the quiet line "Wird gespeichert, sobald du wieder online bist." (centered, `caption`,
  `inkMuted`) above the facts; both only for a complete profile.
IDs: `profile.head`, `profile.name`, `profile.meta`, `profile.photo`, `profile.initials`, `profile.emojis`, `profile.emoji`,
`profile.about`, `profile.hidden`, `profile.unfinished`, `profile.finish`, `profile.completion`, `profile.completionMissing`, `profile.completionAction`, `profile.facts`, `profile.genres` (Liest),
`profile.genre` (each genre), `profile.readingLanguage`, `profile.drinks`, `profile.drink`, `profile.hobbies`,
`profile.hobby`, `profile.job`, `profile.birthday`, `profile.weekends` (Wochenenden), `profile.weekendsHost` (the host's line), `profile.online` (the
section), one row each `profile.goodreads`, `profile.reado`, `profile.fable`, `profile.bookie`, `profile.instagram`, `profile.tiktok` (the `<a>` in the row's value when it has an address, else a plain span), `profile.books` (the Lieblingsbücher part), `profile.topShelf`, `profile.subs` (the SuB-Leichen part),
`profile.subHint`, `profile.subShelf` (on the shelves each place carries `data-shelf`: `top-<title>`, `add-top`,
`sub-<title>`, `add-sub`), `profile.top` (each Lieblingsbuch), `profile.hate` (the Nicht-meins part), `profile.hateShelf`, `profile.hateBook`,
`profile.addTop`, `profile.addSub`, the palette's `profile.addBookPalette`, `profile.addBookQuery`,
`profile.addBookSuggestion`, `profile.addBookTyped` (and the rest as in "Buchsuche"), `profile.addFlight` (the cover
in the air),
`profile.sub` (each SuB book), `profile.screens`, `profile.screen` (each title), `profile.hate`, `profile.edit`,
`profile.settings`, `profile.theme` (the switch row, `role=switch`, `aria-checked`), `profile.error`, `profile.retry`,
`profile.refusal` (the block), `profile.refusalSentence`, `profile.refusalGo`, `profile.refusalDismiss`, `profile.saving`.
`profile.weekendCount` is gone (no counts).
Flow: `web/e2e/shell.spec.ts`, `web/e2e/wizard.spec.ts` (what the wizard saved), `web/e2e/edit-optimistic.spec.ts` (a book added on the shelf), `web/tests/wizard-store.test.ts` (`addBook`, the covers after a save), the host and the hidden profile: `supabase/tests/host_weekends_test.sql`, `web/tests/hidden.test.ts`; "Mehr über dich" and its checks: `web/tests/more.test.ts`, `web/tests/profile.test.ts`; a refused edit: `web/tests/save-queue.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Einstellungen  (web: `app/pages/profil/einstellungen/index.vue`, `components/settings/*`, `stores/settings.ts`, `copy/settings.ts`)
Purpose: her notifications, her account, the legal pages, signing out and deleting the account (spec 4.5, #21, #22;
prototype V4 "Einstellungen"; layout C). Pushed from Mein Profil, with the tab bar (Profil active); the round glass back
button floats over the page top left (→ `/profil`, always up, never back through history), the large title under it.
The file is `einstellungen/index.vue` so `/profil/einstellungen/blockiert` is a page of its own, not a child.
Frame: row groups (Libellus' `RowGroup`: a quiet fill, a hairline edge) under mono eyebrows; 48-high rows (icon in
`inkFaint`, label, value or switch at the end, an inset hairline between rows, a chevron in `inkGhost` on navigation
rows). Whatever needs explaining stands in one quiet caption under its group (`caption`, `inkFaint`), never inside a row.
States: notifications loading (placeholders in the loading wave in place of the switches) · ready · could not be loaded (banner "Deine
Benachrichtigungen konnten nicht geladen werden." and "Erneut laden"; the rest of the screen works)
Benachrichtigungen:
- five switches, in this order (`CHAT_NOTIFICATION_KINDS`): "Neue Anfragen" (heart), "Neue Nachrichten" (chat), "Angenommene Anfragen" (check),
  "Nachrichten in Gruppen" (people; G5), "Antworten in Buddy-Reads" (read; G12, `settings.pref.buddyReplies`), and under them the caption "Einzelne Gruppen stellst du in der Gruppe stumm." A community has its own per-community notifications switch in the Community-Info (default off for added/joined members, on for the creator; `set_group_notify`), separate from the global switch and from mute;
  all on until she turns one off (`createNotificationPrefs`: `get`, `set`). The whole row is the switch
  (`role="switch"`, `aria-checked`), so a tap anywhere on it flips it. Switch (`UiSwitch`): the lamp (`accent`) on,
  `fillStrong` off, the knob slides over `quick` on the `standard` curve (Reduce Motion: at once).
- optimistic: it flips at once and sends only that switch (`set({ messages: false })`). The answer (all three as
  stored) is taken for the switches with no tap on its way; a tap's own answer counts only if it answers her latest
  tap. Refused (offline): the switch goes back to what the database has and under the card in `error`:
  "„<Label>“ konnte nicht gespeichert werden. Bitte versuch es noch einmal." The next tap clears it.
- **Feed** (F2; a group of its own under the card, `settings.feedPrefs`, mono eyebrow „Feed“, no icons): six more switches in this order, `settings.pref.<kind>`:
  „Kommentare zu deinen Beiträgen“ (`feedComments`, on), „Antworten auf deine Kommentare“ (`feedReplies`, on), „Reaktionen auf deine Beiträge“ (`feedReactions`, **off**), „Umfrage
  beendet“ (`feedPollEnded`, on; fires with F4), „Ankündigungen der Orga“ (`feedPinned`, on), „Neue Beiträge von Freunden“ (`feedFriendPosts`, **off**). Same behaviour as the three
  above; under them „Die Schalter gelten für alle Geräte, auf denen du Benachrichtigungen bekommst. Nie mit dem Text, nur wer und was.“ (`settings.feedPrefsNote`).
- **Orga** (admins only, never shown to a member; a group of its own, `settings.orgaPrefs`, mono eyebrow „Orga“): one more switch, `settings.pref.orgaMail`, „Probleme mit der Anmelde-Mail“
  (`orgaMail`, **on**), under it „Du bekommst eine Nachricht, wenn die Anmelde-Mail Probleme hat: Resend-Limit erreicht und Brevo übernimmt, oder sie kommt gar nicht an. Höchstens eine pro Art und Stunde. Die Geburtstage der Mitglieder kommen morgens um 8 Uhr, an Tagen, an denen jemand Geburtstag hat.“
  A second switch in the same group, `settings.pref.birthdays`, „Geburtstage der Mitglieder“ (`birthdays`, **on**; `notification_prefs.birthdays`, in the export): the morning push below.
  Admins only (the host is an admin and has it too); a member's own is never asked.
  (`settings.orgaPrefsNote`). Same behaviour as the others.
- under the card, quiet (`caption`, `inkFaint`): "Die Schalter gelten für alle Geräte, auf denen du Benachrichtigungen
  eingeschaltet hast." Without a VAPID key in the app (`NUXT_PUBLIC_VAPID_PUBLIC_KEY` empty) the device row below is
  not shown and the line stays "Push-Benachrichtigungen kommen mit dem nächsten Update. Was du hier einstellst, gilt dann
  schon." The push function reads these switches before it sends (#18).
- the group's first row: push on **this device** (#18; `stores/push.ts`, `data/push.ts`): a bell, "Auf diesem Gerät",
  and at the row's end a **compact segmented radio** "Aus | An" (`UiSegmented compact`, Libellus' Glass setting; the
  radio is the state and the action in one: the option that is not the state is the tap — "An" while `off` is
  "Einschalten", "Aus" while `on` is "Ausschalten"; dimmed while it is under way). The states that are no choice
  (`install`, `unsupported`, `blocked`) show no radio, only their value ("Nur in der App", "Nicht möglich",
  "Blockiert"); `loading` a placeholder. The state's sentence (and its "how")
  stands first in the captions under the group:
  | State (`settings.push` `data-state`) | Line | Action |
  |---|---|---|
  | `loading` | a placeholder in the loading wave | — |
  | `install` (iPhone/iPad, not opened from the home screen) | "Auf dem iPhone geht das nur in der App vom Home-Bildschirm." and under it "Öffne Bookretreats in Safari, tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“. In der App schaltest du Benachrichtigungen dann hier ein." | — |
  | `unsupported` | "Dieser Browser kann keine Benachrichtigungen empfangen." | — |
  | `off` | "Erfahre gleich, wenn dir jemand schreibt oder sich mit dir verbinden möchte, auch wenn die App zu ist." | "An" → the browser asks (only ever from this tap or the Friends card) → `on`, or `blocked` on a "no" |
  | `blocked` (the browser's permission is "denied") | "Benachrichtigungen sind für Bookretreats in den Einstellungen ausgeschaltet." and under it, on an iPhone/iPad "Erlauben kannst du sie wieder in den Einstellungen deines iPhones unter „Mitteilungen“ › „Bookretreats“.", elsewhere "Erlauben kannst du sie wieder in den Einstellungen deines Browsers: Tippe auf das Symbol links neben der Adresse und dann auf „Berechtigungen“ › „Benachrichtigungen“." | — |
  | `on` (subscribed, for her, on this device) | "Benachrichtigungen sind an." | "Aus" → the subscription is deleted (database and browser) → `off` |
  A failure (no connection, no service worker yet: "Benachrichtigungen gehen erst, wenn die App einmal ganz geladen ist.
  Bitte öffne sie neu und versuch es noch einmal.", the browser refused: "Benachrichtigungen ließen sich nicht
  einschalten. Bitte versuch es noch einmal.") shows under the group in `error`. The state is read again when the screen
  opens and when the app comes back to the foreground. Native: the same row over APNs/FCM device tokens.
Vorschläge (everyone):
- one switch row: people, "In Vorschlägen erscheinen", on until she turns it off (`accounts.in_suggestions`;
  `createMatching`: `getInSuggestions`, `setInSuggestions`). Under the group: "Aus: Du wirst niemandem mehr
  vorgeschlagen. Was ihr gemeinsam habt, sehen andere weiter auf deinem Profil, so wie du auf ihrem." Off, she is in
  nobody's „Vielleicht passt ihr zusammen“; she still gets her own suggestions and still sees „Was euch verbindet“.
  While the flag is read: a placeholder in place of the switch.
- optimistic like the notification switches: it flips at once; only the answer to her latest tap counts. Refused
  (offline) → back to what the database has, and under the group in `error`: "„In Vorschlägen erscheinen“ konnte
  nicht gespeichert werden. Bitte versuch es noch einmal." The next tap clears it.
Sichtbarkeit (admins only, never the host: members must reach her; a member or the host sees no such group):
- one switch row: an eye (crossed out while hidden), "Für Mitglieder sichtbar", the
  switch (on = visible, the default). Under the group, quiet (`caption`, `inkFaint`): "Ausgeblendet sehen dich
  Mitglieder weder auf der Karte noch als Profil. Die Orga sieht dich weiter." While the flag is read: a placeholder in
  place of the switch (her own profile's copy shows meanwhile).
- optimistic like the notification switches (`createAccount`: `getHidden`, `setHidden`): it flips at once; only the
  answer to her latest tap counts. Refused (offline) → the switch goes back to what the database has and the data
  layer's sentence shows under the card in `error` (`translateAccountError`: a member "Ausblenden kann sich nur die
  Orga.", the host "Als Gastgeberin bleibst du für alle sichtbar: Mitglieder müssen dich erreichen können.", offline
  the profile layer's sentence); the next tap clears it. What the database confirms reaches Mein Profil too.
- off (hidden), she reads to members like an unfinished profile: not on the map (not even under a weekend filter),
  the sheet "Dieses Profil ist gerade nicht zu sehen.", nobody can ask her; she still sees everybody but asks nobody
  (Verbinden). Her conversations and pending requests stay on both sides; push is unchanged. Each change is a
  Protokoll line.
Konto (the eyebrow, and beside it at the right the address she signed in with, mono, `inkFaint`, shown, not editable):
- "Profil bearbeiten" → `/profil/bearbeiten`
- "Blockierte Mitglieder" → `/profil/einstellungen/blockiert` (the list and unblocking: see that screen)
- "Meine Daten exportieren" (download icon), under the group: "Alles, was Bookretreats über dich speichert, als JSON-Datei: dein
  Profil, deine Bücher, Verbindungen und Nachrichten. Nichts von anderen Mitgliedern." A tap → "Deine Daten werden
  zusammengestellt …" with a spinner at the row's end, the row disabled → `exportData()` → the file is saved on the device (a `Blob`,
  an `<a download>`), named `bookretreats-daten-YYYY-MM-DD.json` (the day in Germany) → "Gespeichert als <file>." Refused
  (offline …): the data layer's sentence in `error` in the same place. The file holds only her own rows (format
  `trappist-export-1`, see `app/data/README.md`): a number another member shared with her is `null`, no other
  member's address. App settings stay out of the file: a chat's pinned/hidden state (`conversation_states`) and a
  community member's notification switch (`chat_group_members.notify`) are not exported. A native app hands the same
  JSON to the share sheet.
Rechtliches: "Datenschutz" (lock), "Nutzungsbedingungen" (document), "Impressum" (book) → `/rechtliches/<slug>` in
the app. They load with this screen (`preloadRouteComponents`), so they open even without a connection.
"Abmelden" (sign-out icon, the last row of Konto) → this device's push subscription is deleted first (database, then the browser's), then the
session ends, the profile store is emptied → `/sign-in`. Signed out anywhere else
(expired token, another tab) → `/sign-in` as well.
Between Rechtliches and Über die App, **App**: a group of two rows — "App-Version" (mono value, this build's `version.txt`, "Entwicklung" without
one) and **one** button, "Nach Updates suchen" (looks now; when a worker waits it installs it and the page reloads, and the row says "Wird
aktualisiert …" with a spinner until the page is back). There is no "Neu laden" row: a hard reload was the forced reload the owner ruled out
(2026-11-18). Under the group one `caption` line for what the last look found: "Bookretreats sucht von selbst nach einer neuen Version, auch beim
Öffnen. Ein Update installiert sich im Hintergrund und ist beim nächsten Start da." (none yet) · "Ich schaue nach …" · "Du hast die neueste
Version." · "Es gibt eine neue Version." (a worker waits, the press installs it) · **"Ein Update ist unterwegs. Es wird beim nächsten Öffnen der
App installiert."** (a build is deployed and no worker waits — nothing a press could install) · in `error`: "Das hat gerade nicht geklappt. Prüf
deine Verbindung und versuch es noch einmal." (App-Update, below).
At the foot, alone, in `error` (docs/DESIGN.md §6): a group of one row "Konto löschen" (trash, chevron), under it
"Dein Profil und alles, was dazugehört, wird endgültig gelöscht." → `/profil/konto-loeschen`.
Under that, centred, one quiet 44-high line (`caption`, `inkFaint`, mono figures): "Version 1.2.0 · **Was ist neu**" ("Was ist neu"
in `accentInk`; the version is `version.txt`'s, embedded at build time) → the **Was ist neu** sheet (below). No line when the build has
no version (a checkout without `version.txt`).
IDs: `settings.back`, `settings.title`, `settings.notifications` (`data-status` = `idle` | `loading` | `ready` | `error`), `settings.push`
(`data-state` = `loading` | `install` | `unsupported` | `off` | `blocked` | `on`), `settings.pushLine`, `settings.pushHow`,
`settings.pushEnable` ("An" of the radio), `settings.pushDisable` ("Aus"), `settings.pushChoice` (the radio), `settings.pushError`,
`settings.pref.requests`, `settings.pref.messages`, `settings.pref.accepts`, `settings.prefFailed`,
`settings.prefsError`, `settings.prefsRetry`, `settings.pushHint`, `settings.suggestions` (the group),
`settings.inSuggestions` (the switch row), `settings.inSuggestionsError`, `settings.inSuggestionsNote`, `settings.visibility` (the group),
`settings.visible` (the switch), `settings.visibleError`, `settings.visibleNote`, `settings.email`, `settings.editProfile`,
`settings.blocked`, `settings.export`, `settings.exportLine`, `settings.privacy`, `settings.terms`,
`settings.imprint`, `settings.app` (the group), `settings.appVersion`, `settings.checkUpdate`, `settings.updateLine` (`data-result` = `idle` | `checking` | `current` | `available` | `failed`), `settings.signOut`, `settings.deleteAccount`, `settings.whatsNew` (the version line)
Flow: `web/e2e/shell.spec.ts` (sign-out); the switches (they persist, „In Vorschlägen erscheinen“ too), the version line and the export file are `web/tests/settings-store.test.ts`, `supabase/tests/notification_prefs_test.sql`, `web/tests/whats-new.test.ts`, `supabase/tests/data_export_test.sql`; an admin hides and
shows herself, a member's map and sheet follow: `web/tests/hidden.test.ts`, `supabase/tests/hidden_admin_test.sql`; push on this device and off again: `web/tests/push.test.ts`; a refused switch (notifications, Sichtbarkeit, Vorschläge):
`web/tests/settings-store.test.ts`; no switch for a member: `web/tests/hidden.test.ts`; the device row in every state, sign-out deletes the subscription:
`web/tests/push.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Was ist neu  (web: `components/shell/ShellWhatsNewSheet.vue`, `composables/useWhatsNew.ts`, `utils/whatsNew.ts`, `content/whats-new/`, `copy/settings.ts` → `whatsNew`)
Purpose: tell the ~50 members what changed after an update, in German and without technical words. Ported from Libellus'
What's new (`useWhatsNew`, `WhatsNewSheet`), with one difference: Libellus builds its notes from `CHANGELOG.md`; here
`CHANGELOG.md` (release-please, developer English with commit hashes) stays out and the notes are **written by hand**,
one file per release with member-facing changes: `web/app/content/whats-new/<version>.md` (front block `date: YYYY-MM-DD`, then
five to seven `- ` bullets, "du"). README, "Releases" says that every such release gets one, written before the release pull
request is merged.
Build: `nuxt.config.ts` reads `version.txt` and the note files and puts `{ version, notes }` into `appConfig.release`: the note of
exactly that version, else the newest older one (a patch release with only fixes), else none. A note for a version not released yet is ignored.
Sheet (`UiSheet`, `testid` `whatsNew`, no Cancel): grabber, title "Was ist neu", "Fertig" at the right (the action; swipe down, scrim,
Escape and the system Back close it too); body: a mono caption "Version 1.2.0 · 8. Oktober 2026" (the version and day of the *note*
shown), then the bullets, each with a small `accent` dot. No note at all: "Zu dieser Version gibt es noch keine Neuigkeiten."
Rich items (r10-whats-new-rich, `docs/plans/whats-new-rich.md`; owner's prototype branch, not merged): a bullet may carry
`title: …` and `art: …` on lines indented under it (`utils/whatsNew.ts` → `blocks`, absent for a plain list), and the item is
then drawn as a serif heading (`h3`, `callout`), a picture from the app's own set
(`utils/whatsNewArt.ts`; `components/whats-new/Art.vue` + `art/*.vue`: `chat-order`, `chat-reply`, `feed-books`, `feed-comments`, `feed-polls`, `profile-recommend`, `two-places`) in an inset panel
(`bg-surface`, faint hairline), and the sentence under both. Everything else is unchanged, and **a picture is rare on purpose**:
it is for what a member has to *see* (a gesture, a thread of answers) — a cue, a hint, a limit or a fix stays a sentence.
An `art:` name this build does not know draws nothing (the sentence stays), and a note that is a plain bullet list renders
exactly as before. The panels are drawn, not screenshots: tokens and the app's shapes at `caption` size, invented members and
words (`copy/settings.ts` → `whatsNew.demo`), no member's data, and `aria-hidden` (the sentence carries the item). The
chat-reply drawing loops on the app's `wave` tokens and stands still under Reduce Motion with a still that shows the same
thing (the bubble where the finger left it, the arrow lit, the quote marked).
The feed-polls drawing (a poll card: question, two answers in words and a book answer with its cover; the tick lands, the bars fill in, hers is
checked) loops over three turns of `wave` and stands still under Reduce Motion as the result, bars filled and hers checked.
The 1.28.0 note carries four more, each a loop of three turns of `wave` and a still under Reduce Motion that shows the end of it:
`feed-books` (a „Lese gerade“ card whose page bar fills, and a „Wer liest mit?“ row where a tap on „Ich bin dabei“ turns the button into
„Du bist dabei“ and a third face joins; the still shows the end), `two-places` (a small map in the Karte's own tokens: one member's pin drops at
her first place and at her second, a dotted line is drawn between them, a second member's pin drops near one and lights up in the accent;
the still shows both pins, the line and the pin lit), `profile-recommend` (the facts row „Würde gern mal leben in“ and the „Empfiehlt jedem“
card with cover, title and quote, arriving in that order; the still shows both at once) and `chat-order` (three Friends rows, the bottom
chat gets a message, its line, „jetzt“ and dot appear and it moves to the top while the others step down, FLIP-like; the still is the new
order). The request limit and the fix of that note stay plain sentences.
It is part of the tabs layout (one sheet for the whole app); never on the sign-in screens or the wizard.
Opening: (1) from Einstellungen' version line, any time; (2) **by itself, once per device, after an update**: the tabs layout asks at start,
local storage `bookretreats.whatsNew` holds the last version this device has seen. Never seen one (first start, or before this feature): the
current version is stored and nothing opens. Seen an older version: the version is stored, and the sheet opens **only when there is a note for exactly
the current version** (an update without a note, such as a fix release, stays quiet). Seen the same or a newer version (a rollback): nothing,
the stored number stays. Storage blocked: nothing, never on every start.
IDs: `whatsNew` (the sheet), `whatsNew.action` ("Fertig"), `whatsNew.notes`, `whatsNew.version`, `whatsNew.item` (one per bullet, rich or plain), `whatsNew.title` (a rich item's heading), `whatsNew.art` (`data-art` names the picture), `whatsNew.none`, `settings.whatsNew`.
Rules: `web/tests/whats-new.test.ts` (which note a build embeds, when a device opens it, the note files are for members); no e2e flow
(the sheet is still driven end to end by `web/scripts/whats-new-shots.spec.ts`, a shot script, not a flow).
- [x] Web  - [ ] iOS  - [ ] Android

### App-Update  (web: `plugins/app-update.client.ts`, `stores/appUpdate.ts`, `utils/appUpdate.ts`, `copy/update.ts`, `public/_headers`, `nuxt.config.ts` → `pwa`, `experimental`)
Purpose: the installed app (home screen; the owner sees it on **Android**, Chrome / WebAPK — an iPhone behaves the same way in principle) finds a new
release reliably, installs it in the background, and the member meets it on the next start (r10, owner 2026-10-13: a new version only arrives after many
reloads, unpredictably; **2026-11-18**: „press Update now fifty times and nothing happens for two or three minutes“ — the sheet and the hard reload went,
see „There is no sheet any more“ below).

**Cause (diagnosed, 2026-10-13; the live headers read with `curl -sI`).** Several things together, none of them a bug in a single line:
1. *The app only looked on a navigation.* Chrome checks for a new service worker when the page navigates inside the scope (cold start of the
   WebAPK, a reload) and at most every 24 h on a functional event. An installed app that is **resumed from the background / recents** keeps its page and
   its client alive for days: no navigation, no check. `@vite-pwa/nuxt` has `client.periodicSyncForUpdates` for exactly this, and it was 0 (off); nothing in
   the app called `registration.update()`. The same on an iPhone's home-screen app.
2. *`registerType: 'autoUpdate'`* (workbox `skipWaiting` + `clientsClaim`) swaps the worker under a running page and then reloads it (workbox-window's
   `activated` handler), unasked and silently; the sheet this task adds could not exist. When a check finally happened the result was a surprise reload, or none.
3. *Nuxt's own outdated-build poll* (`experimental.checkOutdatedBuildInterval`, 1 h, `/_nuxt/builds/latest.json`) turns the **next navigation** into a hard
   reload (`app:manifest:update`) — straight into the old worker's precached shell (`navigateFallback: '/'` is served from the precache until the new worker
   is active), which serves the old build again. That is the „many reloads“.
4. *Caching headers nobody had looked at.* Live, 2026-10-13: `/sw.js` and `/push-sw.js` come with `public, max-age=14400, must-revalidate` (the zone's Browser Cache
   TTL, 4 h, on top of Pages' `max-age=0`); `/`, `/manifest.webmanifest` with `max-age=0, must-revalidate`; `/_nuxt/builds/latest.json` with
   `public, max-age=1, immutable, public, max-age=31536000, immutable` (Nitro's Cloudflare preset writes `/_nuxt/builds/*` and `/_nuxt/*` rules into `dist/_headers`
   and Pages **merges** the values of rules that match one URL). Chrome fetches the main `sw.js` past the HTTP cache (`updateViaCache: 'imports'`, the default of
   workbox-window's `register`), so that one was not stale; but **imported** scripts (`importScripts('/push-sw.js')`, `workbox-<hash>.js`) go **through** the HTTP
   cache: a change to `push-sw.js` alone could take up to 4 h to be seen. `web/public/_headers` now makes `sw.js`, `push-sw.js`, the manifest and the shell `no-cache`.
   (If the zone's Cloudflare **Browser Cache TTL** still rewrites it, set it to „Respect Existing Headers“ in the dashboard, Caching → Configuration.)
Not the cause: the precache (`globPatterns` lists the shell, chunks and fonts), `scope: '/'` / `id: '/'`, and a waiting worker that is kept from activating by an open
client (that is the price of `prompt`, which stays: the update takes over on the next start). Evidence: the built `sw.js` (generateSW) before the change had `skipWaiting()` +
`clientsClaim()` and no message handler; after, a `SKIP_WAITING` handler + `clientsClaim()` only; `.output/public` had no `_headers` before.

**What the app does now.**
- *Looking* (`plugins/app-update.client.ts`): at the start (`onNuxtReady`), when it comes back to the foreground (`visibilitychange` → visible, and `pageshow` with
  `persisted`; not more than once a minute), when the connection returns (`online`), and every 30 min while open and visible. Each look does two things in
  parallel (`utils/appUpdate.ts`, `checkForUpdate`): `registration.update()` (fetches `sw.js` past every cache; a worker that starts installing is awaited,
  15 s at most) and a plain `fetch` of `/_nuxt/builds/latest.json?t=…` with `cache: 'no-store'`, whose `id` is compared with `useRuntimeConfig().app.buildId`.
- *Why both.* The worker is what actually holds the new files, and what the one press in Einstellungen activates; a worker in `waiting` state is the truth. The build-id
  comparison is a plain request that needs no service worker event — which is exactly what an iOS standalone app does not deliver — so it notices a deploy
  even when the browser has not looked at `sw.js` yet, and then forces `registration.update()` itself. Build ids are random (no order), so any difference counts;
  an unreadable answer (offline, 404) never does. (`?t=` also keeps the request out of Workbox's precache of `latest.json`.)
- *There is no sheet any more* (owner decision, 2026-11-18; Libellus fixed the same code first, `fabkho/libellus#595`). `skipWaiting` stays **off**
  (`registerType: 'prompt'`), so the worker waits for the page to be replaced and that replacement happens on the next start, silently — no sheet, no
  forced refresh, no reload under a member's feet. The consequence is member-visible and is not hidden: **with no waiting worker, no press can install
  an update**, so nothing claims one is ready. The plugin only looks; it draws nothing and reloads nothing.
- *Einstellungen → App* is the one place a member asks on purpose: "App-Version" (mono value, this build's `version.txt`, "Entwicklung" without one)
  and **one row**, "Nach Updates suchen" — look, and install it when a worker waits (`updateServiceWorker(true)`, the page reloads into the new build;
  the row says "Wird aktualisiert …" with a spinner and `aria-busy` until the page comes back). Under it one `caption` line for what the last look
  found: "Du hast die neueste Version." · "Es gibt eine neue Version." (a worker waits, the press installs it) · **"Ein Update ist unterwegs. Es wird
  beim nächsten Öffnen der App installiert."** (a build is deployed and no worker waits: the state the owner sat in, where a press cannot do anything)
  · in `error`: "Das hat gerade nicht geklappt. Prüf deine Verbindung und versuch es noch einmal." The **"Neu laden" (hard reload) row is gone**: it
  was the forced reload, and it reloaded the same old shell whenever no worker waited.
- *The press* (`applyUpdate`, `stores/appUpdate.ts`): **look first** always, then `updateServiceWorker(true)` and a reload — **only when a worker
  waits**, else it returns `false` and does nothing at all. A look that rejects or hangs, an activation that throws or never answers, a registration
  that never resolves: every step is capped, every failure is swallowed, and none of them ends in a reload of the build that is already running
  (`APPLY_INSTALL_WAIT_MS` + `ACTIVATE_WAIT_MS` + `RELOAD_FALLBACK_MS` at the very most, so the row cannot stay dead). Nothing repeats by itself and
  nothing is on a timer that reloads. *(The fix: before, `applyUpdate` reloaded unconditionally, so with `outdated` true and no waiting worker every
  press reloaded the same old shell, `check()` found the same newer id again and the sheet re-raised — the owner's "press Update now fifty times and
  nothing happens".)*
- *A tap that did not land says so.* The build she was on goes into `sessionStorage` before the reload and is read again on the next page: a page that comes back on the
  very build it was meant to leave shows the honest `failed` line in Einstellungen („Das hat gerade nicht geklappt …“) instead of the same quiet „Es gibt eine neue
  Version“ — that is the „nothing happens“ case (a release that did not arrive, or a switch between two builds the same content). The row may still report the new
  version again: the next look usually finds the worker now.
- *Web Push* is unaffected: `importScripts('/push-sw.js')` stays in the generated worker; the `push` and `notificationclick` listeners are in every version of it
  and live in the active worker, a waiting one only takes over when the page is replaced on the next start. The registration (and with it the `PushSubscription`) is the same before and after.
- `workbox.clientsClaim: true` stays in `prompt` mode so a first install controls the page at once (and push needs no reload).
- *Nuxt's hourly outdated-build hard reload is off* (`experimental.checkOutdatedBuildInterval: false`); a missing chunk still reloads the page (`app:chunkError`).
- *Headers* (`public/_headers`, `tests/app-update.test.ts` reads them): `Cache-Control: no-cache` for `/sw.js`, `/push-sw.js`, `/manifest.webmanifest`, `/`, `/index.html`,
  `/200.html`. `/_nuxt/` stays with Nitro's Cloudflare preset (hashed chunks immutable; `builds/*` one second, and the app asks for `latest.json` with `?t=` and `no-store`).
  On Pages the preset appends its rules to this file; `_headers` rules that overlap are merged, so none of ours may touch `/_nuxt/`.
  **Measured live again on 2026-10-14 (r10-update-tap): `/sw.js` and `/push-sw.js` still answer `cache-control: max-age=14400`**, not `no-cache` — the zone's
  Browser Cache TTL rewrites the header for scripts (HTML keeps ours: `/` and `/200.html` answer `no-cache`, `/_nuxt/builds/latest.json` keeps the preset's values).
  So this file is right and the zone is not: **Caching → Configuration → Browser Cache TTL has to be „Respect Existing Headers“** (or `push-sw.js` gets a hash in its
  name). WebKit re-fetched `sw.js` for `registration.update()` in the harness anyway (`updateViaCache: 'imports'`, the workbox default, has the main script
  revalidated rather than cached), so an update is found within the TTL, but what `importScripts` pulls in (`push-sw.js`) can be up to four hours old.
- **One-time transition.** Installed copies run the old `autoUpdate` worker and old page code, which only look on a navigation. The release that brings this is installed as
  a *waiting* worker (it has no `skipWaiting`) the next time the browser looks, and takes over **after the app has been closed completely and opened again** (swipe it out of
  the recents / app switcher; closing the window ends the old client). From then on every release arrives that way: installed in the background, running after the next start.
IDs: in Einstellungen `settings.app`, `settings.appVersion`, `settings.checkUpdate` (its label turns into „Wird aktualisiert …“ while `applying`)
and `settings.updateLine` (`data-result` = `idle` | `checking` | `current` | `available` | `failed`); `settings.reload` and `settings.showUpdate`
are gone with the hard reload and the sheet. No `update.*` id exists any more.
Rules: `web/tests/app-update.test.ts` (build id, when to look, a stand-in registration through `checkForUpdate` and `applyUpdate`, **the bounded press that
reloads only with a waiting worker** — the fifty-presses regression test, an activation that throws, one that never answers, a look or a registration that never
resolves, an install that never ends —, `reloadApp`, the store's `sessionStorage` marker after a tap that did not land, and the headers file). The worker path was run by hand against **real builds behind a Pages-like static server
(Playwright WebKit, the harness of #244 with the live 4 h `Cache-Control` on `sw.js` and on a slow link, releases A and D, plus the fixed build)**: no sheet on the first
install; the new worker waits; the deploy → the row; the press → `SKIP_WAITING`, `controllerchange`, one reload, the new build runs, one registration. Only in that harness
the page keeps a *touch* distance from the real thing: an installed iPhone app is what confirms a `location.reload()` that took, the push subscription surviving the update,
and the one-time transition above. (That harness ran with the sheet; the look and the install path it exercised are the ones the one row uses now.)
Cloudflare really sending `no-cache` for `sw.js` / `push-sw.js` is still open (the zone's Browser Cache TTL above; `curl -sI https://app.bookretreats-with-nina.com/sw.js`
says `max-age=14400`).
- [x] Web  - [ ] iOS  - [ ] Android

**The blank page after 1.19.0 (2026-10-14).** Right after the deploy, signed in or not, the app was a white page with no tab bar, in the installed app and in
the browser: „Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html"“. Not a code bug: Cloudflare Pages had
answered five **new** chunks (`DYo0e1IM.js`, `DZKelRdn.js`, `Dzr71uHd.js`, `ErbHsnUP.js`, `ReactionBar.DeX9rIZR.css`) with the SPA fallback (index.html,
**200**) at the moment of the cut-over, under `/_nuxt/*`'s `public, max-age=31536000, immutable`. The edge kept that HTML (`cf-cache-status: HIT`;
with `?bust=` the same paths were the right files), and so did every browser and service worker that fetched it: Workbox precaches hashed files with
`revision: null` and never fetches a cached one again. A purge cleans the edge, not those copies. What changed:
- *New URLs* (1.19.1, `nuxt.config.ts` → `vite.build.rolldownOptions.output.hashCharacters: 'base36'`): no URL under `/_nuxt/` matches one of 1.19.0's, so every
  member fetches the app afresh. Stays base36 (base64 would bring the poisoned URLs back). A tab or installed app still on the 1.19.0 worker gets the new
  worker as *waiting*, and its blank page cannot offer „Jetzt aktualisieren“: close it completely once.
- *No HTML under /_nuxt/* (`web/functions/_nuxt/[[path]].ts`, a Pages Function for `/_nuxt/*` only): an HTML answer there is a missing file and becomes a `404`
  with `no-store`, which no edge, browser or worker keeps; the build's files get their `immutable` from it (a Function's answer gets no `_headers` rules).
  Checked with `wrangler pages dev .output/public`.
- *A reload when the entry cannot load* (`utils/bootRecovery.ts`, inline in `<head>`): the module script's `error` → reload, at most once a minute, after
  telling a waiting worker to take over. Heals Chromium (checked); WebKit keeps a failed module across reloads of the same tab (checked in Playwright's WebKit),
  so on an iPhone it is the next start of the app that finds the file.
- *The alarm* (`.github/workflows/release.yml`, job `live-assets`, `web/scripts/check-live-assets.mjs`): after Pages reports the deploy, every file the live
  `sw.js` precaches must come back as what it is; three tries a minute apart, then the job goes red with the list (stale edge copy → purge that URL; missing
  from the deployment → deploy again).

**Three taps to the newest build (2026-10-14).** The owner opened the app after a few days (1.19.1 → 1.21.0 had shipped that day), tapped „Jetzt aktualisieren“,
the app reloaded and the sheet came back; the third tap brought 1.21.0. Reproduced in a real Chromium with four real builds (A–D, a static server playing Pages,
the precache's changed files slowed to 1 s each, ~45 s for the install — a phone on mobile data): the device runs A, a worker of B waits from an earlier look,
the server deploys D; tap 1 → B, then every tap reloads B until D's worker has installed. Two causes, both in the app:
1. *The tap took over whichever worker waited.* `applyUpdate` looked only when none waited, so a worker installed days ago (an earlier look, Chrome's update check
   after a push) took over with its old build, while the deployed build's worker was still installing. One build behind this never shows: the waiting worker *is*
   the newest. Now the tap always looks first (`sw.js` of the deployed build replaces the old waiting worker) and waits for an install under way, bounded.
2. *A page that starts while the new worker installs did not know its registration.* `navigator.serviceWorker.register()` (vite-pwa) answers only after an
   install already under way (a registration runs its jobs one at a time); for those ~45 s `$pwa.getSWRegistration()` was undefined, so the look saw only
   „another build“ and the tap reloaded without activating anything — the active worker answered with the same build, and the sheet came back. This one hits
   any gap on a slow link (reproduced one build behind as well); the more releases a device skipped, the more files its install fetches and the longer it lasts.
   Now the registration comes from `navigator.serviceWorker.getRegistration()` (it answers at once) until vite-pwa has it.
After the fix (same builds, same delays): one tap from A with B waiting, from A with nothing waiting, and from C (one build behind) each runs D; the button stays
busy while D's worker installs. A device helps itself only from the first release with the fix on: its page code does the tap.
Rules: `web/tests/app-update.test.ts`, „one tap reaches the build the server deploys, however far behind the device is“.

### Push-Benachrichtigungen  (web: `public/push-sw.js`, `plugins/push.client.ts`, `utils/pushNotifications.ts`, `stores/push.ts`, `data/push.ts`; server: `supabase/functions/push/`)
Purpose: tell her about a new message, a request for her and her request accepted, also with the app closed (#18,
spec 4.5). Web Push (VAPID); on iOS only in the app opened from the home screen (16.4+), after she allowed it.
Who gets one (the database's triggers, `push_events`): a message → the other member of the conversation (not for the
"connected" line); a request → the member asked; an accept → the member who asked. Never for a decline, a withdrawal or
a declined request asked again, never across a block (either way) or a ban, never without a device, never when her
switch for that kind is off (Einstellungen). Checked again when it is sent.
What it says (German, exact; first name only, never the message text):
| Kind | Title | Body | Tap opens | Tag (replaces) |
|---|---|---|---|---|
| message | "Neue Nachricht" | "<Vorname> hat dir geschrieben." | the chat, `/inbox/<conversation id>` | `chat:<conversation id>` |
| request | "Neue Anfrage" | "<Vorname> möchte sich mit dir verbinden." | `/inbox` | `request` |
| accept | "Anfrage angenommen" | "<Vorname> hat deine Anfrage angenommen." | the chat the accept opened | `chat:<conversation id>` |
Groups and communities (G5, docs/plans/groups.md "Push and mute"; docs/plans/chat-list-and-communities.md, C5; switch "Nachrichten in Gruppen", **on**; the title is the group's or community's name, the tap opens `/friends/<conversation id>`, tag `chat:<conversation id>`; a group's message is one insert for all active members and one call to the function, `{event_ids}`):
| Kind | To whom | Title | Body |
|---|---|---|---|
| group_message | every active member but the sender, not muted (8 hours, 1 week, always: `set_group_mute`, the group's info sheet), not across a block, not for a hidden sender; no system lines. **In a community additionally only when her own notifications switch is on** (`chat_group_members.notify`, `push_wanted` checks it on enqueue and delivery; default off for added/joined members and on for the creator; `set_group_notify` in the Community-Info) | "<Gruppenname>" / "<Communityname>" | "<Vorname> hat geschrieben." · "… hat ein Foto geschickt." · "… ein GIF geschickt." · "… eine Sprachnachricht geschickt." · "… hat ihren Lesestand geteilt." · "… hat ein Buch beendet." · "… hat eine Stelle geteilt." |
| group_added | the member somebody put in by hand (create_group, create_community's initial members, add_group_members, added back); a mute or the community's notify switch does not silence it | "Neue Gruppe" | "<Vorname> hat dich zur Gruppe „<Gruppenname>“ hinzugefügt." |
| group_invite | each joiner a call's group invites (G6 calls `group_invite_enqueue`; a later joiner gets none; not for communities, which have no call); the tap opens `/feed/<post id>?gruppenchat` | "<Buchtitel>" | "<Vorname> hat einen Gruppenchat für euer nächstes Buch eröffnet. Magst du beitreten?" |
Buddy-Reads (G11, G12; switch „Antworten in Buddy-Reads“, **on**; the tap opens the chapter thread; one tag per chapter, so a second answer replaces the first on the device; a comment is never a `group_message`):
| Kind | To whom | Title | Body | Tap opens | Tag (replaces) |
|---|---|---|---|---|---|
| chapter_reply | the writer of the comment that is answered, not when she answers herself; not in a muted group, not across a block, not after she left; private groups only (a community has no buddy reads) | "<Buch> · Kapitel <n>" (or "… · Das ganze Buch"; "Buddy-Read" when the book is not named) | "<Vorname> hat dir geantwortet." | `/friends/<conversation>/lesen/<read>/<n>` | `chapter:<read>:<n>` |

Feed (F2; the tap opens the post, `/feed/<post id>`; the database writes the event with `post_id`, and `push_wanted` asks that the recipient may still read the post):
| Kind | To whom | Default | Title | Body | Tag (replaces) |
|---|---|---|---|---|---|
| feed_comment | the post's author, for a top-level comment (not herself) | on | "Neuer Kommentar" | "<Vorname> hat deinen Beitrag kommentiert." | `post:<post>` |
| feed_reply | the author of the comment answered, and of the reply it answers (each once) | on | "Neue Antwort" | "<Vorname> hat dir geantwortet." | `post:<post>` |
| feed_reaction | the post's author; at most one per post and hour | **off** | "Neue Reaktion" | "<Vorname> hat auf deinen Beitrag reagiert." | `react:<post>` |
| feed_pinned | every member who may read the post (not the one who pinned) | on | "Neue Ankündigung" | "<Vorname> hat etwas angepinnt." | `pinned` |
| feed_friend_post | the author's friends, for a friends-only and an all post | **off** | "Neuer Beitrag" | "<Vorname> hat etwas gepostet." | `friend-post` |
| feed_poll_ended | everybody who voted; and the poll's author when it ended by its end time (not when she ended it herself) | on | "Umfrage beendet" | "Die Umfrage von <Vorname> ist beendet. Das Ergebnis steht fest."; the author herself: "Deine Umfrage ist beendet. Das Ergebnis steht fest." | `poll:<post>` |
Orga (admins only; no actor; the tap opens the Protokoll, `/orga/protokoll`; `orga_mail` switch, **on**; at most one push per kind and hour, whoever asks first; docs/plans/mail-fallback.md):
| Kind | When | Title | Body | Tag (replaces) |
|---|---|---|---|---|
| orga_mail_cap | the sign-in mail went through Brevo because Resend answered `daily_quota_exceeded` | "Orga" | "Anmelde-Mail: Resend-Limit erreicht, Brevo hat übernommen" | `orga_mail_cap` |
| orga_mail_fallback | … because Resend failed for another reason | "Orga" | "Anmelde-Mail: Resend hat nicht gesendet, Brevo hat übernommen" | `orga_mail_fallback` |
| orga_mail_failed | neither provider could send it | "Orga" | "Anmelde-Mail konnte nicht gesendet werden" | `orga_mail_failed` |
Birthdays (admins only, the host included, she is an admin; no actor, no post; `birthdays` switch, **on**; pg_cron `birthday-push` at 06:00 and 07:00 UTC, acts only when it is 08:xx in Berlin: **08:00 Europe/Berlin** all year; one event per admin and day (`push_events_birthday_day_idx`), so a rerun writes nothing; the tap opens the Geburtstage, `/orga/geburtstage`):
| Kind | To whom / who is named | Title | Body | Tag (replaces) |
|---|---|---|---|---|
| birthday | each admin (not banned, a device, the switch on) when somebody other than she has her birthday today (Berlin). Named: complete profile with a birth date, not banned, not hidden, not deleted — asked again when the push is sent | "Geburtstag heute" (one) · "Geburtstage heute" (several) | "<Vorname> wird <Alter>" · "<Vorname> und <Vorname> haben heute Geburtstag" · "<A>, <B> und <C> haben heute Geburtstag" · "<A>, <B>, <C> und <n> weitere haben heute Geburtstag"; "<Vorname> hat heute Geburtstag" without an age | `birthday` |
The only new content in a push: the age (the Orga sees the birth date anyway), never the date or the year. Tests: `supabase/tests/birthday_reminder_test.sql`, `web/tests/push-payload.test.ts`, `notifications.test.ts`, `orga-mail-log.test.ts`.
A name the database no longer has reads "Ein Mitglied". Icon: the app icon; badge (Android's status bar): the
app's mark in white on transparent (`public/badge-96.png`). Anything unreadable still shows
"Bookretreats" / "Es gibt Neues für dich." (`/inbox`): Safari drops a web app that receives a push without showing one.
Tap: an open window of the app is focused and taken to the address by the app's router (no reload); with none open,
the app opens there (the `/inbox` addresses redirect to `/friends`). Addresses outside the app are never opened (→ `/inbox`).

**One notification per thread** (r10): a chat's messages and an accept are one thread (`chat:<conversation id>`),
everything about a Feed post — comments, replies, reactions, a poll's end — another (`post:<post id>`), and the rest
stand alone. Every push closes what the worker has shown of its thread (`registration.getNotifications()` → `close()`)
and the newer one says how many of the same news it stands for ("3 neue Nachrichten", "2 neue Kommentare"; a reaction,
a request or an announcement keeps its sentence). **An iPhone does none of that by itself: WebKit ignores `tag`**
([bugs.webkit.org 258922](https://bugs.webkit.org/show_bug.cgi?id=258922), open; and `close()` on a shown notification
only since 18.3), so without it every push of a chat sits next to the last one and stays after she read it. A tap closes
the rest of its thread as well, and the app tells the worker what she has read: opening a chat or a post
(`/friends/<id>`, `/feed/<id>`) or coming back to it closes that thread's notification (`trappist:push-clear`), and one
the worker shows for the screen she is looking at goes again at once (`trappist:push-shown`). The app icon's badge
(`navigator.setAppBadge`, iOS 16.4+) is the news the dot on Friends stands for — unread messages and waiting requests —
and is cleared when there is none. A message's text still never leaves the server.
Device: switched on in Einstellungen or from the card in Friends (above); confirmed on every start while she is signed in
(a new subscription the browser made is saved, the old address forgotten); deleted on "Auf diesem Gerät ausschalten",
on sign-out (before the session goes) and with the account. Another member signing in on the same device starts with
it off; switching it on moves the device to her.
Native: APNs/FCM device tokens instead of Web Push subscriptions, the same copy, threads (a chat, a post) and taps.
Flow: `web/tests/push-delivery.test.ts` (the server path end to end), `web/tests/push-sw.test.ts`,
`web/tests/push-payload.test.ts`, `web/tests/push-notifications.test.ts`, `web/tests/push.test.ts`, `web/tests/push-prompt.test.ts`; pgTAP `supabase/tests/push_test.sql`
- [x] Web  - [ ] iOS  - [ ] Android

### Konto löschen  (web: `app/pages/profil/konto-loeschen.vue`, `stores/settings.ts`, `data/account.ts`)
Purpose: she deletes her account for good, knowing exactly what happens (spec 4.5, #21, required by Apple). Pushed
from Einstellungen, with the tab bar; the round glass back button → `/profil/einstellungen`.
Content (layout C, `docs/design-sketches/sicherheit`): the large title "Konto löschen", under it "Wenn du dein Konto
löschst, passiert Folgendes:", then one row group, a line per row with its mark (trash, people, chat, sign-out):
- "Dein Profil, dein Foto, deine Bücher und deine Wochenenden werden gelöscht."
- "Deine Verbindungen und offenen Anfragen verschwinden."
- "Deine Nachrichten bleiben bei den Mitgliedern, denen du geschrieben hast, ohne deinen Namen und dein Foto: Dort
  steht dann „Gelöschtes Mitglied“. Eine Nummer, die du geteilt hast, wird entfernt."
- "Du wirst abgemeldet. Mit derselben E-Mail kannst du später neu anfangen, aber nur mit einem neuen Einladungscode
  und einem leeren Profil."
and under the group in `error`: "Das lässt sich nicht rückgängig machen."
Then the eyebrow "Vorher deine Daten sichern?" over one row "Meine Daten exportieren" (the download mark; a spinner in it
while the export runs; the same export as in Einstellungen, its line under it).
Confirm (decided: a typed word, not a 3 s hold; it works with every keyboard, switch control and screen reader, and
cannot happen by accident): the layer's field "Zur Bestätigung tippe LÖSCHEN" (placeholder "LÖSCHEN", hint "Erst dann
lässt sich dein Konto löschen.", autocapitalised). "Konto endgültig löschen" (the danger pill, full width, at the foot)
is disabled until the field says LÖSCHEN (trimmed, any case: "löschen" counts, "LÖSCHE" does not). "Abbrechen" (plain,
under it) → `/profil/einstellungen`.
Actions → result: "Konto endgültig löschen" → the button blocked (`aria-busy`) → `deleteAccount()`: her photo (Storage API),
then the database (her account and everything that hangs off it; her messages stay anonymised), then this device
signs out → everything this device kept under her id is removed (wizard draft, save queues in localStorage) → the
live channel ends → `/sign-in` with the farewell line (see Sign-in). The other member's view: Friends and Chat, "A
member who left".
Edge cases: offline or any refusal → the sentence in a banner above the buttons, she stays signed in, nothing is
deleted (at most her photo, and the profile then no longer points at it); the last organizer: "Du bist die einzige
Organisatorin. Mach zuerst eine andere zur Admin, dann kannst du dein Konto löschen." · Signing up again later with
the same address is a new account: invite code, consent, code, an empty profile and the wizard from the start.
IDs: `deleteAccount.screen`, `deleteAccount.back`, `deleteAccount.title`, `deleteAccount.what`, `deleteAccount.final`, `deleteAccount.export`,
`deleteAccount.exportLine`, `deleteAccount.confirm`, `deleteAccount.error`, `deleteAccount.cancel`,
`deleteAccount.submit`, `signIn.farewell`
Flow: `web/e2e/settings.spec.ts` (end to end: confirm, gone from the database and the device, the farewell, Berit's
read-only conversation, her address a new account)
- [x] Web  - [ ] iOS  - [ ] Android

### Rechtliches  (web: `app/pages/rechtliches/[dokument].vue`, `components/settings/LegalDocument.vue`, `app/content/legal/*`)
Purpose: Datenschutz, Nutzungsbedingungen and Impressum in the app (#22), readable before there is an account and
without a connection.
Addresses: `/rechtliches/datenschutz`, `/rechtliches/nutzungsbedingungen`, `/rechtliches/impressum` (anything else
under `/rechtliches/` → the privacy policy). Open to everybody, signed in or not: the middleware lets them through
before anything else and loads nothing for them.
Frame (layout C, `docs/design-sketches/sicherheit`): a pushed screen without the tab bar: the layer's top bar — the
round glass back button (→ where she came from; opened directly: Einstellungen when signed in, `/sign-in` when not)
and the short title ("Datenschutz", `body` medium, centred). Then the text (`LegalDocument`): "Stand: 7. Oktober 2026"
as a mono eyebrow; while it is a draft, a banner on `errorSoft`: "Entwurf, noch nicht rechtsverbindlich" / "Dieser Text
ist eine Vorlage. Die Angaben in eckigen Klammern werden noch ergänzt."; the document's own title as the large title;
each section under a hairline with its heading in `callout` medium; paragraphs and lists in `body`/`inkMuted`; links in
`accentInk`, underlined; placeholders ("[Name der Betreiberin]", "[Anschrift]", "[E-Mail]" …) marked on `accentSoft`.
Content: Markdown files in `web/app/content/legal/`, bundled into the app (no request; precached with the app, so a
cold start offline opens them through the service worker's app shell). Drafts for now: the owner fills the
placeholders, sets `draft: false`; `web/tests/legal.test.ts` fails while a final text still has a placeholder. Kept in
step with bookretreats.de as described in `web/app/content/legal/README.md` (one source here). A native app bundles
the same Markdown files.
IDs: `legal.screen` (`data-slug`), `legal.back`, `legal.document`, `legal.draft`, `legal.heading`,
`legal.placeholder`, `legal.updated`; on sign-up `legal.sheet`, `legal.sheet.action` (the short title is the top
bar's heading)
Flow: `web/e2e/shell.spec.ts` (from settings, offline); open signed out by address: `web/tests/route-guard.test.ts`;
`web/tests/legal.test.ts` (the Markdown reader, the documents)
- [x] Web  - [ ] iOS  - [ ] Android

## Orga (core)

The admin area (spec 4.6; #23 entry, #25, #26; prototype `proto-orga`, variant C "Liste" with variant A's tiles as
the head of the Übersicht; every screen in layout C, `docs/design-sketches/orga`). Every screen is a pushed screen
inside the tab frame (Orga active); on a wide screen the column is centred, there is no desktop design. Everything
comes from `createAdmin` (`app/data/admin.ts`) through `stores/orga.ts`; the database refuses anybody but an admin
("Das kann nur die Orga."). Admins never read chats: nothing on these screens shows a message. Wording: `copy/orga.ts`.
Frame (layout C, `docs/design-sketches/orga`): every sub-screen sits in `OrgaScreen`
(`components/orga/Screen.vue`): the layer's top bar (`UiTopBar`) with the round glass back button (a button,
not a link: `shell.back`, to the same place as before), then the large title (`shell.title`) with, where the screen has
one, a mono eyebrow over it (`orga.eyebrow`). A screen whose subject is its content — a member, a weekend, an invite
code — puts a short title in the bar instead ("Mitglied", "Wochenende", "Einladung") and has no large title; a report
has its reason as the large title (`orgaReport.reason`) under the eyebrow "Meldung · offen". Under the head the content
stacks in `lg` gaps.
Groups (`OrgaGroup`; `bare` for content that brings its own group): a mono eyebrow label with its count at the end, one row group (`fill`
with a hairline edge, inset hairlines between the rows) and a caption under it (`caption`, `inkMuted`). Rows: a row
high, a face or an icon in `inkFaint` on the left, the name in Geist (no serif italic), the sub line in mono `inkFaint`,
counts and marks at the end, the ghost chevron where a row leads somewhere; an ended or banned row is dimmed. Badges
(`OrgaBadge`, `tone` quiet / accent / error) are mono uppercase marks: what is live or wants attention (Gastgeberin, aktiv) on
`accentSoft`, a ban on `errorSoft` in `error`, every other a hairline ring; the word is the badge, never colour alone.
One shared set: all Orga components live in `components/orga/` (`OrgaScreen`, `OrgaState`, `OrgaSegments`, `OrgaGroup`,
`OrgaRow`, `OrgaBadge`, `OrgaBanSheet`, `OrgaConfirm`, `OrgaCalendar`, `OrgaQr`, `OrgaUsage`, `OrgaWeekendForm`); the
date helpers are `format.ts` (device-local time) and `dates.ts` (UTC calendar days of the content screens).
Actions: no orange. One ink pill per screen is the main action, a secondary one is a quiet pill, and a destructive one
stands alone at the foot as a text button in `error` with its sentence under it. The confirmations (Widerrufen,
Beenden, the ban) are Libellus' `UiConfirm`: the question in the serif, the action in `error`, "Abbrechen" (quiet)
under it; the scrim, Escape and the system Back cancel.
States: loading is row-high placeholders in the skeleton wave (`<screen>.loading`); a failed load shows the sentence
in a banner and "Erneut laden" (secondary pill), `<screen>.loadError` and `<screen>.retry`. Geburtstage, Wochenenden
and Einladungen are the "Orga (content)" screens; the Übersicht links to them.

### Orga-Tab  (web: `components/shell/ShellTabBar.vue`, `middleware/auth.global.ts`, `stores/orga.ts`)
Purpose: the 4th tab, for admins only, and the guard on `/orga/**`.
Role: `my_role()` → `{ isAdmin, isHost }`, read once per signed-in member by the route middleware next to the profile
(`useOrgaStore().ensureRole()`), emptied on sign-out and when another member signs in. A failed read counts as no
admin (no tab, `/orga` closed) and is read again on the next navigation. Admin and host are set in the SQL editor;
there is no "Zur Orga machen" in the app.
Tab bar: admins get a 4th item "ORGA" (clipboard-with-check icon) after Profil; members keep three. Never locked by
the profile gate. Its dot (`accent`, like Friends') shows while a report is open (`overview.reportsOpen`, read again
on a tab change once the last read is a minute old); then the tab is announced "Orga, offene Meldungen".
Gate rules (added to "Tab bar and the profile gate"):
- `/orga` and `/orga/**`: an admin goes through, with or without a profile; anybody else → `/karte` (replace)
- signed in on `/`, `/sign-in`, `/sign-up`, `/verify`: an admin whose profile is not complete → `/orga` (instead of the
  wizard); everybody else as before. Karte and Friends stay locked for her as for anyone without a profile.
- a banned member (her old token refused, the profile load answers "Dein Konto ist gesperrt. Wende dich bitte an die
  Organisatorin.") is signed out on her next navigation → `/sign-in`, which shows that sentence in its banner
IDs: `tabs.orga`, `tabs.orgaDot`, `signIn.error`
Flow: none (a member: no tab, `/orga` → Karte; an admin without a profile: `/` → Übersicht): `web/tests/route-guard.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Übersicht  (web: `app/pages/orga/index.vue`, `components/orga/format.ts`)
Purpose: the Orga tab's root: what is going on, and the way into every section.
States: loading (five rows of the skeleton wave) · could not be loaded (the sentence in a quiet error block,
"Erneut laden" as a secondary pill) · content (read again each time the screen opens; what is there stays while it
reads; it comes in with `arrive` once after the placeholders, a revisit simply shows it)
Head (layout C, a Libellus tab like Friends): the mono date eyebrow ("Samstag · 3. Okt.") over the large title
"Orga", under the status bar (the page owns `bar-top`). Then six sections, each under a mono eyebrow:
- Heute (eyebrow, and at its end "<n> diese Woche ›", today included → `/orga/geburtstage`): each member whose
  birthday it is today (complete, not banned) as a raised card: her face (72), her name in the serif, "Geburtstag,
  wird 39", her town in mono (name → her member page) and, for the host only, "Gratulieren" as a small ink pill at
  the card's foot; nobody: a row in a group "Heute hat niemand Geburtstag." with the cake → `/orga/geburtstage`
- Kreis: the Profile's four figures, two by two between hairlines, each a link with its count (the counts stay, the
  owner's call): Mitglieder → `/orga/mitglieder`; Neu diese Woche → `?ansicht=neu`, with who they are under it
  ("Lena, Sophie und 14 weitere"); Profil unvollständig (members, not admins, still in the wizard) →
  `?ansicht=unvollstaendig`; Gesperrt → `?ansicht=gesperrt`. Neu diese Woche counts complete profiles of the
  last seven days, like Mitglieder and like the list its link opens (#48): a member still in the wizard is
  only Profil unvollständig, and the figure can never be the larger one.
- Gruppen (`OrgaGroupStats`, `orga.groupStats`; `admin_group_stats()`, owner decision 2026-10-23: the Orga sees only numbers about
  groups, communities and buddy reads, never a name): figures, two by two between hairlines, not links — Gruppen angelegt (private
  groups that exist), Neu in 30 Tagen, Buddy-Reads gestartet, Buddy-Reads beendet, Communities (public communities that exist),
  Communities (30 Tage), Mitglieder in Communities (active members across public communities) — and under them „Bestehende Gruppen,
  Communities und Buddy-Reads. Gelöschte zählen nicht mit.“ (a deleted group is gone with its reads, nothing keeps its number).
  Shown once the numbers are read; a failed read leaves them out. IDs: `orga.groupStats`, `orga.groupStat.<key>` (`groups`,
  `last30`, `started`, `finished`, `communities`, `communitiesLast30`, `communityMembers`) and `orga.groupStatValue`; tests
  `web/tests/admin-group-stats.test.ts`, `admin.test.ts`, `components/orga-group-stats.test.ts`, pgTAP
  `admin_group_stats_test.sql`.
- Nächstes Wochenende (eyebrow, and "Alle Wochenenden ›" → `/orga/wochenenden`): the next one as a raised card —
  its title in the serif, dates · place in mono, the faces of up to five who are going and "<n> dabei" → 
  `/orga/wochenenden`; none: a row "Gerade ist kein Wochenende geplant."
- Sicherheit: a group with Meldungen (the `accentSoft` count pill while one is open, else "neueste <when>" or
  "nichts offen") → `/orga/meldungen` and Protokoll ("Zuletzt: Nina, heute, 15:42" or "Noch nichts eingetragen", in
  mono) → `/orga/protokoll`; **only on a day the sign-in mail had trouble** a row above the Protokoll, mail icon, "Mail" and
  in mono „Fallback heute 3×“ / „heute 1× nicht gesendet“ / both with " · " (`orga.rowMail`, `admin_mail_status`: since midnight Berlin time) → `/orga/protokoll`
- Einladungen: a group with Codes "<n> aktiv" (not revoked, not expired, not used up) → `/orga/einladungen`
- Profile: a group with "Genres, Drinks & Hobbys" (the stack mark) → `/orga/auswahl` (`orga.rowOptions`)
"Gratulieren" (host only) → the conversation she already has with that member, else `chat.hostOpen(memberId)` opens one
(starts with "Die Gastgeberin hat dieses Gespräch begonnen.") → `/friends/<id>`. Refused: the chat layer's sentence in
`error` under the Heute section ("Diesem Mitglied kannst du gerade nicht schreiben.", …).
Counts come from `admin.overview()` (which counts the new members as complete profiles, #48); the last line
`admin.members()`, the faces from `admin.weekendAttendees(next)`.
IDs: `orga.screen` (`data-status`), `orga.date`, `orga.title`, `orga.loading`, `orga.loadError`, `orga.retry`,
`orga.birthday`, `orga.birthdayMember`, `orga.birthdayName`, `orga.congratulate`, `orga.noBirthday`, `orga.writeError`,
`orga.rowBirthdays`, `orga.rowMembers`, `orga.membersCount`, `orga.rowNew`, `orga.rowIncomplete`, `orga.rowBanned`,
`orga.rowNextWeekend`, `orga.rowWeekends`, `orga.rowInvites`, `orga.invitesActive`, `orga.rowReports`,
`orga.reportsCount`, `orga.rowLog`
Flow: none ("Gratulieren" opens a host conversation, the birthday lists): `web/tests/admin.test.ts`, `web/tests/orga-connection-views.test.ts`; the counts: `web/tests/admin.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Mitglieder  (web: `app/pages/orga/mitglieder/index.vue`, `[id].vue`, `components/orga/BanSheet.vue`)
Purpose: find a member, see what only the Orga sees, write to her (host), ban and unban (#25).
Frame (layout C, `docs/design-sketches/orga`): `OrgaScreen` as under "Orga (core)": the round glass back button
(→ `/orga`), the large title "Mitglieder"; while everybody is shown and nothing is searched, the mono eyebrow
"<n> im Kreis" over the title (`orga.eyebrow`).
List: the round search (the layer's quiet pill with the search mark in `inkFaint`: "Suchen"; name, address, city; asks
a quarter second after the last keystroke) and under it the filters as `UiSegmented` Alle · Unvollständig · Orga ·
Gesperrt (a radio group; the arrow keys move), and a second row of `UiPill`s: Alle · "Ohne Verbindung" (link mark) ·
"Nur eine" (completed profiles with none / exactly one accepted connection; `?ansicht=ohne-verbindung|eine-verbindung`;
in these views none of the segments is lit, the eyebrow reads "<n> ohne Verbindung" / "<n> mit einer Verbindung", a
caption under the list "Zählt nur angenommene Verbindungen. Offene Anfragen zählen nicht."; empty "Alle haben
mindestens eine Verbindung." / "Niemand hat genau eine Verbindung."). Every row of a completed, not banned member
ends in the link mark and her number of accepted connections (`orgaMembers.connections`, mono; 0 in `accentInk`).
The choice is in the address
(`?ansicht=unvollstaendig|orga|gesperrt`; `?ansicht=neu` is the complete members joined in the last seven days —
the Übersicht's figure and this list are the same members — labelled "Neu diese
Woche" with its count in the group's eyebrow, and a quiet pill "Alle" under the list to leave). One row group, by
name: face (`sm`), name in Geist (an admin without a name: her address), city in mono `inkFaint` (or her address), and
on the right, stacked, the marks: "Gastgeberin" (`accentSoft`) or "Orga", "verborgen" (an admin who hid her profile
from members), "gesperrt" (`errorSoft`) or "unvollständig" (a hairline ring). With a search the group's eyebrow reads
"Treffer" with the count; the count note under the list is gone (the eyebrow over the title says it).
"Alle" is everybody not banned. Empty (centred, `inkMuted`): "Niemand passt zu „…“." / "Niemand ist gesperrt." / "Alle
haben ihr Profil fertig." / "Diese Woche ist niemand dazugekommen.". A banned row is dimmed. Loading: six row-high
placeholders in the skeleton wave. A row → `/orga/mitglieder/<id>`.
Member (frame: the bar's short title "Mitglied" and the back button → the list; no large title): the head as in the
profile — her face (`xl`; greyed when banned), her name in the serif (an address, if she has no name), mono `inkFaint`
"<Alter> · <Stadt>" or "Profil unvollständig", the badges ("verborgen" as in the list) under it. Then:
- not banned, for the host only and only for a complete member who is not herself: two quiet pills side by side under
  the head, "Nachricht" (the chat mark) and, on her birthday, "Gratulieren" (the cake; for a screen reader "Zum
  Geburtstag gratulieren") → as "Gratulieren" on the Übersicht (`/friends/<id>`); refused: the sentence under the pills
  in `error`. (The group "Kontakt" with "Nachricht schreiben" is gone.)
- banned: the group "Sperre": Gesperrt seit (date, the lock), Von (who), Grund (if given, in mono under its
  label), "Sperre aufheben" (a row in ink, the open lock; the row reads "Sperre wird aufgehoben" meanwhile); caption
  "Mit <address> kann sich niemand neu anmelden, solange die Sperre gilt." "Sperre aufheben" → `unban` → the page shows
  her unbanned; she may sign in again, is back on the map and in the inboxes. Refused: the sentence under the group in
  `error`.
- "Konto": a row group: E-Mail (her address in mono under the label), Mitglied seit, Einladung (code in mono, its label
  under it), Geburtstag (full date or "fehlt"), Rolle ("Mitglied", "Orga", "Orga · Gastgeberin"), Meldungen über sie
  ("keine", "2", "2, 1 offen"; with reports → `/orga/meldungen?mitglied=<id>`, with the chevron); caption "Geburtstag
  und E-Mail sieht nur die Orga."
- "Verbunden mit" (count): who she is connected with, newest first (`admin_member().connections`; accepted only, a
  banned member is left out), a row group: face (`sm`), name, mono "seit 12. Okt. · Volume 2 gemeinsam" (the year only
  when not this one; a weekend with a title of its own reads as its title: "Weekend London gemeinsam"; without a shared
  weekend both sides: "Volume 1 × Weekend London") → her page. None: "Noch keine
  Verbindung." (muted). Caption "Nur für die Orga sichtbar. Nachrichten siehst du nie." Never a request, never a
  message. On a member's sheet, under „Verbinden“, one line: "Die Orga sieht
  Verbindungen, nie Nachrichten." (`member.orgaNote`).
- "Wochenenden" (count): her weekends, newest first, a row group, each a row (calendar mark, how it reads — "Volume 3", or
  "Weekend London" for a weekend with a title of its own —, "1.–3. Mai 2026" in
  mono, "· beendet" for a retired one) with "Entfernen" (a text button in `error`, trailing; aria-label „<Titel>“
  entfernen) → `admin.removeMemberWeekend` (waits; the row dims meanwhile; her last one may go, a weekend is not
  required) → the page is read again. None: "Noch bei keinem Wochenende" (muted). "+ Wochenende hinzufügen" (the last
  row, in ink) opens the choice in the same group: "Welches Wochenende?", the active weekends she does not have (as
  `admin.weekends()` orders them: upcoming soonest first, then past), each "+ <wie es heißt>" with its dates in mono →
  `admin.addMemberWeekend` (waits) → the choice closes, the list shows it; "Abbrechen" (a row in ink) closes it; all of
  them hers: "Sie ist schon bei allen Wochenenden eingetragen." Caption under the group: "Kommen über ihren
  Einladungscode. Was du hier änderst, steht im Protokoll." Refused (e.g. "Dieses Wochenende gibt es nicht mehr.", "Das
  kann nur die Orga."): the sentence under the group in `error`. The host: the one row "Bei allen Wochenenden dabei,
  als Gastgeberin", no count, no caption, no add, no remove.
- "Profil" (eyebrow): "Es fehlen noch: Geburtsdatum, Wohnort, …." while she is in the wizard; her profile in the Kacheln
  (`ProfileBody`: Lieblingsgenres, Hat mir nicht gefallen, Top 3, "Mehr über dich" and Über mich, with "Online" — her Instagram
  and Goodreads/READO — as the Orga sees every field; her weekends stand in their own group above), dimmed when
  banned; nothing filled in: "Sie hat noch nichts von ihrem Profil ausgefüllt."
- at the foot, alone, a text button in `error`: "<Vorname> sperren", under it "Sperrt das Konto und die
  E-Mail-Adresse. Lässt sich jederzeit aufheben."
The ban question (Libellus' `UiConfirm`, a card at the bottom over the scrim, like the block question): "<Vorname>
sperren?" in the serif, "Ihr Konto wird gesperrt: <Vorname> kann sich nicht mehr anmelden und verschwindet von der
Karte und aus den Friends der anderen. Ihre Daten bleiben erhalten.", "Ihre Adresse <address> wird für neue Anmeldungen
blockiert.", "Du kannst die Sperre jederzeit aufheben." (`inkFaint`), and in UiConfirm's default slot the layer's
field `UiField` "Grund (freiwillig)" (hint "Nur die Orga sieht ihn. Höchstens 500 Zeichen."); then "Sperren" (`error`,
busy while sent) and "Abbrechen" (quiet) under it. Esc, the scrim, the system Back or "Abbrechen" close it. "Sperren"
waits for the database: banned → the dialog closes, the page shows the ban. Refused: the sentence in `error` inside the
dialog, which stays: "Du kannst dich nicht selbst sperren." · "Die Gastgeberin kann nicht gesperrt werden." · "Die
letzte Organisatorin kann nicht gesperrt werden." · "Der Grund darf höchstens 500 Zeichen lang sein." (The button is
offered for everybody; the database decides.) Rises and leaves as every `UiConfirm` (Reduce Motion: at once).
What a ban does (database): signed out everywhere, every request with her old token refused, invisible to everyone at
once (map, sheet, inbox, chats), her address refused at sign-up; nothing is deleted. Her next screen signs her out
(see Orga-Tab), a new code is refused at "Verify" with "Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin."
IDs: `shell.back`, `shell.title`, `orga.eyebrow` (the frame); `orgaMembers.screen` (`data-status`, `data-view`),
`orgaMembers.search`, `orgaMembers.filter`,
`orgaMembers.filter.all|incomplete|admin|banned`, `orgaMembers.list`, `orgaMembers.row` (`data-member-id`),
`orgaMembers.name`, `orgaMembers.badgeHost`, `orgaMembers.badgeAdmin`, `orgaMembers.badgeBanned`,
`orgaMembers.badgeIncomplete`, `orgaMembers.badgeHidden`, `orgaMembers.empty`, `orgaMembers.showAll`, `orgaMembers.loading`,
`orgaMembers.loadError`, `orgaMembers.retry`; `orgaMember.screen` (`data-status`), `orgaMember.loading`,
`orgaMember.loadError`, `orgaMember.retry`, `orgaMember.name`,
`orgaMember.meta`, `orgaMember.badgeHost`, `orgaMember.badgeHidden`, `orgaMember.badgeBanned`, `orgaMember.ban`, `orgaMember.bannedAt`,
`orgaMember.bannedBy`, `orgaMember.banReason`, `orgaMember.unban`, `orgaMember.unbanError`, `orgaMember.write`,
`orgaMember.congratulate`, `orgaMember.writeError`, `orgaMember.account`, `orgaMember.email`, `orgaMember.joined`,
`orgaMember.invite`, `orgaMember.birthday`, `orgaMember.role`, `orgaMember.reportsRow`, `orgaMember.reports`,
`orgaMember.weekends` (the group), `orgaMember.weekend` (`data-weekend`), `orgaMember.weekendRemove`,
`orgaMember.weekendsNone`, `orgaMember.weekendsHost`, `orgaMember.weekendAdd`, `orgaMember.weekendPick`,
`orgaMember.weekendOption` (`data-weekend`), `orgaMember.weekendAllAdded`, `orgaMember.weekendCancel`,
`orgaMember.weekendError`, `orgaMember.profile`, `orgaMember.missing`, `orgaMember.banStart`; `orgaBan` (the dialog;
was `orgaBan.sheet`), `orgaBan.title`, `orgaBan.account`, `orgaBan.email`, `orgaBan.reason`, `orgaBan.error`,
`orgaBan.cancel`, `orgaBan.confirm`
Flow: `web/e2e/orga-core.spec.ts` (a fixture member banned: gone from another member's map, signed out on her phone,
her code refused, her address blocked; unbanned: all back); search and filters, herself and the host refused:
`web/tests/admin.test.ts`;
a weekend added and removed, both in the Protokoll: `supabase/tests/invite_weekends_test.sql`; the host's line: `supabase/tests/host_weekends_test.sql`
- [x] Web  - [ ] iOS  - [ ] Android

### Meldungen  (web: `app/pages/orga/meldungen/index.vue`, `[id].vue`)
Purpose: the reports queue and one report (#26). The chat behind a report stays private, also for the Orga.
Frame (layout C, `docs/design-sketches/orga`): `OrgaScreen` as under "Orga (core)": the round glass back button
(→ `/orga`), the large title "Meldungen".
List: `UiSegmented` Offen · Erledigt with their counts after the word in mono `inkFaint` (in the address:
`?status=erledigt`). One row group, newest first: the reported member's face (`sm`) and name in Geist, under it in mono
`inkFaint` "<Grund> · von <Vorname>" ("von anonym" once the reporter deleted her account) — done ones "Erledigt von
<Vorname>, <wann>" — and at the end when, in mono ("heute", "gestern", "1. Okt."), then the chevron. Under the group
the caption: "Den Chat dahinter kann niemand lesen, auch die Orga nicht." `?mitglied=<id>` (from her member page)
narrows it to her, with "Meldungen über <Name>" and "Alle Meldungen zeigen" (a small quiet pill). Empty (centred):
"Nichts offen" / "Wenn ein Mitglied jemanden meldet, steht es hier." · "Noch nichts erledigt" / "Erledigte Meldungen
bleiben hier stehen, mit Namen und Datum." Loading: three row-high placeholders in the skeleton wave. A row →
`/orga/meldungen/<id>`.
Report (frame: the back button → the list; the mono eyebrow "Meldung · offen" or "Meldung · erledigt" (`orga.eyebrow`)
over the reason as the large title, `orgaReport.reason`; the separate "Grund" row is gone). Then:
- the reported member, one row in its own group: her face (`sm`, greyed when banned), her name, mono `inkFaint` "Erste
  Meldung über <Vorname>" / "<n> Meldungen über <Vorname>", the "gesperrt" mark (`errorSoft`) when she is; the whole row
  → `/orga/mitglieder/<id>` (the row "Profil ansehen" is gone, `orgaReport.viewProfile` is the row)
- when done, the group "Ergebnis": one row with a check, "von <Name> · heute, 15:41" (and under the group "<Vorname> ist
  gesperrt. Ihre Daten bleiben erhalten." if she is)
- the facts, a group without a label: Gemeldet von (her full name, or "anonym" with "Die Melderin hat ihr Konto
  gelöscht." under the label), Zeitpunkt, and Wo: "Aus einem Chat gemeldet", "Beitrag gemeldet" or "Über das Profil gemeldet"
- about a Feed post (`orgaReport.post`): the section „Beitrag“ with who may see it (and „Ausgeblendet“), the text when she reported it
  (`orgaReport.postExcerpt`, in a fill box) and, if it changed, the text now (`orgaReport.postBody`), also for a friends-only post; or
  „Der Beitrag wurde gelöscht. Hier steht, was gemeldet wurde.“; the buttons „Beitrag ausblenden“ / „Beitrag wieder einblenden“
  (`orgaReport.hidePost` / `unhidePost`) and „Beitrag löschen“ (`orgaReport.deletePost` → `UiConfirm` `orgaReport.deleteConfirm`),
  `orgaReport.postError`; each is in the Protokoll (`post_hidden`, `post_unhidden`, `post_deleted`). The list row's line starts with „Beitrag ·“.
- about a Feed comment (F2, `orgaReport.comment`): the same section named „Kommentar“ (with „Ausgeblendet“), the text when she reported it (`orgaReport.commentExcerpt`), if it
  changed the text now (`orgaReport.commentBody`), or „Der Kommentar wurde gelöscht. Hier steht, was gemeldet wurde.“; „Kommentar ausblenden“ / „Kommentar wieder einblenden“
  (`orgaReport.hideComment` / `unhideComment`), „Kommentar löschen“ (`orgaReport.deleteComment` → the same `deleteConfirm`), `orgaReport.commentError`; in the Protokoll as `comment_hidden`,
  `comment_unhidden`, `comment_deleted`. „Wo“ reads „Kommentar gemeldet“, the list row starts with „Kommentar ·“.
- "Notiz" (eyebrow): her note as a quote in the serif (or "Ohne Notiz." plain, `inkMuted`), under it the plain line
  "Der Chat bleibt privat. Niemand kann ihn öffnen, auch die Orga nicht." (or, for a report from a profile, "Die Orga
  sieht nur den Grund und die Notiz."); the lock mark is gone.
Open: "Erledigt" (the ink pill, full width) with "Wird mit deinem Namen und dem Datum abgelegt." under it → optimistic:
the Ergebnis with her name (or her address without a profile) and now shows at once, the button goes; refused → back,
the sentence in a banner. Then "Nachricht an <Vorname>" (quiet pill, host only, not for a banned member) → her
conversation or `hostOpen` → `/friends/<id>`; "<Vorname> sperren" (a text button in `error` at the foot, not when she is
banned) → the ban question (see Mitglieder, `UiConfirm`). A ban does not close the report.
IDs: `shell.back`, `shell.title`, `orga.eyebrow` (the frame); `orgaReports.screen` (`data-status`, `data-segment`),
`orgaReports.segment`, `orgaReports.segment.open|resolved`,
`orgaReports.about`, `orgaReports.showAll`, `orgaReports.list`, `orgaReports.row` (`data-report-id`),
`orgaReports.name`, `orgaReports.when`, `orgaReports.sub`, `orgaReports.empty`, `orgaReports.loading`,
`orgaReports.loadError`, `orgaReports.retry`; `orgaReport.screen` (`data-status`, `data-resolved`),
`orgaReport.loading`, `orgaReport.loadError`, `orgaReport.retry`,
`orgaReport.reported`, `orgaReport.bannedBadge`, `orgaReport.viewProfile`, `orgaReport.result`,
`orgaReport.resolved`, `orgaReport.reason` (the large title), `orgaReport.reporter`, `orgaReport.at`, `orgaReport.note`,
`orgaReport.origin`, `orgaReport.originTitle`, `orgaReport.privacy`, `orgaReport.resolve`, `orgaReport.resolveError`,
`orgaReport.write`, `orgaReport.writeError`, `orgaReport.ban`
Flow: `web/e2e/orga-core.spec.ts` (a report from a chat shows no message of it; a deleted reporter reads "anonym";
"Erledigt" stores Nina and the time)
A report about one message of a group (G8, D7; the Feed's and the chat's „Melden“ in a group's message bar, on others' messages only): the row's first words are „Nachricht in einer Gruppe“, the reason is the row's title as usual. The report (`orgaReport.message`): the title „Nachricht in einer Gruppe“ (`orgaReport.message`), the words as they were when she reported it under „Text bei der Meldung“ (`orgaReport.messageExcerpt`: the text, or „Foto“, „GIF“, „Sprachnachricht“, a book card as the Feed words it), the group named as „Gruppe „<Name>““ (`orgaReport.messageGroup`, „· Ausgeblendet“ after it when hidden), and the privacy line „Die Orga sieht nur diese eine Nachricht, den Grund und die Notiz. Die Gruppe selbst bleibt zu.“ Hide or show it again (`orgaReport.hideMessage` „Ausblenden“ / `orgaReport.unhideMessage` „Wieder einblenden“, with the note that the others read „Von der Orga ausgeblendet.“ and the sender still sees it with that hint); the Protokoll has both. A deleted message is marked (`data-deleted`) and reads „Die Nachricht gibt es nicht mehr. Hier steht, was gemeldet wurde.“ Nothing else of the group is reachable from the report.
- [x] Web  - [ ] iOS  - [ ] Android

> **Groups in Meldungen and the Protokoll (2026-10-23, owner decision):** a reported group message shows the Orga its words, reason, note
> and author, and neither the group's nor the book's name: the row says „Nachricht aus einem Gruppenchat“, the detail's title the same
> (`orga.report.message.title`, `fromMessage`) or, for a chapter comment (the excerpt starts „Kapitel 7“ / „Das ganze Buch“, no book title), „Kommentar
> aus einem Buddy-Read“ (`titleBuddyRead`, `fromBuddyRead`). `admin_report` has no `group_name`; the Protokoll's `message_hidden` /
> `message_unhidden` read „hat eine Nachricht von <Name> ausgeblendet“ with no group in the detail.

### Protokoll  (web: `app/pages/orga/protokoll.vue`)
Purpose: what the Orga changed (#26). The database writes each line; reading is not logged; no member's words in it.
Frame (layout C, `docs/design-sketches/orga`): `OrgaScreen` as under "Orga (core)": the round glass back button
(→ `/orga`), the large title "Protokoll".
Content: newest first, a quiet timeline grouped by day: each day a section (`orgaLog.month`) under a mono eyebrow
("heute · 7. Okt.", "gestern · 6. Okt.", "3. Okt.", with the year when it is not this one). Each line has the time in
mono `inkFaint` on the left ("15:41", all `orgaLog.when` holds) and the sentence on the right, "<Vorname> <was>" (her
first name in medium Geist, else her address, else "Jemand"; no icons), a hairline between the lines (`LOG_ACTIONS`):
`weekend_created` hat „…“ angelegt · `weekend_updated` hat „…“ bearbeitet · `weekend_retired` hat „…“ ausgeblendet ·
`weekend_restored` hat „…“ wieder eingeblendet · `invite_created` hat den Code … erstellt · `invite_revoked` hat den
Code … widerrufen · `member_banned` hat … gesperrt (with "· Grund: …", in mono `inkFaint` under the sentence) ·
`member_unbanned` hat die Sperre von … aufgehoben · `report_resolved` hat eine Meldung über … als erledigt markiert ·
`profile_hidden` hat sich für Mitglieder ausgeblendet · `profile_shown` ist für Mitglieder wieder sichtbar ·
`member_weekend_added` hat <Name> zu „<Wochenende>“ hinzugefügt · `member_weekend_removed` hat <Name> aus
„<Wochenende>“ entfernt (the weekend's title as it was, from the line's detail) · `option_added` hat „…“ zu den
Genres (Drinks, Hobbys) hinzugefügt · `option_renamed` hat „<alt>“ in „<neu>“ umbenannt · `options_reordered` hat die
Genres neu geordnet (one line while she keeps ordering the same list) · `option_retired` hat „…“ aus den Genres
entfernt · `option_restored` hat „…“ wieder in den Genres aufgenommen. · Feed: `post_pinned` hat einen Beitrag von … angepinnt · `post_unpinned` … gelöst · `post_hidden` … ausgeblendet · `post_unhidden` … wieder eingeblendet · `post_deleted` … gelöscht · `comment_hidden` hat einen Kommentar von … ausgeblendet · `comment_unhidden` … wieder eingeblendet · `comment_deleted` … gelöscht (each with the post's or comment's first words as they were, from the detail's `excerpt`). · Anmelde-Mail (no actor: the bold name is „Anmelde-Mail“, written by the mail hook, docs/plans/mail-fallback.md): `mail_fallback` „Anmelde-Mail ging über Brevo raus: Resend-Limit erreicht“ (or „… Resend hat nicht gesendet“) and `mail_failed` „Anmelde-Mail konnte nicht gesendet werden: weder Resend noch Brevo“, each with a mono `inkFaint` line under it: what each provider answered, name, status, word ("Resend 429 daily_quota_exceeded · Brevo 201 sent"); never the code or the address, no link. Every fallback is a line. The target as it was named then; gone:
"ein gelöschtes Mitglied". A ban or unban line, a hide or show line and a weekend line → the member, a resolved report →
the report, a Profil-Auswahl line → `/orga/auswahl?liste=<kind>` (the whole line is the link). 50 lines a page; "Ältere laden" (secondary pill) while a full page came back
(the page before the oldest line). Under it: "Hier steht, was die Orga tut. Was Mitglieder einander schreiben, steht nie
darin." Empty (centred): "Noch nichts eingetragen" / "Sobald die Orga etwas ändert, steht es hier." Loading: five
row-high placeholders in the skeleton wave.
IDs: `shell.back`, `shell.title` (the frame); `orgaLog.screen` (`data-status`), `orgaLog.list`, `orgaLog.month` (a day),
`orgaLog.entry` (`data-action`),
`orgaLog.text`, `orgaLog.when`, `orgaLog.more`, `orgaLog.moreError`, `orgaLog.caption`, `orgaLog.empty`,
`orgaLog.loading`, `orgaLog.loadError`, `orgaLog.retry`
Flow: `web/e2e/orga-core.spec.ts` (the ban with its reason, the unban and the resolved report, as the journey's last step; a removed genre: `web/tests/options.test.ts`)
- [x] Web  - [ ] iOS  - [ ] Android

### Profil-Auswahl  (web: `app/pages/orga/auswahl.vue`, `stores/options.ts`, `data/options.ts`)
Purpose: the genres, drinks and hobbies members pick from in the wizard and in Profil bearbeiten (owner's test
round 2), kept by the Orga in `profile_options` instead of the app's code. Name: "Profil-Auswahl" (the row on the
Übersicht says what is in it: "Genres, Drinks & Hobbys").
Frame (layout C): `OrgaScreen`: the round glass back button (→ `/orga`), the large title "Profil-Auswahl", the
lead "Was Mitglieder in ihrem Profil antippen können. Die Reihenfolge hier ist die im Profil."
States: loading (six row-high placeholders in the skeleton wave) · could not be loaded (the sentence, "Erneut laden") ·
content: a segmented choice Genres · Drinks · Hobbys with the number offered in mono (`?liste=genre|drink|hobby`,
replaced in the address, genre by default); under "Angeboten" (eyebrow, the count at its right) one row group in
the order members see: each row the label and, in mono under it, how many profiles have it ("noch niemand", "1
Mitglied", "12 Mitglieder"), at its right ↑ and ↓ (44 × 44 each, the chevron mark turned, `inkFaint`; ↑ disabled on
the first, ↓ on the last, `inkGhost`); then "Andere" (muted, "mit eigenem Wort · immer am Ende", not a button); then
"+ Neues Genre" / "Neuer Drink" / "Neues Hobby" in ink. Under it, while there are any, "Entfernt" (eyebrow, count):
the retired options, muted, with how many still have each and "Wieder anbieten" at the right in `accentInk`, and the
note "Bleibt bei denen, die es schon haben, und zählt weiter für Vorschläge. Neu wählen kann es niemand."
Actions → result:
- ↑ / ↓ → the row moves at once (`admin_move_profile_option`, sent in order); refused → it moves back and the sentence
  stands in a banner over the list
- "Neues Genre" → a sheet of that title, the field "Bezeichnung" (≤ 40, focused), "Hinzufügen" (disabled while
  blank) → added at the end of the list (its key made from the label and never changed); refused → the sentence
  under the field: "Das gibt es in dieser Liste schon." (also "Andere") · "Bitte gib eine Bezeichnung ein." · "Die
  Bezeichnung darf höchstens 40 Zeichen lang sein."
- a row → a sheet "Genre bearbeiten": "Bezeichnung" with the label (hint "So steht es im Profil, auch bei allen, die
  es schon gewählt haben."), "Speichern" renames it on every profile; under it "Entfernen" (danger). "Entfernen"
  reads how many have it right then: nobody → retired at once (the sheet closes, the row goes to "Entfernt"); else the
  sheet closes and `UiConfirm` asks "Wird von <n> Mitgliedern genutzt. Trotzdem entfernen?" ("1 Mitglied"), "Bei
  ihnen bleibt „<Label>“ im Profil stehen. Neu wählen kann es niemand mehr.", "Entfernen" / "Abbrechen". Retired: no
  longer offered in the wizard or Profil bearbeiten (a member who has it still sees it there, chosen, after the
  offered ones), shown with its label on every profile, still counted by matching; nothing is deleted
- a row under "Entfernt" → offered again at the end of its list; refused while an offered option has its label
  ("Das gibt es in dieser Liste schon.", in the banner)
Every change is a line in the Protokoll. Members read the lists (cached on the device, read fresh once a session and
when the genre or "Mehr über dich" form opens); only admins change them (RLS, `admin_*` functions).
IDs: `options.screen` (`data-status`), `options.kind.<genre|drink|hobby>`, `options.offered`, `options.row`
(`data-key`), `options.open` (the label, the row's button), `options.up`, `options.down`, `options.other`, `options.add`, `options.retiredGroup`,
`options.retired` (`data-key`), `options.error`, `options.addSheet` (`.action`, `.cancel`), `options.addLabel`,
`options.addError`, `options.editSheet` (`.action`, `.cancel`), `options.editLabel`, `options.editError`,
`options.remove`, `options.confirm` (`.confirm`, `.cancel`), `options.loading`, `options.loadError`, `options.retry`
Flow: none (Nina adds a genre, a member picks it in Profil bearbeiten, removing it asks first,
she keeps it): `web/tests/options.test.ts`, `supabase/tests/profile_options_test.sql`
- [x] Web  - [ ] iOS  - [ ] Android

## Profil-Assistent

The first-run profile wizard (#7, #8, #9) and its edit mode. Seven steps and a done screen at
`/profil/assistent/<step>`, step ∈ `about`, `photo`, `weekends-genre`, `top`, `hate`, `bio`, `more`, `done`. The
only one is required: "Über dich" (name, birthday, city). **The profile is created when she leaves it** (test round 8:
the wait for the database moves from the last step to this one: `complete_profile()`), the gate opens, and every step
after it is a bonus with "Überspringen" (photo, genres, Lieblingsbücher, Hat mir nicht gefallen, Über mich, Mehr über
dich) and stays open to a complete profile: Mein Profil's card "Profil vervollständigen" resumes the wizard at the first
one she left empty. The last one, "Mehr über dich", ends the wizard ("Fertig" or "Überspringen"). Data
through `useWizardStore` (`app/stores/wizard.ts`) on top of `useProfileStore` and `app/data/profile.ts`;
copy in `app/copy/wizard.ts`. Flow: `web/e2e/wizard.spec.ts` (one journey: walk the steps, offline for two of them, skip two and finish from the card; iPhone 15,
WebKit, Geoapify stubbed); the rest is Vitest (`tests/profile-rules.test.ts`, `tests/draft.test.ts`, `tests/save-queue.test.ts`, `tests/cities.test.ts`).

**Never waits on the network (decided).** "Weiter" checks the step on the device (`app/data/checks.ts`, the
database's rules and sentences) and moves on at once; the step's write and `passStep` join a save queue
(`app/data/saveQueue.ts`) that sends them in order, one at a time, in the background, retrying after 1 s, 2 s, 4 s …
(at most 30 s; at once when back online, on `visibilitychange` and `pagehide`). Her answers live in a draft on the
device (`app/data/draft.ts`, localStorage per member) until the database confirms them, so a reload or a killed app
loses nothing; the draft wins over the stored profile for what the forms show and where the wizard resumes. The
queue survives a reload too. The only wait is leaving „Über dich“ (the profile is created), and a bonus step's
last one only empties the queue. Edit mode (Profil bearbeiten) uses the same
queue: its writes are flagged `edit`, show on the profile at once, and a refusal puts the stored profile back
(`web/e2e/edit-optimistic.spec.ts`). A native port keeps the same three pieces
(e.g. a small SQLite/UserDefaults queue and draft).

### Wizard chrome  (web: `app/pages/profil/assistent/[step].vue`, `app/components/wizard/WizardFrame.vue`, `WizardPreview.vue`)
Purpose: the frame every step shares: where she is, how she moves on.
Frame (layout C, the owner's direction B of `docs/design-sketches/assistent`, "Dein Profil wächst mit"): on top her
profile as the others will see it, growing while she answers (see "Vorschau" below); under it the step's form as a
sheet (`surfaceSheet`, the sheet radius and shadow rising onto the page): the step's name as a mono eyebrow (its
heading) with the progress beside it as seven dots (passed `ink`, the current one a short `accent` bar, ahead
`inkGhost`), the lead (`body`, `inkMuted`), the fields. The footer continues the sheet: the quiet status line, the
primary ink pill (`UiButton`, full width), the tertiary as a plain text button („Überspringen“ under „Weiter“ on every step but
Über dich; Libellus has no onboarding, so the placement is Bookretreats' own: the quiet plain button under the primary one).
The back button is the layer's round glass button, pinned top left over the preview (none on the first step, and none on the
step after Über dich: that one is done).
States: step (preview, eyebrow + dots, lead, form, footer) · saves waiting for a connection (a calm line over the buttons,
"Wird gespeichert, sobald du wieder online bist.", grey dot, `role="status"`, no modal) · a write refused after she
moved on (banner with the database's sentence + "Zu „<Schritt>“" leading there) · finishing (taps ignored, the label
stays, no spinner; after 400 ms the line "Einen Moment, dein Profil wird fertig …") · banner (a sentence for the
whole step) · profile could not be loaded (banner + "Noch einmal versuchen")
Actions → result:
- `/profil/assistent` → the wizard store's `reached`: `resumeStep` (the first step not yet passed, or required
  and empty; `done` once complete) on the stored profile with her draft laid over it, so a step left offline
  counts as passed. The gate sends incomplete members here. A complete profile lands on `done`; Mein Profil's card
  opens a step directly.
- "Weiter" on „Über dich“ of an unfinished profile → the checks, the write and `passStep('about')` are queued, then the
  queue is emptied and `complete_profile()` asked (the footer's „Einen Moment, dein Profil wird fertig …“ after 400 ms);
  refused → the list of what is missing with links, she stays; done → the photo step slides in, the profile is complete
- "Weiter" → the step checks its form on the device; something wrong → the sentence under its field (or a
  banner), the first one scrolled into view, she stays; all well → its write and `passStep(step)` are queued
  and the next step slides in at once (no request awaited, < 300 ms with the slide's exit)
- a queued write the database refuses anyway (a rule the device cannot check, e.g. a place outside Germany) →
  on whatever step she is: banner with its sentence and "Zu „<Schritt>“"; on that step the sentence stands under
  its field with her answers still in it; sending the step again (or skipping an optional one) clears it.
  Nothing is dropped. An error the server does not explain is tried five times, then shown the same way
  ("Da ist etwas schiefgegangen. Bitte versuch es noch einmal.").
- "Überspringen" (every step but `about`: `photo`, `weekends-genre`, `top`, `hate`, `bio`, `more`) → what she typed on the step
  and never sent is dropped, `passStep(step)` is queued, → next step (on `more`: the wizard ends)
- the back chevron (every step but the first, and the one after Über dich) → previous step; what she typed stays in
  the draft
- an unfinished profile: a step ahead of `nextStep` typed in the address bar → `nextStep`; `done` before completion →
  `nextStep`. A complete profile may open any bonus step (that is how the card resumes), `done`, but not `about`:
  that one → Profil bearbeiten with its first row's sheet open (`/profil/bearbeiten?feld=<row>`)
Motion (docs/MOTION.md, Wizard step): preview and sheet leave 24 pt to the left and fade over `exit`, the next
step comes in from 24 pt to the right over `standard`, mirrored on the way back; the back button and the footer
stay. The current dot stretches into its bar (and the last one shrinks back) over `standard`, no overshoot. Reduce
Motion: the step changes at once.
Accessibility: when a step has slid in, its title takes the focus, so a screen reader announces the new step.
Taps on the footer while the steps slide are ignored (the form on screen is not the new step's yet).
Edge cases: the progress is read "Schritt n von 7" (`role="progressbar"`, and as hidden text); offline while finishing → banner "Keine
Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist." (the queue keeps trying on its own); a
refused write uses the data layer's sentence; a step reloaded mid-way shows the draft; a draft on a phone whose
profile was completed elsewhere is dropped. Her typing in a step that is still sliding in keeps the focus (the
title only takes it otherwise).
Primary button press (`UiButton`, docs/MOTION.md, Press): scale 0.97 over `instant` while the finger is on it, no
colour flash; Reduce Motion: at once.
IDs: `wizard.back`, `wizard.progress`, `wizard.title`, `wizard.content` (`data-step`), `wizard.next` (`data-pressed`
while pressed, `aria-busy` while finishing), `wizard.tertiary`, `wizard.status` (`data-kind`: `offline`,
`finishing`, `none`), `wizard.refusal`, `wizard.refusalSentence`, `wizard.refusalGo`, `wizard.error`,
`wizard.loadError`, `wizard.retry`
Flow: `web/e2e/wizard.spec.ts`; what an empty step says: `web/tests/profile-rules.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Vorschau  (web: `app/components/wizard/WizardPreview.vue`, on `ProfileBody.vue`)
Purpose: the top of every step: her profile as the others will see it,
drawn from her draft over the stored profile, so what she types stands there at once. The same parts as Mein Profil and the member sheet (the facts
sheet, the shelf, Hat mir nicht gefallen), so it looks exactly like them. Each step shows the head and only the part it fills
(nothing said twice):
- Über dich, Über mich: the full head, centred: her face (`xl`, initials until there is a photo), her name, "<age> ·
  <town>" in mono capitals, her words in the serif italic. Missing pieces are quiet bars (`fillStrong`); on Über mich
  the bars for her words are `accentSoft` (the part this step fills).
- Foto: the same head; her face is the step's own button (StepPhoto puts it there, `#wizard-preview-face`).
- Genres, Lieblingsbücher, Hat mir nicht gefallen, Mehr über dich: a short head (face `md`, name, "<age> · <town>" in a row)
  and the step's part: "Liest" with her genres (an `accentSoft` bar until she picks one) · "Lieblingsbücher" with her books and the missing ones of the first three as dashed outlines (`ProfileBody` `addTop="slots"`) ·
  Hat mir nicht gefallen (one dashed cover place while empty, the row of covers otherwise) · her emojis and the facts (Liest · language, Trinkt, Hobbys,
  Instagram, Goodreads; her SuB and her series wait for the end, so the long form is not pushed a screen down).
Covers: a book she picked from the search shows the suggestion's cover at once (`useBookCovers`, through the
function); a book her profile already keeps shows its stored cover; otherwise the generated cloth.
IDs: `wizard.preview` (`data-step`), `wizard.previewName`
- [x] Web  - [ ] iOS  - [ ] Android

### Step 1 · Über dich  (web: `app/components/wizard/StepAbout.vue`)
Purpose: name, date of birth ("Geburtstag") and the city (spec 4.2 fields 1, 2, 4), and, optionally, a second place ("Zweiter Ort (optional)", Zweitwohnsitz / "zweite Heimat", test round 10).
States: empty · filled · searching ("Suche …") · results · no results ("Kein Ort in Deutschland gefunden.") ·
search down · picked (check mark in the field)
Actions → result:
- "Geburtstag" is the platform's date picker (native `type="date"`: the wheel on iOS, the calendar on Android) drawn
  as the layer's field (`UiField`: the small label, the value in the input size, one rule that lights in the accent),
  the whole field opens the picker; `min`/`max` from `birthDateRange()` (99 until tomorrow … 18 today, on the German day). The quiet
  line under it, once the date makes her 18–99: "Damit bist du <age>. Die anderen sehen dein Alter und deinen
  Geburtstag, das Jahr nur die Orga."; before that only the second sentence. Required (`aria-required`). Name and city are drawn the
  same way (the city with the search mark, a check once picked); the results stand under it as a row group.
- city typed (≥ 2 letters) → Geoapify's autocomplete is asked 150 ms after the last keystroke (earlier requests
  aborted, late answers ignored); only without a key (dev, CI) does Photon answer instead (slower). With a
  key, a failing Geoapify (error, 429) is reported, never handed to Photon (#47: the privacy policy names
  Geoapify alone). Results show name and region (the state, "Niedersachsen"; namesakes in one state also the
  county; Photon: "Landkreis Stade, Niedersachsen"); under them the caption "Ortssuche: © Geoapify · ©
  OpenStreetMap" (or "© Photon"), both links. Tapping one picks it. Typing over a picked city un-picks it.
- second place: under the Wohnort, a dashed "Zweiten Ort hinzufügen" (`wizardAbout.city2Add`, the same shape as
  the books' and authors' add buttons) opens a second `CityField` — the same search, its own words ("Zweiter Ort
  (optional)", the hint "Auch dort setzen wir deinen Punkt ein Stück daneben. Du kannst den zweiten Ort jederzeit
  entfernen."), "Entfernen" (`wizardAbout.city2Remove`) in its label row takes it away again. Optional: the step
  stays "nur das Nötigste" for everybody who has one place.
- "Weiter" → checked on the device, then `saveAboutYou({ name, birthDate, city, city2 })` (`birthDate` ISO `YYYY-MM-DD`) is queued. The stored places are
  sent back unchanged when she did not pick another, so neither pin moves; the second place left out leaves it
  alone, `city2: null` (the sheet's "Entfernen") clears it.
Edge cases (exact copy):
- empty name: "Bitte gib deinen Namen ein." · empty date: "Bitte gib dein Geburtsdatum ein." · not a whole date:
  "Bitte gib dein Geburtsdatum vollständig an." · no picked city: "Bitte wähle deinen Ort aus der Liste."
  (wizard only; checked before sending)
- out of range (picked or typed past `min`/`max`): "Bitte gib ein Geburtsdatum an, mit dem du zwischen 18 und 99 Jahre alt bist." · name length:
  "Dein Name braucht 2 bis 40 Zeichen." (checked on the device first, the database's sentences) · outside
  Germany: "Bitte wähle einen Ort in Deutschland." (database only; comes back as a refused write)
- search down (Geoapify failing with a key, or Photon without one): "Die Ortssuche antwortet gerade nicht. Bitte versuch es gleich noch einmal."
- hint under the city: "Wir speichern nur den Ort und setzen deinen Punkt auf der Karte ein Stück daneben."
- the same place twice: "Das ist schon dein Wohnort. Zwei gleiche Orte sind einer." (`samePlace`: the two names
  folded, so case, accents and the spaces around them do not count; the database drops a duplicate too — matched
  with `matching_fold`, the rule the matching already uses for a shared city — so nothing is stored twice)
- sentences go as soon as the field they are about changes
Native note: the result list is a combobox (arrow keys, Enter, Escape on web); a native port uses its search
field with suggestions.
Beruf (optional, between name and birthday): `UiField` "Beruf", placeholder "z. B. Buchhändlerin", hint "Steht unter
deinem Namen. Bis zu 60 Zeichen, kann leer bleiben."; over 60: "Dein Beruf darf höchstens 60 Zeichen lang sein."
The city search is its own component (`CityField`), shared with Profil bearbeiten's Wohnort sheet; it names its
own ids and test ids per field (`testid`/`name`: the Wohnort keeps `wizardAbout.city`/`wizard-city`, the second
place is `wizardAbout.city2`/`wizard-city2`), so two of them on one page never share an id.
IDs: `wizardAbout.name`, `wizardAbout.nameError`, `wizardAbout.job`, `wizardAbout.jobError`, `wizardAbout.birthDate`, `wizardAbout.birthDateError`,
`wizardAbout.city`, `wizardAbout.cityResult`, `wizardAbout.cityError`, `wizardAbout.searchError`,
`wizardAbout.attribution`, `wizardAbout.error`, `wizardAbout.city2Add`,
`wizardAbout.city2` (+ `.city2Result`, `.city2Error`, `.city2Remove`, `.searchError`, `.attribution`)
- [x] Web  - [ ] iOS  - [ ] Android

### Step 2 · Foto  (web: `app/components/wizard/StepPhoto.vue`, `components/photo/PhotoCrop.vue` (the dialog) over the base's `UiImageCrop`)
Purpose: an optional photo (spec 4.2 field 0); without one her initials stand for her.
Frame: in the wizard her face is the button at the top of the preview (`xl`, a small ink camera badge); the sheet
holds the notes and the two ways to change it ("Anderes Foto" quiet, "Foto entfernen" danger, `UiButton` `md`).
In edit mode the face stands on top of the form.
States: initials (the `initialsAvatar` fill and letters, from the name she typed even before it is saved; the line
"Bis dahin stehen deine Initialen für dich. Das reicht auch, wenn du lieber ohne Bild dabei bist.") · cropping ·
uploading (wizard: "So sehen dich die anderen.", a turning arc around the photo, "Dein Foto wird gespeichert …")
· waiting for a connection (the arc stands, "Dein Foto wird gespeichert, sobald du wieder online bist.") · stored
("Dein Foto ist gespeichert.") · picked, not yet saved (edit mode: "So sehen dich die anderen. Mit „Speichern“
wird es übernommen.") · removal pending ("Dein Foto wird entfernt. Dann stehen deine Initialen für dich.")
Actions → result:
- "Foto wählen" (the primary button while there is no photo) or a tap on the avatar → the system picker
  (`accept="image/*"`) → the crop screen
- crop: the picture under a round mask over the square; drag (one finger or mouse) to move, pinch / wheel /
  slider / − + to zoom (1–4×); the picture always covers the square. "Übernehmen" → the square is cut out,
  scaled to at most 1024 px (never up) and encoded as JPEG (quality 0.86) on the device; "Abbrechen" or
  Escape → back. The crop is a modal: the app behind it is inert, its title has the focus, focus returns after.
  A rotated phone keeps the same crop, scaled to the new square.
- "Anderes Foto" → picker again; "Foto entfernen" → pending removal (or the picked one is dropped)
- wizard: "Übernehmen" in the crop → the JPEG is queued at once (`uploadAvatar`, kept as a data URL so a reload
  does not lose it) and uploads in the background; "Foto entfernen" → `removeAvatar()` queued. "Weiter" and
  "Überspringen" go on at once either way.
- edit mode: "Speichern" → `uploadAvatar(jpeg)` or `removeAvatar()` if something changed, queued like the
  wizard's (the JPEG as a data URL) and shown on `/profil` at once; "Speichern" returns immediately.
Edge cases: a file the browser cannot decode: "Dieses Bild können wir nicht öffnen. Bitte wähle ein anderes.";
storage refusals: "Bitte wähle ein Foto im Format JPEG oder WebP." / "Das Foto ist zu groß. Es darf höchstens
2 MB haben." (cannot happen after the resize, kept for safety)
Native note: PHPicker / photo picker, then the same crop math (the base's `utils/imageCrop.ts`, checked by its `tests/image-crop.test.ts`).
IDs: `wizardPhoto.avatar`, `wizardPhoto.initials`, `wizardPhoto.photo`, `wizardPhoto.file`, `wizardPhoto.note`,
`wizardPhoto.change`, `wizardPhoto.remove`, `wizardPhoto.uploadRing`, `wizardPhoto.uploadState` (`data-state`:
`saving`, `waiting`, `saved`, `none`), `wizardPhoto.avatarError`, `wizardPhoto.error`, `wizardCrop.dialog`,
`wizardCrop.confirm`, `wizardCrop.cancel` (the area and the zoom are the base's, found by role: the group „Bildausschnitt …“, the slider „Zoom“, the buttons „Vergrößern“ / „Verkleinern“)
- [x] Web  - [ ] iOS  - [ ] Android

### Step 3 · Genres  (web: `app/components/wizard/StepGenres.vue`)
Purpose: her favourite genres, any number, none included (spec 4.2 field 5); skippable. **Her weekends are no part of the
wizard** (test round 8): they come from her invite code (and the Orga), never from her, so there is nothing to choose and no
step shows them; they stand on Mein Profil ("Wochenenden" in the facts) and in Profil bearbeiten (read-only, with the code to redeem
another). The step keeps its key `weekends-genre` (what `profiles.wizard_step` and the drafts know it by).
Name: "Deine Genres"; lead "Was du am liebsten liest. Such dir so viele aus, wie du magst, oder lass es für später."
States: genre pills under "Lieblingsgenres" (Libellus' `UiPill`: a hairline pill, ink when chosen; multi-select, **no
maximum**; hint "So viele, wie du magst" under the pills): the Orga's genres in its order (Profil-Auswahl; read fresh when the
step opens), then a genre the Orga removed that she still has (chosen; let go, it is not offered again), then "Andere" ·
"Andere" selected opens the "Dein Genre" field (≤ 40) · footer „Weiter“ and „Überspringen“
Actions → result: "Weiter" → checked on the device (her own word for Andere), then queued: `setGenres(genres, other)` (in the
order picked; `other` only with "Andere"; an empty selection stores no genre). "Überspringen" stores nothing. Nothing on this
step waits for the network. Same in Profil bearbeiten. Each genre chip is a toggle (`aria-pressed`). Selecting "Andere"
scrolls to the "Dein Genre" field and focuses it; unselecting it hides the field (the database drops the wording).
Edge cases (exact copy): "Andere" without words: "Bitte schreib dazu, welches Genre du meinst." (checked on the device, the
database's sentence) · a repeat or an unknown key (not reachable from the screen; the database's sentences): "Jedes Genre
kannst du nur einmal wählen.", "Bitte wähle Genres aus der Liste." (`profiles_genres_count` keeps only "no null among
them": the database has no maximum, migration `20270316120000_onboarding_optional.sql`) · the reason sentence for shared genres says three
and „und mehr“ ("Ihr lest beide gern Lyrik, Young Adult, Romance und mehr"), and the matching normalises the lists
(docs/matching/scoring.md, "Many genres").
Genre labels: Literarische Fiktion, Klassiker, Krimi & Thriller, Fantasy & Science-Fiction, Romance,
Historischer Roman, Sachbuch, Biografie & Memoir, Lyrik, Young Adult, Andere.
IDs: `wizardGenres.genre.<key>` (`aria-pressed`), `wizardGenres.genreHint`, `wizardGenres.genreError`, `wizardGenres.other`,
`wizardGenres.otherError`, `wizardGenres.error`
Flow: `web/e2e/wizard.spec.ts` (four genres, no limit; a code's weekend is not on the
step, it stands on her profile)
- [x] Web  - [ ] iOS  - [ ] Android

### Step 4 · Lieblingsbücher and Step 5 · Hat mir nicht gefallen  (web: `app/components/wizard/StepBooks.vue`, `BookRowsInput.vue`)
Purpose: up to ten favourite books and up to ten she could not stand, both skippable ("Überspringen"; since #158 a list of
none to ten, favourites included, and test round 8 gave the favourites their „Überspringen“) (spec 4.2 fields 6, 7). The same list component serves "SuB-Leichen" (0 to 10) in "Mehr über dich"; it stands
on its own (`min`, `max`), so a page can embed it.
States: one quiet box per book (`fill`, hairline edge): the cover (the picked suggestion's or the one kept, else the generated cloth), the title in the
serif (`callout`, two lines at most), the author under it (`subhead`, `inkMuted`, one line; only from a picked
suggestion), a ✕ to take the book out (the ones after it move up). The Lieblingsbücher always show three places: the
ones not filled yet are numbered dashed outlines ("Titel" in `inkFaint`). After the last book, while every place is
taken and fewer than ten stand there: "Buch hinzufügen" (a dashed row, plus mark): it opens one more place and its search
palette; closing the palette without a pick takes the empty place away again. At ten books the button is replaced by
"Zehn Bücher sind genug, mehr passen nicht in diese Liste." A line under the list: "Noch 2 Lieblingsbücher" (Lieblingsbücher
with fewer than three: a nudge, never a rule; "Noch 1 Lieblingsbuch" for one) at the start, the count "4 von 10" at the
end (shown as soon as a book stands there). There is no reordering: the order is the one she entered them in. There is no
author field (the owner's test round 2): a book found keeps its author, a title taken as typed is saved alone. Nothing is
typed in the box: a tap opens the search palette (see "Buchsuche"). The place's button is named "Buch <n>, Titel: <Titel>,
von <Autor>". Focus comes back to the place when the palette closes; after a tap without its focus ring (the ring is for the
keyboard: Return in the palette, or the next key, shows it). The group's name ("Lieblingsbücher" / "Hat mir nicht gefallen") is only for
screen readers: the step's title says it.
Actions → result: ✕ → the book goes, the rest move up, the open places stay three (Lieblingsbücher). "Weiter" / "Speichern" →
`setBooks(kind, rows)` queued: rows without a title are left out, the order is kept, the list replaces the old one.
Both can be skipped.
Edge cases (exact copy): more than ten (not reachable from the screen): "Höchstens zehn Bücher pro Liste." · lengths: "Jedes Buch braucht einen Titel mit höchstens 120 Zeichen." (device first, the database's sentence; a
suggestion's author is cut to 80, so "Der Name der Autorin oder des Autors darf höchstens 80 Zeichen lang sein." is the
database's only)
IDs: `wizardTop.title` (the place's button), `wizardTop.remove`, `wizardTop.author` (the author's line in the
button), `wizardTop.add` („Buch hinzufügen“), `wizardTop.full`, `wizardTop.need`, `wizardTop.count`, `wizardTop.booksError`,
`wizardTop.error`; `wizardHate.*` and `wizardMore.sub.*` alike
- [x] Web  - [ ] iOS  - [ ] Android

### Buchsuche  (web: `app/components/wizard/BookSearchPalette.vue` on the UI layer's `UiSearchPalette`, from `BookRowsInput.vue`, `app/data/bookSearch.ts`, `stores/wizard.ts`; server: `supabase/functions/books/`)
Purpose: in every book list (Lieblingsbücher, Hat mir nicht gefallen, SuB-Leichen; wizard, Profil bearbeiten, and the "+" on Mein Profil's
shelf) a place is filled by
searching, so she need not remember the author. A pick fills title, author and cover; free text stays possible.
Frame (layout C, the owner's pick A of `docs/design-sketches/buchsuche`: Libellus' search palette): a tap on a
place opens the palette over the page, which stays put behind it, blurred and veiled (`veil`). The palette is a raised
card (`surfaceRaised`, radius `xl`, the `palette` shadow, hairline edge) standing `sm` above the keyboard (Libellus'
`paletteLift`; `floatBottom` off the edge without one), never taller than the room under the status bar. At its
bottom the query row (`size-query`): the search mark in the accent, the field (`callout`, placeholder "Titel
suchen", starting with the place's title), a round clear button while there is text, a hairline, "Abbrechen". Above
it, nearest first: „„<Text>“ so eintragen“ (a pencil, `inkMuted`), then the suggestions, best first, each Libellus'
search row: the cover (`sm`), the title in the serif (`body`, two lines at most), the author (`caption`,
`inkFaint`), the year in mono (`meta`), a round hairline + (the whole row is the target); at the far end "Nichts
dabei? Dann trag den Titel einfach so ein." (`footnote`, `inkFaint`). Before two characters: "Tippe einen Titel, wir
suchen das Buch dazu." While the first answer is on its way: three waiting rows (Libellus' skeleton wave), which say nothing for the typing
pause and a `quick` more, then fade in (a quick answer shows no skeleton); a newer search under way dims the old rows
(60 %). Nothing found: "Nichts gefunden. Du kannst den Titel einfach so
eintragen." under the „so eintragen“ row.
Pattern: the field is a WAI-ARIA combobox (`aria-autocomplete="list"`, `aria-expanded`, `aria-controls`,
`aria-activedescendant`) with a `listbox` ("Vorschläge") of `option`s, each suggestion read as "<Titel>, von
<Autor>, <Jahr>". A polite status line says "3 Vorschläge" / "1 Vorschlag" / the none line. The palette is a modal
layer named "Buch <n> suchen": the page is inert, focus goes into the field in the opening tap (so the keyboard comes
up with it) and back to the place after. The field says it is a search, not a contact field (`type`, `inputmode` and
`enterkeyhint` "search", `name` and `id` with "search", `autocomplete`/`autocorrect` off), so iOS has less reason to
offer „Kontakt autom. ausfüllen“ in its accessory bar (it reads `name`, `id`, label and placeholder and ignores
`autocomplete="off"`; „Titel“ in the placeholder may still look like a contact's title to it — only a real iPhone
tells).
Keyboard (r10): the palette stands on the same keyboard reading as the sheets (`usePaletteKeyboard` on
`useKeyboardViewport`); where iOS pans the visual viewport to the query, the pan is counted, so its bottom stays `sm`
above the keyboard's edge and its top on the screen (it had floated by the pan, ~155 pt, its far rows out of reach).
The list is the one thing that scrolls (`overflow-y: auto`, `overscroll-behavior: contain`, `touch-action: pan-y`;
the card's `touch-action: none` sits only on its parts outside the answers). Flow:
`web/e2e/palette.spec.ts`; the iOS numbers step by step: `web/tests/ui-keyboard.test.ts`.
The list under a finger on iOS (r10, after 1.16.1): the query takes the keyboard while the palette is fully shown, and
only then does the palette rise and fade in (`UiSearchPalette`, as Libellus' search). It used to fade in from
`opacity: 0` (a Vue `<Transition>`, whose `enter-from` was on before the focus came): a field that takes the iOS
keyboard inside a layer that is transparent at that moment leaves that layer's scrolling list dead under the finger,
and the pan goes to the document — the page and a sheet behind the palette were dragged and snapped back (`pin`).
Measured in the iOS Simulator with real touches (an XCUITest driving a WKWebView, both on Mein Profil and in Profil
bearbeiten's Lieblingsbücher sheet): fading in from 0 for two frames is enough to break it, a fade after the keyboard
is up or a rise without the fade is not; neither `touch-action`, the reversed column, `overscroll-behavior`, the
lift, the clip, the veil, `inert`, the page's scroll lock nor any touch listener changes it. Android never had it.
Flow: `web/e2e/palette.spec.ts` (the focus with nothing transparent; a finger on the list taken by no
listener, the list scrolling while the sheet and the page stand still).
Search: from two characters (trimmed), after 220 ms without typing (Libellus' `SEARCH_DEBOUNCE_MS`); a newer query
aborts the one under way; an answer is remembered for the session (and ten minutes on the server). Two steps: the
function streams (`{q, stream: true}` → `text/event-stream`) Apple's rows as soon as Apple has answered (about 0.5 s;
`data: {items, partial: true}`), and the merged list when Open Library has too (about 0.9 s, up to its 3.5 s
timeout; `data: {items}`); one event only when there is nothing to show early (answer remembered, Apple failing or
resting, Open Library first). The palette shows Apple's rows at once (skeleton and dimming gone, the screen-reader
line waits for the full list), loading only the six nearest covers; the full list then takes their place in its
order **only while she has not touched the list** (a press on it, a scroll, an arrow key); once she has, the rows she
sees stay exactly where they are and only books she has not seen are appended at the far end (`mergeLate`). An empty
full answer never empties the rows shown; rows are keyed by book (title and author), not by position. The plain
JSON answer (`{q}`) still exists. The function asks Apple Books (German
storefront) and Open Library (German hint, last word as a prefix: "Leg" finds "Legend") and answers at most eight
rows, one per book (main title and first author): the title the query matches (an Open Library work: its German
edition's title where there is one), a genre-only subtitle ("Roman", "Thriller") and edition notes ("(Enhanced
Edition)") dropped, the first author (Apple's translators dropped; two Open Library authors as "A und B", more as
"A u. a."), the earliest year any source knows, Apple's cover before Open Library's. Ranked like Libellus: exact
title, title and author, title start, words; summaries, study guides and calendars last. Any failure is an empty
list: the palette never shows an error.
Actions → result: tap a suggestion → title and author filled (an unknown author leaves none), its cover goes with
the book, the palette closes, the step's error cleared · „… so eintragen“ or Return without a chosen row → the
title as typed (no author, no cover), closed · Arrow Up/Down move through the rows (up goes away from the field), Return takes
the chosen one · "Abbrechen", a tap on the page behind, a swipe down on the palette, Escape or the system Back → closed,
nothing changed.
Motion (docs/MOTION.md, Search palette): the palette rises `lg` and fades in over `sheet` with the veil (after the
query has the focus); both leave over `sheetExit`, a close mid-opening plays back from where it was; it rides up and
down with the keyboard on the keyboard's curve and follows a drag 1:1. Reduce Motion: a cross-fade over `standard`. Every row keeps its height when the palette is short (keyboard up): the list scrolls, a long title never
spills over the next row.
Saving: title (≤ 120) and author (≤ 80) as they stand, `setBooks`/`saveMore`. A picked suggestion hands its cover to
the data layer (`BookRow.coverSource` → `BookInput.coverSource`, = `BookSuggestion.cover`; typed text or a ✕ lets it
go): `setBooks` has the function keep our own copy once (`{store}` → a path in the bucket `covers`) and saves the
book with it; if that fails the book is saved without a cover. A list saved again without a source keeps the cover
the book already has (same title and author).
IDs: on the place's id `<screen>.title` (e.g. `wizardTop.title`, `wizardHate.title`, `wizardMore.sub.title`):
`<screen>.titlePalette`, `<screen>.titleQuery`, `<screen>.titleClear`, `<screen>.titleCancel`,
`<screen>.titleBackdrop`, `<screen>.titleSuggestions` (the list), `<screen>.titleTyped` („so eintragen“),
`<screen>.titleSuggestion` (a row), `<screen>.titleSuggestionCover`, `<screen>.titleSearching`, `<screen>.titleNone`
Flow: `web/e2e/edit-optimistic.spec.ts` (function stubbed in the browser); function and data layer:
`web/tests/books.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Step 6 · Über mich  (web: `app/components/wizard/StepBio.vue`)
Purpose: a short bio (≤ 300, optional).
States: the layer's text area (`UiTextArea`: a quiet filled box, the label on top, her words in the serif italic as
on her profile, the accent ring while it has the keyboard) with a "n/300" counter in mono under it
Actions → result: "Weiter" → `setBio(text)` (blank removes it) and `passStep('bio')` queued → "Mehr über dich".
"Überspringen" does the same without saving the text.
Edge cases: too long: "Dein Text darf höchstens 300 Zeichen lang sein." (cannot be typed, `maxlength`).
IDs: `wizardBio.text`, `wizardBio.counter`, `wizardBio.bioError`, `wizardBio.error`
In Profil bearbeiten it is the row "Über mich" and its sheet (`StepBio` in edit mode, see there). The wizard keeps it a
step of its own on purpose: "Über dich" is required and this one may be skipped, and two short steps read quicker on
a phone than one long one.
- [x] Web  - [ ] iOS  - [ ] Android

### Step 7 · Mehr über dich  (web: `app/components/wizard/StepMore.vue`, `BookRowsInput.vue`, `AuthorRowsInput.vue`, `AuthorSearchPalette.vue`, `app/data/more.ts`, `app/data/authorSearch.ts`, `app/copy/more.ts`)
Purpose: what else she likes to tell, all optional (owner's decision after Nina's test), stored structured (keys for
the suggestions, free text only for "Andere") for a later matching by field; and the step that completes the profile.
Title "Mehr über dich", lead "Alles freiwillig. Was du hier erzählst, macht es leichter, ins Gespräch zu kommen."
Primary "Fertig", tertiary "Überspringen".
Fields, in order (each under a mono eyebrow, or as the layer's `UiField`):
- "Lieblings-Serien & Filme", hint „Such sie bei TMDB heraus, bis zu zehn passen hinein.“: none to ten, no minimum (test round 8)
  (`ScreenRowsInput`, see "Serien & Filme (TMDB)" below). Nothing is open at the start, only „Serie oder Film
  hinzufügen“.
- "SuB-Leichen", hint "Bücher, die zu lange ungelesen rumliegen.": a list of up to ten books, exactly like Lieblingsbücher / Hat mir nicht gefallen (`BookRowsInput`, shared by every book list, with the book search,
  see "Buchsuche"; stored as `books` kind `sub`)
- "SuB-Höhe" (after the SuB-Leichen; `FieldSubSize`, shared with Profil bearbeiten's sheet), hint „Wie viele ungelesene Bücher liegen
  bei dir? Schätzen reicht.“: one range as a `UiPill` `radio` — unter 20 · 20–50 · 50–100 · 100–200 · 200+ (lower bound
  inclusive: 20 is „20–50“; a second tap lets it go) — and a `UiField` „Oder genau“ (numeric keyboard, placeholder
  „z. B. 87“, hint „Mit einer Zahl wählt sich der Bereich von selbst.“). Typing a number lights the range it falls in
  (the number wins); tapping another range empties a number that does not belong to it. Stored as `profiles.sub_range` +
  `sub_count` (0–9999; the range follows the number: the check `profiles_sub_count_matches`). Not a number or over
  9999: „Die Zahl deiner ungelesenen Bücher muss zwischen 0 und 9999 liegen.“ (test ids `wizardMore.subRange.<key>`,
  `wizardMore.subCount`)
- "Lesesprache": pills Deutsch · Englisch · Gemischt (`UiPill` `radio`), a radio group (`aria-checked`); a tap on
  the chosen one clears it
- "Lese-Format" (`FieldReadingFormat`): pills Print/Buch · eBook · Hörbuch, any number (hint „Mehrere sind möglich“);
  `profiles.reading_formats` (keys print, ebook, audio); `wizardMore.format.<key>`
- "Auto-Buy-Autor:innen" (after the Lese-Format; `AuthorRowsInput` + `AuthorSearchPalette`, see "Auto-Buy-Autor:innen
  (Open Library)" at the end), hint „Von wem kaufst du jedes Buch, ohne vorher reinzuschauen? Bis zu zehn, oder lass das
  Feld leer.“: none to ten names in the book lists' box — the initials avatar where a book has its cover, the name in
  the serif, under it her best-known work (telling two same-named authors apart) or „von dir eingetragen“ for a typed
  one. „Autor:in hinzufügen“ (`.add`) opens one place and the search; a place whose search she closes again is none; ✕
  (`.remove`) takes one out; the count „3 von 10“ (`.count`); a full list says „Zehn Autor:innen sind genug, mehr passen
  nicht in diese Liste.“ (`.full`). Stored as `autobuy_authors` (`set_autobuy_authors`); ids `wizardMore.author.*`
  (`.name`, `.remove`, `.add`, `.count`, `.full`, `.authorsError`, and the palette's `.nameQuery`, `.nameSuggestion`,
  `.nameTyped`, `.nameSearching`, `.nameNone`, `.nameCancel`).
- "Drink der Wahl": pills of the Orga's drinks (Profil-Auswahl; seeded Kaffee · Matcha · Tee · Red Bull) · Andere, any number
  (hint "Mehrere sind möglich"; r4-quick removed the cap of three); "Andere" opens "Dein Drink" (placeholder
  "z. B. Chai Latte", ≤ 40)
- "Top 3 Lieblings-Emojis": one field, placeholder "z. B. 📚☕🌿", hint "Bis zu drei, mit der Emoji-Tastatur."; read as
  characters the way a person counts them (grapheme clusters), spaces ignored, a repeat once; each must be exactly
  one emoji (a ZWJ family, a skin tone, a flag and a keycap each count as one)
- "Hobbys": pills of the Orga's hobbies (Profil-Auswahl; seeded Laufen · Yoga · Wandern · Radfahren · Schwimmen ·
  Kochen · Backen · Reisen · Handarbeit · Musik · Fotografie · Garten · Malen · Tanzen) · Andere, any number (hint
  "Mehrere sind möglich"; r4-quick removed the cap of five); a drink
  or hobby the Orga removed that she still has stands after them, chosen;
  "Andere" opens "Dein Hobby" (placeholder "z. B. Podcasts", ≤ 40)
- "Haustiere" (after the Hobbys; `FieldPets`): emoji pills 🐶 Hund · 🐱 Katze · 🐰 Kaninchen · 🐦 Vogel · 🐠 Fisch · 🐴 Pferd ·
  🦎 Reptil and „Keine“ (hint „Mehrere sind möglich“); the emoji is decoration (`aria-hidden`), the word the label. „Keine“
  is an answer of its own and stands alone: it lets the animals go and an animal lets it go (the check
  `profiles_pets_none_alone`). `profiles.pets` (dog, cat, rabbit, bird, fish, horse, reptile, none); `wizardMore.pet.<key>`.
  An empty list is not answered, `none` is „Keine“.
- "Online", lock icon, "Sehen nur Mitglieder, mit denen du verbunden bist.": six fields in the order Goodreads ·
  READO · Fable · Bookie · Instagram · TikTok (`PlatformField`, shared with Profil bearbeiten's link sheet); each field has a heading with its mark (`PlatformMark`, a monogram square) and its name (`wizardMore.<platform>Heading`), since "Name" alone does not say where.
  Fable and Bookie, like Goodreads, take "Link zu deinem Profil" (Fable: "fable.co/fabler/…", hint "Fable kennt keine Namen, nur den Link zu deinem Profil."; Bookie, since 1.10.1, takes a name like READO: label "Dein Name oder Link", "@deinname", hint "Dein Name bei Bookie oder der Link zu deinem Profil."; a pasted https://links.bookietheapp.de/profile/<name> becomes the bare name, an old bookie.de link stays a link). Goodreads is
  "Link zu deinem Profil" (hint "Goodreads braucht den Link, ein Name allein führt nirgends hin."): the link to her
  profile, stored as given (trimmed): http(s):// or the host first, on goodreads.com only (www./m. too), no blanks,
  ≤ 200 (`goodreadsProblem`, `public.goodreads_problem()`; a legacy name ≤ 40 stays as it was, a reado.app link is
  refused with "Das ist kein Link zu Goodreads. Trag den Link zu deinem Profil dort ein."). The others are "Dein Name
  dort" ("@deinname"): typed with or without @, or a pasted profile address; stored as the bare name (the database's
  normalisers, mirrored in `app/data/more.ts`). **Chips** (`LinkChips`): while a platform's field is empty and another
  holds a name, up to two chips "@name übernehmen" under it (names the platform would not take are left out; never
  into Goodreads); a tap fills the field, nothing is filled in by itself.
Actions → result: "Fertig" → the form checked on the device (`checkMore`); all well → one queued write
(`saveMore`: the profile fields, `setBooks('sub')`, `setHandles`) and `passStep('more')`, then the one wait of the
wizard: the queue is emptied, `completeProfile()`, profile reloaded → `done` (typically < 300 ms; "Einen Moment,
dein Profil wird fertig …" only after 400 ms). "Überspringen" does the same without saving anything of the step. A
write refused on the way → its banner, no completion; offline → "Keine Verbindung. Bitte versuch es noch einmal, wenn
du wieder online bist." In Profil bearbeiten every field of it is a row with a sheet of its own (see there).
Edge cases (exact copy, under the field; device first, the database's sentences): "Bis zu drei verschiedene Titel,
jeder höchstens 120 Zeichen lang." · "Bis zu drei verschiedene Emojis, nur Emojis." · "Bitte schreib dazu, welchen
Drink du meinst." · "Dein Drink darf höchstens 40 Zeichen lang sein." · "Bitte schreib dazu, welches Hobby du
meinst." · "Dein Hobby darf höchstens 40 Zeichen lang sein." · "Das ist kein Instagram-Name. Erlaubt sind Buchstaben,
Ziffern, Punkt und Unterstrich, bis zu 30 Zeichen." · "Dein Goodreads-Eintrag darf höchstens 40 Zeichen
lang sein." · "Das ist kein Link zu Goodreads. Trag den Link zu deinem Profil dort ein." · (database only, P2 puts
them under their fields) "Das ist kein READO-Name. Erlaubt sind Buchstaben, Ziffern, Punkt, Unterstrich und
Bindestrich, bis zu 40 Zeichen." · "Das ist kein Link zu einem Fable-Profil. Trag den Link ein, so wie fable.co/fabler/dein-name-123456789." · "Das ist kein Bookie-Name. Erlaubt sind Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich, bis zu 40 Zeichen, oder der Link zu deinem Profil." · "Das ist kein TikTok-Name. Erlaubt sind Buchstaben, Ziffern, Punkt und
Unterstrich, 2 bis 24 Zeichen, am Ende kein Punkt." · "Dein Beruf darf höchstens 60 Zeichen lang sein." · the book rows' sentences as on Lieblingsbücher; not reachable from the screen (database only): "Wähle mindestens einen Drink.", "Bitte wähle Drinks aus der Liste.", "Jeden Drink kannst du nur einmal wählen.", "Wähle mindestens ein Hobby.",
"Bitte wähle Hobbys aus der Liste.", "Jedes Hobby kannst du nur einmal wählen.", "Bitte wähle Deutsch, Englisch oder
gemischt.". Completion refused → the database's sentence, e.g. "Für dein Profil fehlt noch: Geburtsdatum und
mindestens drei Lieblingsbücher.", and one row per missing piece leading to its step ("Name ergänzen", "Geburtsdatum
ergänzen", "Wohnort ergänzen", "Genres wählen", "Genre beschreiben", "Lieblingsbücher eintragen"; never a weekend,
never anything of this step).
IDs: `wizardMore.screen.title` (each place; with `.add`, `.remove`, `.kind`, `.need`, `.count`, `.full`, `.screensError`; the palette
`wizardMore.screen.titleQuery|Suggestion|Typed|None|Palette`), `wizardMore.sub.title`,
`wizardMore.sub.author`, `wizardMore.sub.booksError`, `wizardMore.language.<de|en|mixed>` (`aria-checked`),
`wizardMore.drink.<key>` (`aria-pressed`), `wizardMore.drinksHint`, `wizardMore.drinkOther`,
`wizardMore.drinkOtherError`, `wizardMore.emojis`, `wizardMore.emojisHint`, `wizardMore.emojisError`,
`wizardMore.hobby.<key>` (`aria-pressed`), `wizardMore.hobbiesHint`, `wizardMore.hobbyOther`,
`wizardMore.hobbyOtherError`, `wizardMore.onlineNote`, `wizardMore.<goodreads|reado|fable|bookie|instagram|tiktok>` (`…Error`, `…Chip`), `wizardMore.error`, `wizard.missing`, `wizard.missingSentence`,
`wizard.missing.<field>`
Flow: `web/e2e/wizard.spec.ts`; the step's fields and checks (a fourth drink, a wrong handle, skipped): `web/tests/more.test.ts`, `web/tests/profile.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Fertig  (web: `app/components/wizard/WizardDone.vue`)
Purpose: the end of the wizard; the map is open now (spec 4.1 U5).
States (layout C, direction B): the sheet of the steps is gone and her profile stands there whole: "Dein Profil
steht" (mono eyebrow, `accentInk`, the screen's heading) and "So sehen dich die anderen." over the head and body of
Mein Profil (`ProfileHead`, `ProfileBody` with everything: facts, her shelf, series and films, Hat mir nicht gefallen; for the
host "Bei allen Volumes dabei, als Gastgeberin"), scrolling. Fixed at the bottom over a hairline: "Die Karte ist
jetzt für dich offen. Du siehst, wer sonst bei deinen Volumes dabei war, und kannst die Ersten anschreiben." (`caption`,
`inkMuted`), the push offer, "Zur Karte" (the ink pill).
Actions → result: "Zur Karte" → `/karte`. The profile was reloaded before this screen, so the gate is open
without a reload. Reached only with a complete profile; `/profil/assistent` leads here from then on.
IDs: `wizardDone.screen`, `wizardDone.title`, `wizardDone.card` (her profile), `wizardDone.name`, `wizardDone.meta`,
the body's own `profile.*` ids inside the card (`profile.genre`, `profile.weekendsHost`, …), `wizardDone.toMap`,
`wizardDone.push`, `wizardDone.pushEnable`, `wizardDone.pushLater`, `wizardDone.pushError`, `wizardDone.pushInstall`
Push offer (#18; `components/push/PushOfferCard.vue`, `place="done"`): above "Zur Karte", one raised card (never a
dialog; `surfaceRaised`, `raised` shadow, hairline edge; the same card in Friends) — browsers only ask after a tap
(iOS strictly), so sign-up ends with that tap. A bell in the accent, "Nichts verpassen" (`body`, medium), "Erfahre
gleich, wenn dir jemand schreibt oder sich mit dir verbinden möchte, auch wenn die App zu ist." (`caption`), the quiet
pill "Benachrichtigungen aktivieren" (`wizardDone.pushEnable`: one tap → the browser asks →
subscribed on this device; the card goes, whatever she answers; a failure shows the data layer's sentence in
`wizardDone.pushError` and the card stays) and the plain "Später" (`wizardDone.pushLater`: the card goes, nothing is
asked). Either way the Friends prompt counts as settled (`trappist.pushPrompt.<id>` = `dismissed`), so she is never asked
twice; Einstellungen still has the switch. Shown only while push is possible here and off (device state `off`) and
the app has a VAPID key. On an iPhone in Safari outside the home-screen app (state `install`) the card is a quiet line with a bell
instead, the existing "Auf dem iPhone geht das nur in der App vom Home-Bildschirm." (`wizardDone.pushInstall`, no
button, no link, not settled). Blocked, unsupported, already on: nothing. Rules: `web/tests/push-prompt.test.ts` (the offer on
the done screen).
- [x] Web  - [ ] iOS  - [ ] Android

### Buchblatt  (web: `components/profile/BookSheet.vue` over `MemberSheet.vue`, `ProfileShelf.vue` `openable`, `data/bookLinks.ts`, `copy/bookSheet.ts`)

A tap on a book of another member's profile (Lieblingsbücher `profile.top`, „Hat mir nicht gefallen“ `profile.hateBook`; not SuB-Leichen, not on Mein Profil, not in the Orga's member detail) opens a `UiSheet` over the profile sheet:
`book.sheet` (title „Buch“, „Fertig“ closes, `book.sheet.action`), the cover large (`xl`), `book.title`, `book.author` („von <Autorin>“), the Klappentext under „KLAPPENTEXT“ when known (`book.blurb`, paragraphs kept) and one button `book.open`:
**„In <App> öffnen“**, `<App>` the **viewer's** own app from her own links, first of Goodreads → READO → Fable → Bookie (StoryGraph is not one of the six links a member can enter, so it is not in the list); no link: „Bei Open Library ansehen“.
The link is `target="_blank" rel="noopener noreferrer"` (never opened directly), so the system may hand it to the installed app; the line under it says so.

- What each app takes (curl, 2026-10-13): **Goodreads** `goodreads.com/book/isbn/<ISBN>` redirects to the book (200); without an ISBN `goodreads.com/search?q=<Titel Autorin>`. **READO** (`reado.app`) answers every request with a Cloudflare challenge (403), no book or search URL could be verified: the link is `reado.app/de`. **Fable** `fable.co/search?q=` answers 200 but ignores the query: `fable.co`. **Bookie** has no public book or search URL: `bookie.de/de`. Open Library: `openlibrary.org/isbn/<ISBN>`, else `openlibrary.org/search?q=`. Only Goodreads and Open Library therefore lead to the book itself; the other three open the app.
- Data: a book picked from the search saves its ISBN (Open Library's `isbn`, a German 13-digit one first) and Klappentext (Apple's `description` as plain text, ≤ 2000 characters) with the title (`books.isbn`, `books.blurb`; `set_books` strips the ISBN to digits, keeps what she has when the list is saved again without them; `member_profile` and `export_my_data` carry both). Typed and older books have neither: the sheet shows what exists, the link searches. No backfill. Open Library's own descriptions and Google Books are not asked (the work record is another request per pick, Google would need a Datenschutz line for little gain).
- The sheet lies outside the profile drawer: while it is open the drawer is not dismissible (`:dismissible="!bookOpen"`), and the layer's sheet is `pointer-events-auto` (the drawer's lock sets `none` on `body`).
- Libellus has no book-detail sheet (its Book page is a route); this is the layer's `UiSheet` with Libellus' typography (eyebrow, body, large cover).
- Tests: `tests/book-links.test.ts` (priority, URLs), `tests/books.test.ts` (ISBN/Klappentext from the sources), `supabase/tests/book_isbn_test.sql`, e2e `map.spec.ts` (a book on a member sheet opens the viewer).

### Profil bearbeiten  (web: `app/pages/profil/bearbeiten/index.vue`, `app/components/profile-edit/`)
Purpose: edit a complete profile as one page of settings rows (Libellus' Profile → Account), a row opening one sheet
with just its field. Design: owner-approved mocks `shots/fabkho-r4-profile-mocks/{zeilen,sheet,kontaktbogen}-*`.
Frame (layout C): a pushed screen without the tab bar: the round glass back button floating top left (→ `/profil`,
always up), then Libellus' hero: her face in a ring (`xl`, `solid`; a tap opens the Foto sheet), her name (`title`),
her Beruf under it (`body`, `inkMuted`; left out without one) and the mono eyebrow "Profil bearbeiten"
(`profileEdit.title`).
States — five groups, each an eyebrow over an inset `UiRowGroup`, every field its own `UiRow` (icon, label, value,
chevron):
- Über dich: Foto (camera; "Foto gesetzt" / "Initialen") · Name (pencil) · Beruf (person; "Noch leer") · Geburtstag
  (cake; `UiDateRow`: "12. März 1990") · Wohnort (map) · Über mich (quote; her words in the serif italic, one line).
  Footnote: "Die anderen sehen dein Alter und deinen Geburtstag (12. März), das Jahr nur die Orga." (the day is hers).
- Lesen: Volumes (calendar; the count, "Alle" for the host) · Einladungscode einlösen (ticket; not for the host) ·
  Lieblingsgenres (star; the names, "Noch leer") · Lesesprache (translate; a compact `UiSegmented` DE · EN · Beides at
  the row's end, nothing lit while she has none) · Lese-Format (ebook; „Print/Buch, Hörbuch“, "Noch leer"; a sheet of
  the chips).
- Bücher: Lieblingsbücher (heart) · Hat mir nicht gefallen (slash) · SuB-Leichen (stack): the first three covers (`xxs`, 24 px wide, 36 tall: 6 px of air above and below in the 48 px row, the row's height unchanged) and the
  count at the end, "Noch leer" without books · SuB-Höhe (stack; the number she gave, else the range „50–100“, "Noch leer";
  a sheet with the chips and the number field) · Auto-Buy-Autor:innen (read; the first three initials avatars (`xs`) and
  the count at the end, "Noch leer"; a sheet of the same list the wizard has, with the author search — `EditSheetAutobuy`;
  ids `profileEdit.autobuy`, `profileEdit.autobuyCount`, `profileEdit.sheet.autobuy.*`).
- Mehr über dich: Serien & Filme (eye; the first three posters from TMDB, `kind="screen"`, `xxs`, and the count) · Drink der Wahl
  (drop) · Hobbys (sun) · Haustiere (paw, a new icon of the layer; the animals' emojis, „Keine“ in words; a sheet of the
  emoji chips) · Lieblings-Emojis (heart; the emojis themselves).
- Externe Links: Goodreads · READO · Fable · Bookie · Instagram · TikTok (each with its `PlatformMark` in the row's lead slot; "@name", Goodreads her name from
  the link or "Profil", Fable and Bookie "Profil", "Noch leer"). Footnote: "Sehen nur Mitglieder, mit denen du verbunden bist."
Only for a complete profile (an incomplete one → `/profil/assistent`). The load error is an `ErrorBanner`.
The sheet (`EditSheet`, one `UiSheet`, `profileEdit.sheet`): Cancel · the row's title · **Sichern** (top right, the
action); body = just that field, from what is stored now (or what she had entered when the database refused it):
- Foto: the wizard's photo form (`StepPhoto`, edit mode): face (tap = choose), "Anderes Foto" / "Foto entfernen", the
  crop over the screen, Sichern sends the change.
- Name (≤ 40, `UiField`, "Vor- und Nachname"), Beruf (≤ 60, optional, hint "Freiwillig, bis 60 Zeichen. Steht unter
  deinem Namen.", placeholder "z. B. Lehrerin, Hebamme, Studentin"), Lieblings-Emojis (hint "Mit der Emoji-Tastatur.").
- Wohnort: the wizard's city search (`CityField`, shared with the wizard's step) **and the second place**
  ("Zweiter Ort (optional)", `wizardAbout.city2*`, removable like in the wizard; the row's value names both,
  "Freiburg im Breisgau · Greifswald"); only a picked place counts. The
  answers open straight under the field (top-anchored) and the field scrolls to the top of the sheet. With the keyboard
  up on iOS, every sheet's body ends at the visual viewport's bottom and the sheet's own surface goes on below it for
  three touch targets (r8: iOS 26's form accessory bar ‹ › ✓ is a pill over the keyboard, outside the visual viewport,
  that draws a snapshot of the page under it; the blurred list row behind it was the sheet's list reaching below the
  viewport). The answers' list goes 200 ms after the field loses the focus, so a
  tap on Abbrechen or Sichern is not lost to the sheet shrinking under the finger. In the wizard (`CityField` `room`) the
  field adds the keyboard's height as room under itself while it has the keyboard, so the page can scroll it to the top
  below the back button.
- Über mich: the wizard's `StepBio` (300 characters, counter).
- Lieblingsgenres (no cap, none included), Drink der Wahl, Hobbys (no cap): `UiPill`s from the Orga's lists
  plus "Andere" with her own word; a retired key she still has stays, chosen.
- Lieblingsbücher, Hat mir nicht gefallen and SuB-Leichen (0–10): `BookRowsInput`, the list editor of the wizard (its book
  search palette, „Noch 2 Lieblingsbücher“, „Buch hinzufügen“, ✕); a hint line under the title.
- Serien & Filme: `ScreenRowsInput`, the book lists' editor for series and films (below), hint „Bis zu zehn Titel, mit Poster. Darf auch leer bleiben.“;
  the sheet's ids are `profileEdit.sheet.screen.*`.
- Wochenenden: read-only, as rows ("Volume 3 · Okt. 2026", or "Weekend London · Okt. 2026"; host: one line "Als
  Gastgeberin bist du bei allen Wochenenden dabei."; none: "Noch kein Wochenende. Mit dem Code deines Wochenendes kommt
  es dazu."); the action says "Fertig".
- Einladungscode einlösen: the serif question "Warst du noch bei einem anderen Wochenende? Mit seinem Code kommt es
  dazu.", the field "Einladungscode" (placeholder "z. B. STILLE26"; upper-case keyboard) and "Einlösen"; the action says
  "Fertig".
- Each platform (`PlatformField`): Goodreads "Link zu deinem Profil" (hint "Goodreads braucht den Link, ein Name allein
  führt nirgends hin."), Fable / Bookie "Link zu deinem Profil" (a link to her profile; Fable's is cut down to its slug, Bookie's must lead to bookie.de), READO / Instagram / TikTok "Dein Name dort" ("@deinname"; an `@` or a pasted
  profile address is fine, the database keeps the bare name). **Chip** (`LinkChips`): while the field is empty and
  another platform holds a *name*, up to two chips "@name übernehmen" (a name the target platform would not take, e.g.
  a hyphen for TikTok, is left out; never into Goodreads, Fable or Bookie; never from a link entry). A tap fills the field, she
  still presses Sichern; the chips go once the field holds anything.
In the row: Geburtstag = `UiDateRow` (the native date picker laid over the row; `min`/`max` from `birthDateRange()`),
Lesesprache = compact `UiSegmented`; both save on change (the picker cleared → nothing is sent, the row keeps hers; a
day outside 18–99 → the database's sentence under the group, nothing is sent).
Actions → result:
- a row → its sheet; `?feld=<row>` opens that row's sheet once and cleans the address (old `/profil/bearbeiten/<section>`
  addresses redirect: photo → Foto, about → Name, bio → Über mich, weekends-genre → Lieblingsgenres, top, hate, more →
  Serien & Filme; unknown → the page). Mein Profil's „+“ on the Lieblingsbücher and the refusal link use it too.
- Sichern never waits: the field is checked on the device (the database's rules; a name is never empty, a city must
  be picked: the sentence stands under the field and the
  sheet stays), its write joins the same save queue as the wizard's (`useWizardStore.submitEdit`, one key per step:
  the write of a step carries the rest of that step as it stands), the stored profile shows it at once and the sheet
  closes, whatever the network does (tested with every write answering 2 s late). Cancel, swipe down and the system
  Back discard. No draft in edit mode.
- The database's answer comes later: a refusal puts the profile back and its sentence stands under that row's group
  (`profileEdit.refusal.<row>`: the sentence, "Zu „<Zeile>“" reopening the sheet with what she had entered and the
  sentence under its field, and "Schließen"); on Mein Profil the banner leads to the same sheet. Offline: the sheet
  still closes and "Wird gespeichert, sobald du wieder online bist." stands at the top (`profileEdit.saving`).
- "Einlösen" (or Return) → `redeemInvite(code)`, waited for (the button busy): the code's volume becomes hers (one use
  of the code, like a signup), the field empties and under it „Volume 3“ gehört jetzt zu deinem Profil."
  (`profileEdit.redeemDone`). Refused → the sentence under the field. Copy: blank "Bitte gib einen Einladungscode
  ein." · unknown "Diesen Einladungscode kennen wir nicht." · no weekend (an Orga code) "Dieser Code gehört zu keinem
  Wochenende. Frag die Orga nach dem Code deines Wochenendes." · already hers "Dieses Wochenende gehört
  schon zu deinem Profil." · revoked "Dieser Einladungscode gilt nicht mehr." · expired "Dieser Einladungscode ist abgelaufen."
  · used up "Dieser Einladungscode ist schon aufgebraucht." (the database's own wording).
Edge cases (exact copy, from the database, filed under the row's group after the fact): emptying name, date of birth,
city or all genres: "Name, Geburtsdatum, Wohnort und Genres gehören zu deinem Profil und können nicht leer bleiben."
· the Lieblingsbücher below three: "Mindestens drei Lieblingsbücher gehören zu deinem Profil." · Beruf over 60: "Dein
Beruf darf höchstens 60 Zeichen lang sein." Her volumes cannot be emptied by her (only the Orga removes one).
IDs: `profileEdit.back`, `profileEdit.hero`, `profileEdit.avatar`, `profileEdit.heroName`, `profileEdit.heroJob`,
`profileEdit.title`, `profileEdit.saving`, `profileEdit.loadError`, `profileEdit.group.<about|read|books|more|links>`,
rows `profileEdit.<photo|name|job|birthday|city|bio|weekends|invite|genres|top|hate|sub|screens|drinks|hobbies|emojis|
goodreads|reado|fable|bookie|instagram|tiktok>` (`profileEdit.languageChoice.<de|en|mixed>`, `profileEdit.<top|hate|sub>Count`),
`profileEdit.refusal.<row>` (+ `.refusalSentence`, `.refusalGo`, `.refusalDismiss`), the sheet `profileEdit.sheet`
(`.action`, `.cancel`, `.scrim`, `.sheetTitle`) with `profileEdit.sheet.<name|job|emojis>` (`…Error`),
`profileEdit.sheet.<genres|drinks|hobbies>.<key>`, `profileEdit.sheet.other`, `profileEdit.sheet.<top|hate|sub>.*` (the
list editor's), `profileEdit.sheet.screen`, `profileEdit.sheet.link` (`…Error`, `…Chip`), `profileEdit.weekend` /
`.weekendsHost` / `.weekendsNone`, `profileEdit.redeemCode` / `.redeemError` / `.redeemSubmit` / `.redeemDone`; the
photo, Über-mich and city forms keep the wizard's IDs (`wizardPhoto.*`, `wizardBio.*`, `wizardAbout.city*`).
Flow: `web/e2e/edit-optimistic.spec.ts` (the book search in every list, Über mich offline; the chip, slow writes and refused edits: `web/tests/profile-edit.test.ts`, `web/tests/save-queue.test.ts`), `web/e2e/wizard.spec.ts`;
the host's „Alle“, nothing to redeem: `supabase/tests/host_weekends_test.sql`; a new genre in the sheet: `web/tests/options.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

Deviations from the prototype (`proto-c/screens/assistent`), on purpose:
- Seven steps, not the prototype's ten fields: the owner's order (Über dich first, photo second, no phone number,
  "Mehr über dich" last and optional), so the counter reads "Schritt n von 7".
- Age is asked as the full date of birth (M5, owner's decision; it was a birth year before), with the exact age shown
  under it; only the Orga sees the date.
- Optional steps say "Überspringen" (not "Später"); required steps keep the prototype's "Zurück" under "Weiter".
- City results show the region on a second line instead of right-aligned: German regions ("Landkreis Stade,
  Niedersachsen") are too long to share a line with the name.
- "Weiter" is never disabled for an empty step: it says what is missing instead, which a screen reader announces.

## Orga · Inhalte (M5; #23, #24)

The admins' 4th tab "Orga" (SPEC.md §4.6), its content sections: Geburtstage, Wochenenden, Einladungen. Built as
the Orga prototype's variant C "Liste" (`fabkho/proto-orga`) and drawn in layout C (`docs/design-sketches/orga`) with the
frame described under "Orga (core)" (`OrgaScreen`): grouped rows on one row group each, the mono eyebrow label with
its count at the end, the caption under it, the ghost chevron where a row leads somewhere. Every screen is pushed from
the Übersicht (`/orga`, the round glass back button "Zurück zur Orga", a button: `shell.back`) and draws the tab bar.
Every call is an admin function (`createAdmin`); the database refuses anyone else ("Das kann nur die Orga."), the route
guard is the Übersicht's. Loading: row-high placeholders in the skeleton wave (`<screen>.loading`); a failed list or detail load:
the data layer's sentence as a banner and "Erneut laden" (secondary pill), `<screen>.loadError` and `<screen>.retry`
(Geburtstage keeps its own `birthdays.error` banner and "Noch einmal versuchen", `birthdays.retry`). Rows:
`OrgaGroup` + `OrgaRow` (`components/orga/`); marks: `OrgaBadge` (mono uppercase: `accent` while alive, `quiet` a
hairline ring once ended); the questions before Widerrufen and Beenden: `OrgaConfirm` on `UiConfirm`.

### Geburtstage  (web: `app/pages/orga/geburtstage.vue`, `components/orga/Calendar.vue`, `stores/orga-content.ts`)
Purpose: who has her birthday soon, and the host's way to congratulate.
Frame (layout C, `docs/design-sketches/orga`): the round glass back button (→ `/orga`), the large title "Geburtstage".
States: loading (three row-high placeholders in the skeleton wave, `birthdays.loading`) · content · nothing until the
month is over · error (the sentence in a banner, "Noch einmal versuchen" as a secondary pill); the month view loads per
month
Content, in order:
- "Heute" (mono eyebrow): a raised card per member (`surfaceRaised`, hairline edge): face (`md`), name in the serif,
  "Geburtstag, wird <age>"; for the host only a small "Gratulieren" pill at the card's end: the one ink pill when a
  single member has her birthday, secondary when several do, so the screen keeps one lit pill (without it, a ghost
  chevron)
- "Diese Woche" (the six days after today, count): a row group: face (`sm`), name in Geist, "wird <age>" in mono
  `inkFaint`, the day "Sa, 16. Mai" in mono at the end
- "Diesen Monat" (the rest of this month after that week, count): the same rows
- none of the three: "Gerade keine Geburtstage", "In diesem Monat hat niemand mehr Geburtstag. Im Kalender siehst du
  die nächsten." (centred, no picture)
- "Monat": a calendar without a card: the headline "Oktober 2026" (`headline`) with two round buttons ‹ › ("Vorheriger
  Monat", "Nächster Monat"), the weekdays in mono eyebrows (MO … SO), Monday-first weeks with the day numbers in mono,
  today an ink disc (`ink`, `onInk`), days gone by `inkFaint`; under a day the first face of who has her birthday then
  (`xs`; "+n" for more, a small `accent` disc on it), faces of past days dimmed; that face is a real button (44 px,
  "Geburtstage am 3. März") and opens the day's own list, so the "+n" says who the others are; a month without any:
  "In diesem Monat hat niemand Geburtstag." Each day is announced "16. Oktober 2026: Paula Neumann, Greta Hansen"
- under it, as the caption: "Das Jahr sieht nur die Orga. Die anderen sehen Alter, Tag und Monat."; for an admin who is
  not the host also "Gratulieren kann nur die Gastgeberin: sie schreibt aus ihrem eigenen Namen."
Data: `admin.birthdays(today, max(today + 6, end of month))` for the rows, `admin.birthdays(first, last)` per
shown month; `birthday` is the day inside the range (29 February on the 28th in a common year), `turning` the age.
Actions → result: a row → `/orga/mitglieder/<id>` · the face under a calendar day (a button, "Geburtstage am
3. März") → the day's own list, `birthdays.sheet`: titled "Geburtstage", the day as the group's mono label ("24.
Oktober"), one row per member with a birthday that day (face `sm`, name, "wird <age>", the same rows the lists above
use, a chevron, `birthdays.sheetRow`), a day with one birthday opens it with its one row, "Fertig" at the top right
closes it → from a row `/orga/mitglieder/<id>` · "Gratulieren" (host, `my_role().isHost`) →
`chat.hostOpen(memberId)` (finds the conversation if there is one) → `/friends/<id>`, where the conversation starts
with "Die Gastgeberin hat dieses Gespräch begonnen."; refused → the sentence as a banner over the lists ("Nur die
Gastgeberin kann ein Gespräch ohne Verbindung beginnen.", "Diesem Mitglied kannst du gerade nicht schreiben.",
"Vervollständige zuerst dein Profil, dann kannst du anderen schreiben.")
IDs: `shell.back`, `shell.title` (the frame); `birthdays.screen` (`data-status`), `birthdays.loading`,
`birthdays.today`, `birthdays.week`, `birthdays.later`, `birthdays.row`
(`data-member-id`, `data-date`), `birthdays.rowDate`, `birthdays.congratulate`, `birthdays.congratulateError`,
`birthdays.empty`, `birthdays.month` (`data-month` `YYYY-MM`), `birthdays.monthTitle`, `birthdays.prevMonth`,
`birthdays.nextMonth`, `birthdays.day` (`data-date`, `data-count`, `aria-current="date"` today),
`birthdays.dayFace` (a button, `data-member-id` of the first, "Geburtstage am 3. März"), `birthdays.sheet`
(title, `Fertig` as `birthdays.sheet.action`), `birthdays.sheetRow` (`data-member-id`, `data-date`),
`birthdays.monthEmpty`, `birthdays.monthError`, `birthdays.privacy`, `birthdays.hostOnly`,
`birthdays.error`, `birthdays.retry`, `orga.rowLink`, `orga.groupCount`
Flow: none (the lists, today / this week / the month, and "Gratulieren"): `web/tests/admin.test.ts`, `web/tests/orga-connection-views.test.ts`; the month's grouping and a day's name: `web/tests/orga-birthdays.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Wochenenden  (web: `app/pages/orga/wochenenden/index.vue`, `neu.vue`, `[id].vue`, `components/orga/WeekendForm.vue`)
Purpose: the retreat weekends (past ones too): create, edit, end, who went, and the shortcut to its invite code.
Members get a weekend from its code (or from the Orga on their member page), never by picking it.
List (frame: the round glass back button → `/orga`, the large title "Wochenenden"): row groups "Kommend" (soonest first;
always shown, with "+ Neues Wochenende" as its last row, in ink), "Vergangen" (newest first), "Beendet" (with the caption
"Beendete Wochenenden bleiben in den Profilen stehen, aber niemand wird mehr dazu eingetragen."), as `admin.weekends()`
sorts them, each with its count (a titled weekend sorts by its date like any other); each row: calendar mark in `inkFaint` (crossed out when ended), how the weekend reads in Geist ("Volume 3", "Weekend London"; `weekendLabel`),
"14.–16. Juni 2026 · Schwarzwald" in mono `inkFaint` under it, the attendee count in mono at the end, ghost chevron →
`/orga/wochenenden/<id>`; past and ended rows are set in `inkMuted`. Loading: three row-high placeholders in the skeleton wave.
Form (new and edit; the new one has the back button → the list and the large title "Neues Wochenende"): first, how the
weekend is named (owner, 2026-10-14), the Orga's segmented choice **Volume | Eigener Titel** (`OrgaSegments`,
`weekendForm.kind`, label "Name"; the stored weekend preselects what it is). Under it, one of two fields: for "Volume" the
layer's `UiField` (`weekendForm.volume`, `inputmode=numeric`; prefilled on a new weekend with the next free number = max + 1,
hint "Die nächste freie Nummer ist schon eingetragen. Jede Nummer gibt es nur einmal."; on a stored one its number, hint "So
heißt dieses Wochenende überall: „Volume 3“. Jede Nummer gibt es nur einmal."; empty: "Bitte gib die Volume-Nummer ein.";
refusals under the field, `weekendForm.volumeError`: "Bitte gib eine ganze Zahl ab 1 ein." (device) · "Diese Volume-Nummer
hat schon ein anderes Wochenende. Bitte wähle eine andere." (`admin_weekend_volume_taken`) · "Die Volume-Nummer muss 1 oder
größer sein."); for "Eigener Titel" a `UiField` (`weekendForm.title`, 40 characters, `autocapitalize=words`, placeholder
"z. B. Weekend London", hint "So heißt dieses Wochenende überall: „Weekend London“. Eine Nummer hat es dann nicht.", empty:
"Bitte gib den Titel ein.", under the field `weekendForm.titleError`: "Bitte gib einen Titel mit 2 bis 40 Zeichen ein."
(device) · "Der Titel braucht 2 bis 40 Zeichen." (`admin_weekend_title_invalid`)). Beginn and Ende side by side as the platform's date inputs flattened into fields (the whole
field opens the picker), in mono, an empty one `inkFaint` (the platform still writes a date into it; Ende's `min` is
Beginn); a new one also "Aktiv" as a switch row (`UiSwitchRow`, on) with "Aktiv heißt: Du kannst Codes dafür erstellen
und Mitglieder dazu eintragen. Beendet heißt: Wer es schon hat, behält es, aber niemand kommt mehr dazu." under it.
One ink pill at the foot, full width: "Wochenende anlegen" (new) → `admin.saveWeekend` → the new weekend replaces the form
(`replace`); on a stored weekend "Speichern" only shows once something differs from it (place trimmed, the
dates, the choice, the number or the title) → "Gespeichert." under the button. Switching between the two ways of naming
it is a change like any other: "Eigener Titel" on a Volume drops the number (the London weekend is no Volume), "Volume"
on a titled weekend takes the number and drops the title.
Edge cases (exact copy, under the field): empty place "Bitte gib einen Ort
ein." · no start "Bitte wähle den Beginn." · no end "Bitte wähle das Ende." · end before start "Das Wochenende kann
nicht vor seinem Beginn enden." · 2–80 characters "Der Ort braucht 2 bis 80
Zeichen." (checked on the device, the database's sentences; the database's refusal lands under the same field) ·
gone "Dieses Wochenende gibt es nicht mehr." · a name that is both (the form never sends it; the database refuses it)
"Ein Wochenende hat entweder eine Volume-Nummer oder einen eigenen Titel."
One weekend (frame: the bar's short title "Wochenende", the back button → the list; no large title): over the form the
mono eyebrow "14.–16. Juni 2026 · <n> Teilnehmerinnen" and, when ended, a "beendet" mark (hairline ring); the form; for an
active weekend one row "Einladung für dieses Wochenende" (ticket, chevron) in its own group, with "Wer sich mit dem Code
anmeldet oder ihn im Profil einlöst, hat dieses Wochenende." as its caption → `/orga/einladungen/neu?wochenende=<id>`
(Neuer Code with it preselected); "Teilnehmerinnen" (`admin.weekendAttendees`, count): a row group: face (`sm`), name (or
"Noch ohne Namen"), city in mono, "unvollständig" (mark) for a member still in the wizard, chevron →
`/orga/mitglieder/<id>`; none: "Noch hat niemand dieses Wochenende in ihrem Profil. Es kommt über seinen Einladungscode
dazu." At the foot, alone: "Wochenende beenden" (a text button in `error`) with "Es bleibt in den Profilen stehen,
aber niemand wird mehr dazu eingetragen." under it → the question (`UiConfirm`) „<Titel>“ beenden? / "Wer es schon in
ihrem Profil hat, behält es. Neu eintragen kannst du niemanden mehr. Du kannst es jederzeit wieder aktivieren." /
"Beenden" (`error`) and "Abbrechen" (quiet; also the scrim, Escape, the system Back); confirmed → optimistic (the row
moves to "Beendet" at once, back with the sentence when refused), "Das Wochenende ist beendet." An ended weekend offers
"Wieder aktivieren" (quiet pill, with "Beendete Wochenenden bleiben in den Profilen stehen, aber niemand wird mehr dazu
eingetragen." under it) → "Das Wochenende ist wieder aktiv."
IDs: `shell.back`, `shell.title` (the frame; the weekend's bar title has no `shell.title`); `weekends.screen`,
`weekends.loading`, `weekends.loadError`, `weekends.retry`, `weekends.group.upcoming|past|retired`, `weekends.row`
(`data-weekend-id`, `data-state`),
`weekends.rowCount`, `weekends.add`, `weekendNew.screen`, `weekendForm`, `weekendForm.kind` (`.volume|.title`),
`weekendForm.volume|title|start|end|location|active`,
`weekendForm.volumeError|titleError|startError|endError|locationError`, `weekendForm.error`, `weekendForm.save`,
`weekendForm.saved`, `weekend.screen` (`data-active`), `weekend.loading`, `weekend.loadError`, `weekend.retry`,
`weekend.summary`, `weekend.retiredBadge`,
`weekend.inviteGroup`, `weekend.invite`, `weekend.attendees`, `weekend.attendee` (`data-member-id`),
`weekend.attendeesEmpty`, `weekend.retire`,
`weekend.retireConfirm` (+ `.cancel`, `.confirm`, `.error`), `weekend.restore`, `weekend.actionNote`,
`weekend.actionError`, `weekend.unavailable`
Flow: `web/e2e/orga-content.spec.ts` (create, retire with the question); the refusals, edit, restore, delete, the Volume
and the title: `web/tests/admin.test.ts`, `web/tests/volumes.test.ts`, `supabase/tests/weekends_test.sql`,
`supabase/tests/weekends_volume_test.sql`, `supabase/tests/weekends_title_test.sql`,
`supabase/tests/admin_delete_weekend_test.sql`
- [x] Web  - [ ] iOS  - [ ] Android

### Einladungen  (web: `app/pages/orga/einladungen/index.vue`, `neu.vue`, `[id].vue`, `components/orga/Qr.vue`)
Purpose: invite codes: make one for a weekend, show its QR code there, see who came in with it (and who redeemed it
in her profile), revoke it. A code gives its weekend to whoever signs up with it or redeems it; a code without a
weekend is the Orga's own (onboarding another admin): it admits and gives none, and cannot be redeemed.
List (frame: the round glass back button → `/orga`, the large title "Einladungen"): row groups "Aktiv" (count, "+ Neuer
Code" as its last row, in ink) and "Nicht mehr nutzbar" (count, with the caption "Widerrufene, abgelaufene und
aufgebrauchte Codes bleiben stehen, damit du siehst, wer über sie dazugekommen ist."); each row: ticket mark, the code
in mono, letter-spaced, its label (else the weekend's title, else "Ohne Bezeichnung") in mono `inkFaint` under it, and
at the end the state mark (aktiv on `accentSoft`; aufgebraucht · abgelaufen · widerrufen a hairline ring) over the
usage: a 2px line (`ContentUsage`: the used part in `accent` while the code lives, `inkFaint` once it has ended) and
"3/20" in mono; ghost chevron → `/orga/einladungen/<id>`; ended rows are set in `inkMuted`. Announced "<code>, <label>, <state>,
3 von 20 Anmeldungen genutzt". Loading: three row-high placeholders in the skeleton wave.
Neuer Code (frame: the back button → the list, the large title "Neuer Code", under it "Wer den Code hat, kommt in den
Kreis." in `inkMuted`): the layer's `UiField` for Bezeichnung (optional) and Code (optional, upper-cased, in mono
letter-spaced, placeholder = the code of the chosen weekend's name (`weekendCodeBase`: `VOLUME3`, or `WEEKENDLONDON` for a weekend with a title of its own), hint "Leer lassen: Der Code kommt vom Namen des Wochenendes, z. B. VOLUME3, bei eigenem Titel WEEKENDLONDON (mit -2, wenn es ihn schon gibt). Du kannst ihn überschreiben.") · Wie oft nutzbar (the label, and at the end a stepper: round − and + buttons around
the number, which stays a real input; 1 to 1000, default 20) · Gültig bis (optional date, a flattened native date input
in mono, faint when empty, from tomorrow; the end of that day in Germany; hint "Optional. Leer: ohne Ablauf.") ·
Wochenende: a row in a row group (calendar mark, the label, the select at the end) with the active weekends (upcoming
soonest first, then past) and, last, the explicit "Ohne Wochenende (nur für die Orga)"; **preselected**: the weekend of
`?wochenende=<id>` (from the weekend's page), else the first one offered; without any weekend only "Ohne Wochenende" is
left. Until the weekends are there the field is disabled ("Wird geladen"). Hint under it: with a weekend "Wer sich mit
dem Code anmeldet oder ihn im Profil einlöst, hat dieses Wochenende."; without "Ein Code ohne Wochenende gibt keins
und lässt sich im Profil nicht einlösen. Für die Orga, z. B. eine neue Organisatorin."; no weekend exists "Noch kein
Wochenende angelegt. Ein Code ohne Wochenende ist nur für die Orga gedacht." · "Code erstellen" (the one ink pill, full
width, at the foot) → `admin.createInvite` → the code's screen replaces the form; under the button "Der Code gilt
sofort. …".
Edge cases (exact copy, under the field; device first, the database's sentences): "Ein Code hat 4 bis 32 Zeichen:
Buchstaben, Ziffern und Bindestriche." · "Diesen Code gibt es schon. Bitte wähle einen anderen." (database only) ·
"Ein Code gilt für 1 bis 1000 Anmeldungen." · "Das Ablaufdatum muss in der Zukunft liegen." · "Die Bezeichnung darf
höchstens 80 Zeichen lang sein." · submitted before the weekends loaded (or they failed): "Das konnte nicht geladen
werden. Bitte versuch es noch einmal." (banner; never a code without a weekend by accident)
One code (frame: the bar's short title "Einladung", the back button → the list; no large title): a raised card
(`surfaceRaised`, hairline edge) with the QR code (inline SVG, `ink` on white, a quiet zone of two modules, error
correction M) of `inviteLink(code, location.origin)` = `<origin>/sign-in?code=<CODE>`, the code large in mono,
letter-spaced, the state mark and the link without the scheme in mono under it; under the card "Zeig den Code am
Wochenende; wer ihn scannt, landet direkt bei der Anmeldung." (revoked: "Widerrufen am <Tag>. Wer sich damit anmelden
will, wird abgewiesen."; the card fades). Under it two pills side by side: "Teilen" (ink) → the Web Share sheet with
title "Einladung zu Bookretreats", text "Mit dem Code <CODE> kommst du in den Kreis:" and the link; no share sheet (or
it fails) → the link is copied, "Link kopiert."; closing the sheet says nothing. "Kopieren" (quiet; was "Code
kopieren") → "Kopiert." Copying refused: "Kopieren hat nicht geklappt. Halte den Code gedrückt, um ihn zu markieren."
(the code is `select-all`). Then a row group: "Wochenende" (→ `/orga/wochenenden/<id>`; none: "Ohne Wochenende (nur für
die Orga)", muted), "Bezeichnung" (when it has one), "Genutzt" (the 2px line and "0/3" in mono; a screen reader
gets "0 von 3" in `invite.usage`), "Gültig bis" (the day, or "Kein Ablauf"), "Erstellt von" "<name or address>, <day>".
"Damit dazugekommen" (count): a row group: face, name (or address), "seit <day>", "gesperrt"/"unvollständig" (mark) →
`/orga/mitglieder/<id>`; none: "Noch niemand." "Im Profil eingelöst" (count; only when somebody did): face, name, "am
<day>", "gesperrt" → the member; so every use of a code has a name.
At the foot, alone, unless revoked: "Code widerrufen" (a text button in `error`), under it "Danach kann sich niemand
mehr damit anmelden. Wer schon dabei ist, bleibt." → the question (`UiConfirm`) "<CODE> widerrufen?" / "Mit diesem
Code kann sich dann niemand mehr anmelden. Wer schon dabei ist, bleibt im Kreis." / "Widerrufen" (`error`) and
"Abbrechen" (quiet; also the scrim, Escape, the system Back) → `admin.revokeInvite` (waits; idempotent) → the state
reads "widerrufen", "Der Code ist widerrufen." Signup refuses it from then on like an unknown code ("Diesen
Einladungscode kennen wir nicht.").
IDs: `shell.back`, `shell.title` (the frame; the code's bar title has no `shell.title`); `invites.screen`,
`invites.loading`, `invites.loadError`, `invites.retry`, `invites.group.active|ended`, `invites.row` (`data-invite-id`,
`data-code`, `data-state`),
`invites.rowState`, `invites.rowUsage`, `invites.add`, `inviteNew.screen`, `inviteNew.label|code|maxUses|
maxUsesDown|maxUsesUp|expires|weekend|submit`, `inviteNew.labelError|codeError|maxUsesError|expiresError`,
`inviteNew.error`, `invite.screen` (`data-state`), `invite.loading`, `invite.loadError`, `invite.retry`,
`invite.qr` (`data-payload` = the link, `data-modules`),
`invite.qrPath`, `invite.code`, `invite.link`, `invite.state`, `invite.share`, `invite.copy`, `invite.feedback`,
`invite.facts`, `invite.weekend`, `invite.label`, `invite.usage`, `invite.expires`, `invite.createdBy`,
`invite.noWeekend`, `invite.joined`, `invite.joinedRow`, `invite.joinedEmpty`, `invite.redeemed`,
`invite.redeemedRow` (`data-member-id`), `inviteNew.weekendHint`, `invite.revoke`, `invite.revokeConfirm` (+ `.cancel`,
`.confirm`, `.error`)
Flow: `web/e2e/orga-content.spec.ts` (the QR's path is compared with `uqr`'s encoding of the link);
`web/tests/admin.test.ts` (Neuer Code with a weekend from its page, and without one)
- [x] Web  - [ ] iOS  - [ ] Android

### Gastgeberin label  (web: `components/member/MemberHostBadge.vue`)
Purpose: members see who the host is (SPEC.md §3), wherever they see her: the profile sheet's head, the chat's
head, the inbox's conversation and request tiles, the map marker's label ("Nina Sommer, Gastgeberin, Kassel").
A small pill "Gastgeberin" (`accentSoft` ground, `accentInk` text, the `eyebrow` mono, uppercase), from `isHost`. Only she
congratulates and writes to members without a connection; her messages come from her own name and photo.
IDs: `member.hostBadge`
Flow: none (the host's badge and a conversation she began): `web/tests/admin.test.ts`
- [x] Web  - [ ] iOS  - [ ] Android

Deviations from the prototype (`fabkho/proto-orga`), on purpose:
- Birthdays are full dates (M5), so the prototype's "Ohne Geburtstag" row and "Nur Tag und Monat" are gone; the
  congratulation comes from Nina herself with the "Gastgeberin" label, not from "Orga".
- "Ausgeblendet" is "Beendet", and ending a weekend is its own action with a question, not the edit form's switch
  (a new weekend still picks "Aktiv").
- The QR link is `/sign-in?code=…` (the data layer's `inviteLink`), not `/?code=…`; no "Neu würfeln" (the database
  makes the code when the field is left empty: `VOLUME<n>` of the weekend, `VOLUME<n>-2` when taken; the validator is unchanged: 4–32 of A–Z, 0–9, `-`).
- "Neuer Code" is a pushed page, not a sheet, so the flow has an address and a back chevron.

## Leftovers for polish

What the port left on purpose, for the polish rounds (port plan, "After the port"). None of it is wrong; all of it
looks like the earlier system more than like layout C:

- **Blau's `inkFaint` is under 4.5:1** on the card (3.8:1 on white, 3.6:1 on `surface`). The app uses it for eyebrows,
  meta lines and inactive tabs, which docs/DESIGN.md §10 says it may not be (text ≥ 4.5:1). The sign-in mail uses
  `inkMuted` for the same roles (6.5:1 or more). Changing the token is the owner's call: `design/tokens.json`, both themes.
- **iOS 26's form accessory bar and the keyboard (r8).** Known from outside: the ‹ › ✓ pill is a native layer outside the
  visual viewport (counted as keyboard) and shows a snapshot slice of the page under it, which no CSS reaches (1ar.io,
  „The iOS keyboard gap“); in the installed app `innerHeight` and `visualViewport.height` shrink with the keyboard while
  `documentElement.clientHeight` holds still, and Tamagui's Sheet measures the inset from it and ignores changes under
  80 px (`@tamagui/sheet` `webViewport.ts`, verified on iOS 26). The layer does the same (`useKeyboardViewport`,
  `MIN_KEYBOARD_HEIGHT`), and a sheet and the chat screen continue their plain surface under their bottom edge. **Only a
  real iPhone can say:** that the pill shows calm sheet / paper colour in the Wohnort sheet, the other text sheets and the
  chat; that the sheets sit right on the keyboard with the pill counted; that a drag on the chat thread closes the
  keyboard without a flicker and the chips return; that the iOS address suggestion above the keyboard (QuickType
  „Heimat …“) is not mistaken for the answers; and that a voice recording is not closed by a drag on the thread.
- **Member sheet** stays on vaul (two detents, a fixed footer); everything else sheet-like is `UiSheet`.
- **Tokens still mapped from the earlier system** (`design/tokens.json`, marked "Legacy"): every name no screen reads any
  more is gone, the initials' six fills with them (layout C has no coloured faces). These are still read:
  - `text.display`, `text.label`, `text.heading`, `text.overline`, `letterSpacing.display`, `letterSpacing.overline`:
    the parked iOS type scale (`ios/Trappist/UI/Theme/Typography.swift`, `TextStyle`) is built on them.
  - `size.field` (52) and `size.avatarXl` (96): the GIF sheet's search field and its loading tiles
    (`web/app/components/chat/ChatGifPicker.vue`). Layout C's search row is `query` 62 and its cover sizes are
    72/82/140: neither is a drop-in, so the sheet's geometry is the owner's call. `size.checkbox` (22) is read by
    the layout-C checkbox and the chat's icons — the value is right, only the name says `AppCheckbox`.


## Serien & Filme (TMDB)  (r6-tmdb)

Lieblings-Serien & Filme work like the books: the palette, the rows, the cover row. Source: **TMDB** (themoviedb.org), asked only by our
Edge Function `screens` (no phone talks to TMDB). Files: `supabase/functions/screens/{index,tmdb}.ts`, `app/data/screenSearch.ts`,
`components/wizard/{ScreenSearchPalette,ScreenRowsInput}.vue`, `components/profile-edit/EditSheetScreens.vue`,
`components/profile/ProfileShelf.vue`.

**Data.** `public.screens` (migration `20270312120000_screens_tmdb.sql`): per member a row per title in her order, none to ten:
`title`, `kind` (`movie`|`tv`), `tmdb_id` (both null for a title typed as it is), `year`, `poster` (the path of our copy in the bucket
`covers`, `screens/<hash>.jpg`), `tmdb_checked_at`. Written only through `set_screens(jsonb)` (no insert/update/delete grant): any list of none to ten (the minimum of three
went with `20270316120000_onboarding_optional.sql`), the same entry or title twice `screens_duplicate`, more than ten `screens_too_many`. A poster she has stays with its entry when the list goes in
without one. Read: her own through `from('screens')` (embedded in the profile select), others through `member_profile().screens`
`[{title, kind, tmdb_id, year, poster}]`; the export has `screens`, the Orga's `admin_member` has `screens` (no poster).
Matching: a TMDB entry is the same title for two members by its id and kind, a typed one by its folded title; a typed title also meets a
picked one of that folded title (`matching_sides`).

**Expand, then contract.** `profiles.top_screens`, `screen_posters`, `screen_covers()`, the `screens` mode of the function `books` and
`top_screens` / `top_screen_covers` in `member_profile`/`export_my_data` stay for the app a member still has cached after a deploy:
`top_screens` mirrors the titles, and a write to it by that app turns into rows (`profiles_screens_from_legacy`, a title she has keeps its
TMDB data), a poster stored by title reaches the plain titles' rows (`store_screen_poster`). A follow-up migration drops all of it once
no cached app writes it (a release or two later): `profiles.top_screens` (+ its trigger and mirror), `screen_posters`, `screen_covers`,
`screens_to_look_up`, `store_screen_poster`, the screens half of `covers_todo`, and the `screens` mode and `backfill`'s screens half in
`books`.

**Existing titles.** The migration backfills every `top_screens` title into a row without a TMDB entry (the posters already known by title
come along). `supabase/scripts/backfill-screens.sh` then looks each one up once through the function (`{backfill}`, operator only): the
first TMDB hit whose title (or original title) is the same on the folded text, and the year if the title ends in „(2005)“, gives the row
its entry, kind, year, TMDB's title and poster; what matches nothing stays as typed.

**The function** (`POST` unless noted; signed in, a profile, not banned; JWT checked by the gateway):
- `{q}` → `{items: [{tmdb_id, kind, title, year, poster}]}`, at most 8, TMDB's `/search/multi` order (movies and series, no people),
  `language=de-DE`, `en-US` when German has nothing; `poster` is TMDB's path. Failure → `{items: []}`.
- `GET ?poster=/x.jpg&size=w92|w154|w342` → the picture's bytes, from `image.tmdb.org` only.
- `{store: "/x.jpg"}` → `{poster: "screens/<hash>.jpg"}` (null when it could not be kept): the `w342` copy in the bucket, named after TMDB's
  path, so one picture is one file.
- `{backfill: {limit, offset}}` and `{refresh: {limit}}`: the service role only (the bearer or `apikey` header must be the service key).
Secret `TMDB_TOKEN` (v4 Read Access Token; set on production, locally in the functions' secrets file; never in the app). Env for the tests:
`TMDB_BASE`, `TMDB_IMAGE_BASE`, `TMDB_ANSWER_MS`.

**TMDB's terms** (themoviedb.org/api-terms-of-use, read 2026-10-12): (3) the TMDB logo, less prominent than ours, and the notice „This
[application] uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.“ prominently in the app:
Einstellungen → „Über die App“ (`settings.about`, `settings.tmdb`, `settings.tmdbNotice`) and the Impressum; the owner's older wording
„uses the TMDB API but is not endorsed or certified by TMDB“ was replaced by the one the terms give now. (1.C) **no cache of TMDB data older
than six months**: `screens.tmdb_checked_at` carries the date of every TMDB row, `set_screens` keeps it for an entry she keeps and starts it
for a new pick, and the function's `{refresh}` (`supabase/scripts/backfill-screens.sh refresh`) asks TMDB again for what is 150 days old
(title, year, poster) and turns an entry TMDB no longer has into a typed title. **It has to be run at least every five months**: the monthly
job `refresh-screens-tmdb` (pg_cron, the 3rd at 04:17 UTC; migration `20270313120000_screens_refresh_cron.sql`) does it, with the shared secret
`SCREENS_REFRESH_SECRET` (no JWT: `verify_jwt = false` for `screens`), up to 100 entries a call; an entry is at most 181 days old at its next
look. Production's one-time setup: README, "Production: refreshing TMDB data monthly". (2) no commercial use without TMDB's agreement: the app is
free for the retreat's guests, TMDB decides.

**The editor** (`ScreenRowsInput`, as `BookRowsInput` for books; `ScreenSearchPalette` as `BookSearchPalette`, no streaming): each entry is
a quiet box with its poster (`UiCover kind="screen"`, `xs`), the title in the serif and, under it, „Serie · 2016“ / „Film · 2021“ (mono;
`.kind`); nothing is typed in the box, a tap opens the palette: the answers stack above the query (the nearest first: „… so eintragen“, then
TMDB's best hit, …, at the far end „Nichts dabei? Dann trag den Titel einfach so ein.“), each row the poster (`sm`), the serif title,
„Serie/Film · Jahr“ in mono and a round „+“; Return without a chosen answer takes the title as typed (no TMDB entry, no poster).
The section starts with no place: „Serie oder Film hinzufügen“ (`.add`) opens one place and its search (a place whose search she closes again
is none); ✕ (`.remove`) takes one out; the count „3 von 10“ (`.count`); one or two entries say „Noch 1 Titel bis drei“ (`.need`) and Sichern /
Weiter refuse with „Trag mindestens drei Serien oder Filme ein – oder lass das Feld leer.“ (`.screensError`); a full list says „Zehn Titel sind
genug, mehr passen nicht in diese Liste.“ (`.full`). Errors: `screens_duplicate` „Jede Serie und jeden Film kannst du nur einmal wählen.“,
`screens_too_many` „Höchstens zehn Serien und Filme.“, `screens_title_len` „Jeder Titel darf höchstens 120 Zeichen lang sein.“.
Saving a picked entry first has our server keep its poster (`{store}`, ≤ 6 s, never blocks the save), then `set_screens`; the save answers with the
list as stored (posters' URLs), so the profile shows what the database holds. A draft kept from before holds the titles as text and reads back as
typed rows. Only checked where she edits the list (`checkScreens(rows, kept)`): every other sheet of „Mehr über dich“ leaves a legacy list of one
or two alone.
Taken over from Libellus' search palette (via the book search): the card above the keyboard, the veil, the query row, the options order, the waiting
rows, the swipe down; deviation: Libellus has no series search, so the row shows the poster and Film/Serie · year where its book row shows the cover,
author and year.

## Auto-Buy-Autor:innen (Open Library)  (r8-fields)

The authors whose every book she buys unseen, up to ten, all optional (the owner's mock `docs/design-sketches/profil-felder-r8.html`, a2/b2/b3). Source: **Open Library's author index** (openlibrary.org, Internet Archive), asked only by our Edge Function `books` in its author mode (no phone talks to Open Library for the search; the author **photos** are the one exception, below). Files: `supabase/functions/books/{index,catalog}.ts`, `app/data/authorSearch.ts`, `components/wizard/{AuthorSearchPalette,AuthorRowsInput}.vue`, `components/profile-edit/EditSheetAutobuy.vue`.

**Photos and the profile row (r9-authors).** `data/authorPhoto.ts` derives `https://covers.openlibrary.org/a/olid/<OL key>-S|M.jpg?default=false` from the stored `ol_key` (nothing stored besides: no migration, the key is the source; `S` 58 px in the palette's rows and the form's `xs` avatars, `M` 180 px on the profile). The phone loads it itself, lazily (`UiAvatar` `lazy`: `loading="lazy"`), and a 404 (no photo; `default=false`) or a failed load drops the image so the initials stay, no layout jump; a free-text author (no key) keeps the initials. The app has no CSP. Datenschutz „Autorensuche“ names it. On the profile (own and others') the section „Auto-Buy-Autor:innen“ (`ProfileAuthors.vue`, `profile.autobuy`, row `profile.autobuyShelf`, one `profile.autobuyAuthor` per author) stands directly under „Online“: the books' scroller with round `xl` avatars and the name under each (2 lines, ellipsis). Empty: hidden, except on Mein Profil, where a dashed round „+“ (`profile.addAutobuy`) opens Profil bearbeiten → Auto-Buy. The facts row „Auto-Buy“ is gone (it duplicated the section).

**Data.** `public.autobuy_authors` (migration `20270318120000_profile_fields_autobuy_authors.sql`): per member a row per author in her order, none to ten: `name` (1–120, as shown), `ol_key` (Open Library's `OL…A`, null for a name typed as it is), `top_work` (≤200, her best-known work when she picked one). Written only through `set_autobuy_authors(jsonb)` (no insert/update/delete grant): the same author twice (the same key, or the same `matching_author_key(name)`, so „Hoover, Colleen“ is „Colleen Hoover“) raises `autobuy_duplicate`, more than ten `autobuy_too_many`, a blank name or one over 120 characters `autobuy_name_len`, a top work over 200 `autobuy_top_work_len`; atomic, an empty list clears. Read: her own rows through RLS, other members through `member_profile().autobuy_authors` `[{name, ol_key, top_work}]` in order (behind `member_visible`), the Orga through `admin_member()`; the export carries `autobuy_authors` `[{position, name, ol_key, top_work}]`; the rows go with the account (`on delete cascade`).

**The function's author mode** (`POST {author: "<words>"}` → `{items: [{key, name, top_work, works}]}`, at most 8, best first; a failing Open Library is an empty list, never an error — the free-text row keeps the field working): Open Library's `search/authors.json`, the exact words first and a trailing-star prefix only when fewer than three useful names came back (two calls at most, one after the other; when the first fails the second is not tried, and after a 403/429 Open Library rests for a minute, `BOOKS_OPENLIBRARY_REST_MS`: an empty list without asking). Cleaned and ranked server-side (`catalog.ts`): entries without an `OL…A` key or a name, or with fewer than two works, are dropped; duplicates fold by the name key and the most-read entry wins (the clean spelling is shown); ordered by `readinglog_count` (Sarah J. Maas before Sarah J. Mason). `BOOKS_OPENLIBRARY_BASE` stubs Open Library in `books-authors.test.ts`; the gate `books_allowed()`, the 10-minute answer cache and the User-Agent with contact are the book search's.

**The editor** (`AuthorRowsInput`, as `ScreenRowsInput` for the Serien & Filme; `AuthorSearchPalette` as `ScreenSearchPalette`): each entry is a quiet box with her initials in the hairline disc (`UiAvatar` `xs`), the name in the serif and, under it, her best-known work — which tells two same-named authors apart — or „von dir eingetragen“ for a typed one. Nothing is typed in the box: a tap opens the palette, where the answers stack above the query (the nearest first: „… so eintragen“, then the names, at the far end „Nichts dabei? Dann trag den Namen einfach so ein.“), each row the initials avatar (`sm`), the name in the serif, the best-known work under it and „47 Werke“ in the mono line; Return without a chosen answer takes the name as typed (no key, no top work; a picked one keeps both, capped at 120/200). The section starts with no place: „Autor:in hinzufügen“ opens one place and its search (a place whose search she closes again is none); ✕ takes one out and the rest move up; the count „3 von 10“; ten say „Zehn Autor:innen sind genug, mehr passen nicht in diese Liste.“ Errors: `autobuy_duplicate` „Jede Autorin und jeden Autor kannst du nur einmal wählen.“, `autobuy_too_many` „Höchstens zehn Autor:innen.“, `autobuy_name_len` „Jeder Name muss zwischen 1 und 120 Zeichen lang sein.“, `autobuy_top_work_len` „Das bekannteste Werk darf höchstens 200 Zeichen lang sein.“. Checked where she edits the list (`checkAuthors`), written through the save queue (`saveMore`/`setMore` → `set_autobuy_authors`), so „Sichern“ never waits on the network. There is no reordering: the order is the one she entered.

**Matching** (`matching_sides`, `matching_compare` in the same migration; `docs/matching/scoring.md`): a shared author is a reason `{kind: 'autobuy', name}` — „Von Rebecca Yarros kauft ihr beide jedes Buch ungesehen“, in Friends under her name „kauft auch jedes Buch von Rebecca Yarros“ (`copy/matching.ts`) — weight 2.5, at most two of the kind; two entries are one author by their folded name (the Open Library key only joins spellings, so two members who both picked her with different keys still meet), the reason spells her the way Open Library does; it replaces the book-derived `author` reason for the same author, so a pair never reads the same author twice. Pets, Lese-Format and SuB-Höhe are not compared (the owner's brief counts only the authors).

**Taken over from Libellus** (r4): the palette is Libellus' `SearchOverlay` as `BookSearchPalette`/`ScreenSearchPalette` already port it (the card above the keyboard, the veil, the query row, the options' order, the waiting rows, the swipe down), and the result row keeps Libellus' `BookLine` shape. Deviations: the initials avatar where the cover is, the best-known work as the caption and „47 Werke“ in the mono line where Libellus has the year; **Libellus has no author search**, so the data source is Bookretreats' own (the `books` function). The list box is the wizard's Buchlisten-Kasten (Bookretreats'), and Profil bearbeiten's row a `UiRow` with an initials stack and a count, like the Serien & Filme row. Deviations from the mock (taken from the screen editor, so the app stays consistent): one box per entry instead of one box with hairlines; avatars `xs` (30) and `sm` (32) instead of 38 and 40; the caption is `subhead` in `ink-muted`; the row's initials sit side by side instead of overlapping. No e2e step was added (AGENTS.md: a new screen joins an existing flow; the palette is covered by the function test against an Open Library stub and the data layer by Vitest).

## Würde gern mal leben in · Buchempfehlung  (r10-profile-fields-2)

Two optional fields the members asked for (test round 10, „Stadt, in der man gerne mal für eine Zeit leben möchte“, „Ein Buch, das man jedem
empfehlen würde“). Migration `20270430120000_profile_dream_city_recommendation.sql`; both are part of `MoreAboutMe` (`dreamCity`, `recommend`) and
go out with the step „Mehr über dich“ (`saveMore`).

**Dream city** (`profiles.dream_city`, text 1–60, trimmed, null when blank; refusals `dream_city_too_long` / `profiles_dream_city_len`: „Die Stadt
darf höchstens 60 Zeichen lang sein.“, field `dreamCity`). Plain text: no place search, no coordinates, not on the map, not in matching (the matching
cache does not watch the column). On the profile one more row of the facts sheet, after the Haustiere and before the Wochenenden: label „Würde gern
mal leben in“, the city as text (`profile.dreamCity`). Profil bearbeiten: row „Würde gern leben in“ (globe) in „Über dich“ under Wohnort, one text
sheet (`EditSheetText`, `field="dreamCity"`; ids `profileEdit.dreamcity`, `profileEdit.sheet.dreamCity`, `…dreamCityError`). The wizard: a field at the end
of the last step „Mehr über dich“ (`wizardMore.dreamCity`), trivial because that step already holds the optional fields.

**Buchempfehlung** (`public.recommended_books`, one row per member, written only by `set_recommended_book(jsonb)`: title ≤200, author ≤200, cover a path
in the bucket `covers`, ISBN, Klappentext ≤2000, note ≤200; a book picked again without cover/ISBN/Klappentext takes what her recommendation or her
Lieblingsbücher already hold for that title and author; null or a blank title removes it; her own row by RLS, other members through `member_profile()`).
Not a `books` row: the matching cache watches every write to `books`. Profil bearbeiten: row „Buchempfehlung“ (library) in „Bücher“ with the cover and
title; its sheet (`EditSheetRecommend`) shows the picked book as a quiet box (✕ removes it; a tap searches again with the wizard's book search,
`BookSearchPalette`, so cover, Klappentext and ISBN come along) and a `UiTextArea` „Warum? Ein Satz dazu“ with the counter „0/200“ (ids
`profileEdit.sheet.recommend.{choose,change,remove,note,counter}`). Not in the wizard: a book search plus a sentence is not trivial there.
On the profile (`ProfileRecommend`): under the heading „Empfiehlt jedem“, after „Was euch verbindet“ and before the Lieblingsbücher, a card (`profile.recommend`,
`profile.recommendCard`): the cover (`md`) at the left, the serif title, the author, her sentence as a quote in the serif italic (four lines at most).
Another member's card is a button that opens the book sheet (`BookSheet`: Klappentext, a button to the viewer's reading app). On her own profile the card
is plain, and while she has none a dashed place „Buchempfehlung ergänzen“ (`profile.addRecommend`) leads to Profil bearbeiten.
Taken over from Libellus (read-only): the review row of `reading/FinishedList.vue` (small cover left, serif title, author, the review underneath, a fill
under the finger) and the serif italic quote of `book/History.vue`; deviations: a card (the Bookretreads `bg-fill` surface with the hairline edge) instead
of a bare row, the larger cover (`md`), no stars or day. No new layer component: the card is Bookretreats' own (`app/components/profile`).
Refusals: `recommended_books_note_len` „Dein Satz darf höchstens 200 Zeichen lang sein.“, `…_title_len` „Der Titel muss zwischen 1 und 200 Zeichen lang sein.“,
`…_author_len` „Der Autor darf höchstens 200 Zeichen lang sein.“ (field `recommend`, row `recommend`). `export_my_data()` carries `profile.dream_city` and
`recommended_book`; the Orga's `admin_member()` both (the book without cover).


## Issue triage notes (C4, 2026-12-20)

Read-only triage from the chat-list/communities work; no GitHub issue was edited or closed here. Current states checked
with `gh issue view`.

- **#278 — narrow** (open). Sentry (`@sentry/nuxt`, error/performance reports described in Datenschutz) and own-data
  Orga statistics (`admin_group_stats()`, `OrgaGroupStats` with private group and community counts) exist. What remains
  unverified/later is production alerting and a usage dashboard (PostHog deferred); narrow the issue to that.
- **#152 — narrow/close with scope note** (open). The chat layer is extracted to `@fabkho/chat` (queue, thread,
  chapters/veil, realtime core, adapter), not a shared SQL/adapter layer; the scope left is at most that, not a second
  app's chat UI.
- **#342 — remains parked** (open). „Buch des Monats“ v2 plan in `docs/plans/book-of-the-month.md`; not part of this
  work and needs the owner's answers before anything is built.
- **#293 — unrelated** (open). Feed: a hidden post can only be shown again from a report; a Feed/Orga menu bug, not
  touched by the chat-list or communities work.
