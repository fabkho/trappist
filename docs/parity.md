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
- sixth digit typed or pasted → verified automatically, no button → `/`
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

### Home placeholder  (web: `app/pages/index.vue`, iOS: `App/RootView.swift`)
Purpose: temporary signed-in screen until the tabs and the profile wizard land (#5). Proves the session
survived the way in.
States: signed in (wordmark, "Angemeldet als <email>")
Actions → result: "Abmelden" → session ends → `/sign-in`. Signed out anywhere (expired token, another tab) →
`/sign-in` as well.
IDs: `home.signedInAs`, `home.signOut`
Flow: `web/e2e/auth.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android (the iOS root view still shows the config status)
