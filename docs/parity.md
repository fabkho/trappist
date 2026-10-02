# Parity checklist — the behavioral reference

The **web app is the reference** (SPEC.md §2). This file, together with the Playwright flows in
`web/e2e/`, is what any native port is built and checked against (SPEC.md §8, M7). Every PR that
adds or changes a screen updates its entry here — describe behavior, not Vue code, so a port does
not have to read `.vue` files to know what a screen does.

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
Flow: `web/e2e/<flow>.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android
```

## Screens

### Sign-in  (web: `app/pages/sign-in.vue`)
Purpose: the way in. One address, nothing else — whether it leads to a code or to the invite step is the
backend's answer, not a choice the member makes (spec 4.1 U1).
States: form · busy (button shows a spinner, second tap ignored) · error · config problem (form is replaced)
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
- both sentences are a banner above the form, not a line under the field: they are about the request, not
  about what was typed (docs/DESIGN.md §6, error banner)
IDs: `signIn.email`, `signIn.submit`, `signIn.error`, `signIn.configProblem`
Flow: `web/e2e/auth.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Sign-up  (web: `app/pages/sign-up.vue`)
Purpose: the invite gate, reached only when the entered address has no account (spec 4.1 U2, U3). Asks for the
invite code and the privacy consent; no name — the profile wizard collects that (#7).
States: form · busy · error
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
- the checkbox reads "Ich habe die Datenschutzerklärung gelesen und stimme ihr zu." and links
  bookretreats.de/privacy in a new tab. Trappist has no terms of use yet; its own Terms and Privacy
  pages arrive with #22 and the terms join the sentence then
IDs: `signUp.inviteCode`, `signUp.terms`, `signUp.submit`, `signUp.error`, `signUp.changeEmail`
Flow: `web/e2e/auth.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Verify  (web: `app/pages/verify.vue`)
Purpose: the six-digit code from the mail, for both flows (spec 4.1 U1, U4).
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
  after a wrong code every cell turns red and the caret stands in the first one again
Native note: one field, not six. Six boxes break iOS autofill and paste; the keyboard fills a single field
with `autocomplete="one-time-code"` (`textContentType = .oneTimeCode` on iOS) and the cells are only a drawing.
IDs: `verify.code`, `verify.resend`, `verify.changeEmail`, `verify.error`
Flow: `web/e2e/auth.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Tab bar and the profile gate  (web: `app/layouts/tabs.vue`, `components/shell/ShellTabBar.vue`, `middleware/auth.global.ts`)
Purpose: the frame of the signed-in app (Karte · Inbox · Profil) and the rule that keeps Karte and Inbox closed
until the profile is complete (spec 4.1 U5, #5). The wizard (`/profil/assistent/**`) is not inside the frame.
States: tabs open · Karte and Inbox locked (profile loaded and not complete)
Actions → result:
- a tab → that screen, as a crossfade (docs/MOTION.md); the active tab is `accent`, the rest `inkFaint`, and
  the pill itself stays where it is
- a locked tab (a small lock on its icon, announced "Karte, gesperrt") is still a link: it opens the locked screen
- the pill floats 16 above the safe area, inset 16 from the sides, `surfaceLowest` at 92 % over a 12 blur: the
  only translucent surface in the app
Gate rules (route middleware, runs on every navigation):
- signed out → only `/sign-in`, `/sign-up`, `/verify` (unchanged)
- signed in → the profile is loaded once per session (`ensureLoaded`) before the route resolves, so a relaunch at
  `/karte` has it too; the store is emptied on sign-out and when another member signs in
- signed in on `/sign-in`, `/sign-up`, `/verify` or `/` → profile not complete: `/profil/assistent`; complete:
  `/karte`. Nothing else is redirected: an incomplete member can open Karte and Inbox (they draw the locked
  state), Profil, Einstellungen and the wizard
- the locked state reads the store, so when the wizard calls `load()` and `isComplete` turns true, the locked
  screens and the lock badges disappear without a reload
Edge cases: profile cannot be loaded (offline, server) → nobody is locked out by a failure: Karte and Inbox
show "Dein Profil konnte nicht geladen werden. Bitte versuch es noch einmal." with "Erneut laden"
IDs: `tabs.bar`, `tabs.karte`, `tabs.inbox`, `tabs.profil`, `tabs.karteLocked`, `tabs.inboxLocked`,
`gate.error`, `gate.retry`
Native note: the tab bar is the platform's (`TabView`, Liquid Glass on iOS 26+); the gate is the root view's
choice between the wizard and the tabs.
Flow: `web/e2e/shell.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Karte  (web: `app/pages/karte.vue`, `components/shell/ShellLocked.vue`)
Purpose: the map of members. Until the map issue lands: the locked state for an incomplete profile, a calm
placeholder for a complete one.
States: locked · placeholder · profile could not be loaded (see the gate)
Actions → result:
- locked: the screen behind is drawn out of focus and dimmed (a decorative picture, no member is shown), with a
  card: lock, "Die Karte ist noch zu", "Sie öffnet sich, sobald dein Profil vollständig ist. Es fehlen noch
  <list>." and "Profil fertig machen" → `/profil/assistent`
- the list names only what is missing, in wizard order: "deine Angaben zu dir", "deine Wochenenden", "dein
  Lieblingsgenre", "dein erstes Lieblingsbuch" (joined with commas and "und"; "ein paar letzte Angaben" when
  every part is filled but the profile was never completed)
- placeholder: map icon, "Die Karte kommt bald", "Hier siehst du bald, wer von den Wochenenden wo zu Hause ist."
IDs: `locked.karte`, `locked.missing`, `locked.finish`, `karte.placeholder`
Flow: `web/e2e/shell.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Inbox  (web: `app/pages/inbox.vue`, `components/shell/ShellLocked.vue`)
Purpose: requests and conversations. Until their issues land: the locked state, and a placeholder.
States: locked · placeholder
Actions → result:
- locked: as Karte, with a picture of the inbox's tiles behind the card: "Die Inbox ist noch zu", "Anfragen und
  Nachrichten gibt es, sobald dein Profil vollständig ist. Es fehlen noch <list>." and "Profil fertig machen"
  → `/profil/assistent`
- placeholder: large title "Inbox", inbox icon, "Noch nichts los", "Sobald dich jemand anfragt oder dir schreibt,
  findest du es hier."
IDs: `locked.inbox`, `locked.missing`, `locked.finish`, `inbox.placeholder`
Flow: `web/e2e/shell.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Mein Profil  (web: `app/pages/profil/index.vue`, `components/profile/*`)
Purpose: her own profile in the "Kacheln" layout (docs/DESIGN.md §7). The body is one component
(`ProfileBody`, prop `layout`: `kacheln`, or the documented alternative `offen`) that the map's profile sheet
draws with someone else's facts; the head, "Bearbeiten" and the settings row belong to this screen.
States: complete · incomplete (what she has so far) · profile could not be loaded
Content, in order (tiles are left out when there is nothing in them):
- head: photo, or her initials on the warm fill picked from her id (`initialsAvatar`); name in Lora italic;
  "<age> · <city>" where age = this year minus birth year; "Bearbeiten" (complete members only) →
  `/profil/bearbeiten`
- incomplete only: accent tile "Dein Profil ist noch nicht fertig" / "Karte und Inbox öffnen sich, sobald du es
  abgeschlossen hast." with "Profil fertig machen" → `/profil/assistent`
- Wochenenden: the count right-aligned, the titles in a ✦ list (ids resolved through the active weekends; a
  retired weekend has no title and is not listed)
- Lieblingsgenre and Nicht meins side by side (genre label, or her own wording for "Andere"; Nicht meins lists
  titles with the author under each)
- Top 3: ✦ list "Titel — Autorin"
- Über mich: the emphasised callout (serif quote, accent bar)
- Einstellungen: a row tile → `/profil/einstellungen`
Edge cases: no name yet → "Dein Name fehlt noch"; no photo → initials; weekends fail to load → "Deine Wochenenden
konnten nicht geladen werden." above the tiles; profile fails to load → "Dein Profil konnte nicht geladen
werden. Bitte versuch es noch einmal." with "Erneut laden"
IDs: `profile.name`, `profile.meta`, `profile.photo`, `profile.initials`, `profile.edit`, `profile.unfinished`,
`profile.finish`, `profile.weekends`, `profile.weekendCount`, `profile.genre`, `profile.hate`, `profile.top`,
`profile.about`, `profile.settings`, `profile.weekendsError`, `profile.error`, `profile.retry`
Flow: `web/e2e/shell.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Einstellungen  (web: `app/pages/profil/einstellungen.vue`)
Purpose: account and legal. Pushed from Mein Profil, with the tab bar (Profil active) and a back chevron.
States: content
Actions → result:
- Konto: the E-Mail she signed in with (shown, not editable)
- Rechtliches: "Datenschutz" → bookretreats.de/privacy, "Impressum" → bookretreats.de/imprint, both in a new tab
- "Abmelden" → the session ends, the profile store is emptied → `/sign-in`. Signed out anywhere else (expired
  token, another tab) → `/sign-in` as well
- left out until their issues land, rather than shown as dead controls: Benachrichtigungen, Datenexport,
  Konto löschen
- back chevron → `/profil`
IDs: `shell.back`, `settings.email`, `settings.privacy`, `settings.imprint`, `settings.signOut`
Flow: `web/e2e/shell.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android
