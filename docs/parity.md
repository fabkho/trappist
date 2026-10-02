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

## Profil-Assistent

The first-run profile wizard (#7, #8, #9) and its edit mode. Six steps and a done screen at
`/profil/assistent/<step>`, step ∈ `about`, `photo`, `weekends-genre`, `top`, `hate`, `bio`, `done`. Data
through `useWizardStore` (`app/stores/wizard.ts`) on top of `useProfileStore` and `app/data/profile.ts`;
copy in `app/copy/wizard.ts`. All flows: `web/e2e/wizard.spec.ts` (iPhone 15, WebKit, Photon stubbed).

### Wizard chrome  (web: `app/pages/profil/assistent/[step].vue`, `app/components/wizard/WizardFrame.vue`)
Purpose: the frame every step shares: where she is, how she moves on.
States: step (head, title, lead, form, footer) · busy (primary shows a spinner, taps ignored) · banner
(a sentence for the whole step) · profile could not be loaded (banner + "Noch einmal versuchen")
Actions → result:
- `/profil/assistent` → the profile store's `nextStep` (`resumeStep`: the first step not yet passed, or
  required and empty; `done` once complete). The gate sends incomplete members here.
- "Weiter" → the step saves; refused → the sentence under its field (or a banner), the first one scrolled
  into view, she stays; saved → `passStep(step)`, the profile is reloaded, → next step
- "Überspringen" (only `photo`, `hate`, `bio`) → nothing is saved, `passStep(step)`, → next step
- "Zurück" (footer on required steps 3–4) and the back chevron (every step but the first) → previous step,
  unsaved changes on the current step are dropped
- a step ahead of `nextStep` typed in the address bar → `nextStep`; `done` before completion → `nextStep`
- a complete profile opening a step → the same section in edit mode (`/profil/bearbeiten/<step>`)
Motion: "Slide-through" (docs/MOTION.md): title and form leave 24 pt to the left and fade over `exit`, the next
step comes in from 24 pt to the right over `gentle`, mirrored on the way back; head and footer stay. The new
progress segment grows from the left on the avatar spring. Reduce Motion: crossfade only, `standard`, no spring.
Accessibility: when a step has slid in, its title takes the focus, so a screen reader announces the new step.
Taps on the footer while the steps slide are ignored (the form on screen is not the new step's yet).
Edge cases: "Schritt n von 6" + six segments (filled up to n); offline/refused writes use the data layer's
sentences ("Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.", "Da ist etwas
schiefgegangen. Bitte versuch es noch einmal.").
IDs: `wizard.back`, `wizard.progress`, `wizard.title`, `wizard.content` (`data-step`), `wizard.next`,
`wizard.tertiary`, `wizard.error`, `wizard.loadError`, `wizard.retry`
Flow: `web/e2e/wizard.spec.ts`
- [x] Web  - [ ] iOS  - [ ] Android

### Step 1 · Über dich  (web: `app/components/wizard/StepAbout.vue`)
Purpose: name, birth year and the city (spec 4.2 fields 1, 2, 4).
States: empty · filled · searching ("Suche …") · results · no results ("Kein Ort in Deutschland gefunden.") ·
search down · picked (check mark in the field)
Actions → result:
- birth year typed → "Damit bist du <age>." under it once it is a year that makes her 18–99, else the hint
  "Wir zeigen nur dein Alter, nie das Jahr."
- city typed (≥ 2 letters) → Photon is asked 300 ms after the last keystroke (earlier requests aborted);
  results show name and region ("Landkreis Stade, Niedersachsen"); tapping one picks it. Typing over a
  picked city un-picks it.
- "Weiter" → `saveAboutYou({ name, birthYear, city })`. The stored place is sent back unchanged when she did
  not pick another, so her pin does not move.
Edge cases (exact copy):
- empty name: "Bitte gib deinen Namen ein." · empty year: "Bitte gib dein Geburtsjahr ein." · not four digits:
  "Bitte gib dein Geburtsjahr mit vier Ziffern an." · no picked city: "Bitte wähle deinen Ort aus der Liste."
  (wizard only; checked before sending)
- out of range: "Bitte gib ein Geburtsjahr an, mit dem du zwischen 18 und 99 Jahre alt bist." · name length:
  "Dein Name braucht 2 bis 40 Zeichen." · outside Germany: "Bitte wähle einen Ort in Deutschland." (database)
- Photon down: "Die Ortssuche antwortet gerade nicht. Bitte versuch es gleich noch einmal."
- hint under the city: "Wir speichern nur den Ort und setzen deinen Punkt auf der Karte ein Stück daneben."
- sentences go as soon as the field they are about changes
Native note: the result list is a combobox (arrow keys, Enter, Escape on web); a native port uses its search
field with suggestions.
IDs: `wizardAbout.name`, `wizardAbout.nameError`, `wizardAbout.birthYear`, `wizardAbout.birthYearError`,
`wizardAbout.city`, `wizardAbout.cityResult`, `wizardAbout.cityError`, `wizardAbout.searchError`,
`wizardAbout.error`
- [x] Web  - [ ] iOS  - [ ] Android

### Step 2 · Foto  (web: `app/components/wizard/StepPhoto.vue`, `WizardCrop.vue`, `app/composables/useCrop.ts`)
Purpose: an optional photo (spec 4.2 field 0); without one her initials stand for her.
States: initials (the `initialsAvatar` fill and letters, card "Bis dahin stehen deine Initialen für dich. Das
reicht auch, wenn du lieber ohne Bild dabei bist.") · cropping · picked, not yet saved ("So sehen dich die
anderen. Mit „Weiter“ wird es gespeichert.") · stored photo · removal pending ("Dein Foto wird entfernt. Dann
stehen deine Initialen für dich.")
Actions → result:
- "Foto wählen" (the primary button while there is no photo) or a tap on the avatar → the system picker
  (`accept="image/*"`) → the crop screen
- crop: the picture under a round mask over the square; drag (one finger or mouse) to move, pinch / wheel /
  slider / − + to zoom (1–4×); the picture always covers the square. "Übernehmen" → the square is cut out,
  scaled to at most 1024 px (never up) and encoded as JPEG (quality 0.86) on the device; "Abbrechen" or
  Escape → back. The crop is a modal: the app behind it is inert, its title has the focus, focus returns after.
  A rotated phone keeps the same crop, scaled to the new square.
- "Anderes Foto" → picker again; "Foto entfernen" → pending removal (or the picked one is dropped)
- "Weiter" → `uploadAvatar(jpeg)` or `removeAvatar()` if something changed, then on. "Überspringen" → on, a
  picked but unsaved photo is dropped.
Edge cases: a file the browser cannot decode: "Dieses Bild können wir nicht öffnen. Bitte wähle ein anderes.";
storage refusals: "Bitte wähle ein Foto im Format JPEG oder WebP." / "Das Foto ist zu groß. Es darf höchstens
2 MB haben." (cannot happen after the resize, kept for safety)
Native note: PHPicker / photo picker, then the same crop math (`useCrop.ts`, checked by `tests/crop.test.ts`).
IDs: `wizardPhoto.avatar`, `wizardPhoto.initials`, `wizardPhoto.photo`, `wizardPhoto.file`, `wizardPhoto.note`,
`wizardPhoto.change`, `wizardPhoto.remove`, `wizardPhoto.avatarError`, `wizardPhoto.error`, `wizardCrop.dialog`,
`wizardCrop.area`, `wizardCrop.zoom`, `wizardCrop.zoomIn`, `wizardCrop.zoomOut`, `wizardCrop.confirm`,
`wizardCrop.cancel`
- [x] Web  - [ ] iOS  - [ ] Android

### Step 3 · Wochenenden & Genre  (web: `app/components/wizard/StepWeekendsGenre.vue`)
Purpose: the retreat weekends she was at (≥ 1) and her favourite genre (spec 4.2 fields 3, 5).
States: loading · weekends as chips (active weekends, newest first; multi-select) · none active ("Gerade ist
kein Wochenende eingetragen. Frag die Organisatorin.") · genre chips (single-select) · "Andere" with the
"Dein Genre" field (≤ 40)
Actions → result: "Weiter" → `setWeekends(ids)` (only active ids; links to retired weekends stay on their own),
then `setGenre(genre, other)`. The genres are one radio group: one tab stop, arrow keys move and pick.
Tapping "Andere" scrolls to the "Dein Genre" field and focuses it.
Edge cases (exact copy): no weekend: "Wähle mindestens ein Wochenende aus." · no genre: "Bitte wähle ein Genre
aus." (wizard, before sending) · "Andere" without words: "Bitte schreib dazu, welches Genre du meinst."
(database) · a weekend retired meanwhile: "Eines dieser Wochenenden gibt es nicht mehr. Bitte wähl noch
einmal aus." · saved before the weekend list has loaded (or it failed): "Die Wochenenden laden noch. Bitte versuch
es gleich noch einmal." (nothing is sent: an empty list would unlink every weekend)
Genre labels: Literarische Fiktion, Klassiker, Krimi & Thriller, Fantasy & Science-Fiction, Romance,
Historischer Roman, Sachbuch, Biografie & Memoir, Lyrik, Young Adult, Andere.
IDs: `wizardWeekends.weekend` (`aria-pressed`), `wizardWeekends.weekendsError`, `wizardWeekends.genre.<key>`
(`aria-checked`), `wizardWeekends.genreError`, `wizardWeekends.other`, `wizardWeekends.otherError`,
`wizardWeekends.none`, `wizardWeekends.error`
- [x] Web  - [ ] iOS  - [ ] Android

### Step 4 · Top 3 and Step 5 · Nicht meins  (web: `app/components/wizard/StepBooks.vue`)
Purpose: three favourite books (≥ 1) and up to three she could not stand (optional) (spec 4.2 fields 6, 7).
States: three grouped fields, each a title (≤ 120) over an optional author (≤ 80)
Actions → result: "Weiter" → `setBooks(kind, rows)`: rows without a title are left out, the order is kept,
the list replaces the old one. "Nicht meins" can be skipped.
Edge cases (exact copy): no top book: "Trag mindestens ein Lieblingsbuch ein." (wizard, under the first book,
which turns red) · lengths: "Jedes Buch braucht einen Titel mit höchstens 120 Zeichen." / "Der Name der
Autorin oder des Autors darf höchstens 80 Zeichen lang sein." (database)
IDs: `wizardTop.title`, `wizardTop.author`, `wizardTop.booksError`, `wizardTop.error`; `wizardHate.*` alike
- [x] Web  - [ ] iOS  - [ ] Android

### Step 6 · Über mich  (web: `app/components/wizard/StepBio.vue`)
Purpose: a short bio (≤ 300, optional) and the step that completes the profile.
States: text area with a "n/300" counter · completion refused (banner + links)
Actions → result: "Weiter" → `setBio(text)` (blank removes it), `passStep('bio')`, `completeProfile()`,
profile reloaded → `done`. "Überspringen" does the same without saving the text.
Edge cases: completion refused → the database's sentence, e.g. "Für dein Profil fehlt noch: Geburtsjahr und
mindestens ein Lieblingsbuch.", and one row per missing piece leading to its step ("Name ergänzen",
"Geburtsjahr ergänzen", "Wohnort ergänzen", "Genre wählen", "Genre beschreiben", "Wochenende wählen",
"Lieblingsbuch eintragen"). Too long: "Dein Text darf höchstens 300 Zeichen lang sein." (cannot be typed,
`maxlength`).
IDs: `wizardBio.text`, `wizardBio.counter`, `wizardBio.bioError`, `wizardBio.error`, `wizard.missing`,
`wizard.missingSentence`, `wizard.missing.<field>`
- [x] Web  - [ ] iOS  - [ ] Android

### Fertig  (web: `app/components/wizard/WizardDone.vue`)
Purpose: the end of the wizard; the map is open now (spec 4.1 U5). One of the two places of the bow.
States: the bow, "Dein Profil steht", "Die Karte ist jetzt für dich offen. Du siehst, wer sonst auf deinen
Wochenenden war, und kannst die Ersten anschreiben.", her own card (avatar or initials, name, "<age> · <city>",
Wochenenden as a ✦ list, Lieblingsgenre — her own word for "Andere")
Actions → result: "Zur Karte" → `/karte`. The profile was reloaded before this screen, so the gate is open
without a reload. Reached only with a complete profile; `/profil/assistent` leads here from then on.
IDs: `wizardDone.screen`, `wizardDone.title`, `wizardDone.card`, `wizardDone.name`, `wizardDone.ageCity`,
`wizardDone.genre`, `wizardDone.toMap`
- [x] Web  - [ ] iOS  - [ ] Android

### Profil bearbeiten  (web: `app/pages/profil/bearbeiten/index.vue`, `[section].vue`)
Purpose: edit a complete profile one section at a time, in the wizard's own forms.
States: list (Foto with the avatar, Über dich, Wochenenden & Genre, Top 3, Nicht meins, Über mich — each with a
one-line summary, "Noch leer" when empty) · section (the step's form, no progress, "Speichern", back chevron)
Actions → result:
- a row → `/profil/bearbeiten/<section>`; back chevron → the list; the list's back chevron → `/profil`
- "Speichern" → the section saves; refused → its sentence, she stays; saved → profile reloaded → `/profil`
- the photo section without a photo offers "Foto wählen" as the primary action
- an incomplete profile opening edit mode → `/profil/assistent`
Edge cases (exact copy, all from the database, nothing is checked before sending here): emptying name, birth
year, city or genre: "Name, Geburtsjahr, Wohnort und Genre gehören zu deinem Profil und können nicht leer
bleiben." (banner) · the last top book: "Mindestens ein Lieblingsbuch gehört zu deinem Profil." · the last
weekend: "Mindestens ein Wochenende gehört zu deinem Profil."
IDs: `profileEdit.back`, `profileEdit.<section>`, `profileEdit.loadError`; inside a section the wizard's IDs
- [x] Web  - [ ] iOS  - [ ] Android

Deviations from the prototype (`proto-c/screens/assistent`), on purpose:
- Six steps, not the prototype's ten fields: the owner's order (Über dich first, photo second, no phone number),
  so the counter reads "Schritt n von 6".
- Age is asked as a birth year (decided), with the resulting age shown under it.
- Optional steps say "Überspringen" (not "Später"); required steps keep the prototype's "Zurück" under "Weiter".
- City results show the region on a second line instead of right-aligned: German regions ("Landkreis Stade,
  Niedersachsen") are too long to share a line with the name.
- "Weiter" is never disabled for an empty step: it says what is missing instead, which a screen reader announces.
