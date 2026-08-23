## Trappist — Design Brief for Google Stitch

### App

Trappist — a private community app for women who attend small weekend book retreats (about ten people per weekend). Members see each other on a map of Germany, read each other's book-centric profiles, send a connection request, and chat once it's accepted. Not a dating app, not a social feed. Think "a quiet address book with faces on a map".

### Vibe

Warm, calm, paper-like. People are the hero: avatars and names are the most important pixels on every screen. Chrome recedes. Nothing busy, nothing shouty, nothing glossy.

### Platform

iOS-first, iPhone 15 Pro, light mode only. Follow Apple HIG and the latest iOS design language for structure (large titles, floating tab bar, native bottom sheets, toolbars) — but keep it **matte and minimal**: no liquid glass, no gradients, no glow. The only translucent element in the whole app is the floating tab bar.

### Visual system

**Colors**
- Background `#F9F7F4`, cards/sheets/inputs `#FFFFFF`, grouped backgrounds and resting chips `#F3F0EC`, pressed `#ECE8E3`
- Text `#1C1A18` (never pure black), secondary `#504441`, placeholder `#827470`, hairlines `#D4C3BE` at 0.5px
- One accent: warm brown `#442A22` (primary buttons, active tab, links), white text on it
- Soft accent `#FFDBD0` with `#2C160E` text for selected chips, request badges, highlighted rows
- Success (connected, delivered): muted teal `#4A6361`. Error `#BA1A1A` / `#FFDAD6`
- Initials-avatar fills: `#D4ADA1 #E1C299 #A0BAB7 #CFC5B8 #E7BDB1 #C9B8A8`

**Typography**
- Newsreader (serif, weight 500–600) for screen titles, headings and people's names only
- Manrope for everything else: body 17/24, label 15/20, caption 13/18, overline 12 uppercase tracked
- Tabular figures for numbers

**Shape & depth**
- 8pt grid, 20px screen margin, 16px card padding
- Radii: inputs 12, cards 16, sheets 24 top, buttons and chips fully rounded (pill)
- Continuous (squircle) corners
- Two shadow levels only: cards `0 4 20 rgba(28,26,24,0.06)`, floating chrome `0 6 24 rgba(28,26,24,0.10)`
- No borders on buttons; hierarchy via background shifts, not lines

**Chrome**
- Floating pill tab bar with three items: Karte · Inbox · Profil. Active item in accent brown, inactive in placeholder gray. Small accent dot on Inbox for unread.
- Large title on tab roots, inline title + back chevron on pushed screens
- Native bottom sheets with grabber, medium and large detents

**Components**
- Avatar: circle, photo or initials; on the map 40px with a 2px white ring, own avatar adds a 2px accent ring
- Primary button: accent fill, pill, 50px tall, full width in forms. Secondary: `#F3F0EC` fill, dark text. Tertiary: accent text only. Destructive: red text, isolated at screen bottom
- Chips: pill, `#F3F0EC` at rest, `#FFDBD0` selected
- Inputs: white, 12px radius, hairline, label above in caption gray, no floating labels
- Chat bubbles: own = accent fill / white text, other = `#F3F0EC` / dark text, max width 78%
- Empty states: one monochrome symbol (48px), a serif heading, one sentence, optional primary button

### Language

All UI copy in **German, informal "du"**. Warm and short, no exclamation marks, no emoji. Say "Mitglied", never "User"; never "Match". Buttons: "Verbinden", "Annehmen", "Ablehnen", "Nachricht", "Nummer teilen", "Speichern", "Weiter".

### Navigation

Auth → Onboarding wizard (full-screen, step-by-step) → Tabs: Karte · Inbox · Profil.
Map → profile bottom sheet → (Connect) → Inbox → Chat. Profile tab → Bearbeiten, Einstellungen, Admin (organizer only).

### Screens to generate (light mode, iPhone 15 Pro)

**1. Willkommen**
- Serif wordmark "Trappist", one-line tagline, soft illustration-free hero (a cluster of 5–7 overlapping initials avatars in the fallback palette, like a small constellation)
- Buttons: "Mit Apple fortfahren" (black, Apple style), "Mit Google fortfahren" (white with hairline), tertiary "Mit E-Mail anmelden"
- Footer: small caption with links to Datenschutz and Nutzungsbedingungen

**2. Registrieren (E-Mail)**
- Inline title "Konto erstellen", fields: E-Mail, Passwort, **Einladungscode** (with a small helper "Du bekommst den Code von Nina")
- Checkbox row: "Ich akzeptiere die Nutzungsbedingungen und die Datenschutzerklärung"
- Primary "Weiter". Tertiary "Ich habe schon ein Konto"

**3. Anmelden**
- E-Mail, Passwort, "Passwort vergessen?" tertiary, primary "Anmelden"

**4. Passwort vergessen**
- Single email field, primary "Link senden", and the success state afterwards

**5. Onboarding wizard — 7 steps**, each a full screen with a thin segmented progress indicator at the top (7 segments, accent for done), large serif question as title, one input area, primary "Weiter" pinned above the keyboard, tertiary "Überspringen" only where optional.
- 5a Foto: big circular placeholder (120px) with camera icon, "Foto hinzufügen" secondary button, preview of the initials fallback below ("So siehst du ohne Foto aus")
- 5b Name & Alter: two inputs
- 5c Wochenenden: vertical list of selectable weekend rows (date range in caption, location), multi-select with check on the right
- 5d Wohnort: search field, list of city results, selected city shown as a chip; a small note "Nur deine Stadt wird gezeigt, nie deine Adresse"
- 5e Lieblingsgenre: wrapped chips (Roman, Krimi, Fantasy, Sachbuch, Lyrik, Klassiker, Liebesroman, Biografie, Anderes), single select
- 5f Top 3 Bücher: three stacked inputs numbered 1–3 with placeholder "Titel, Autorin"
- 5g Nicht meins: same as 5f, optional, with "Überspringen"
- 5h Fertig: centered large avatar with name, "Willkommen, Lena", short sentence, primary "Zur Karte"

**6. Karte (tab 1)**
- Full-bleed map of Germany in a muted palette matching the app (land `#F9F7F4`, water `#E3E8E7`, faint borders, no POIs, labels in secondary gray)
- Circular avatar markers (40px) scattered across cities; a few clusters rendered as a circle with a count on `#FFDBD0`
- Own avatar with accent ring near e.g. Köln
- Top: large title "Karte" on an opaque band; beneath it a horizontal row of filter chips "Alle", "Mai-Wochenende", "September-Wochenende"
- Floating tab bar at the bottom
- Also generate the **empty state** variant: same map with only the own avatar, a small card at the bottom: serif "Noch ganz still hier", sentence "Sobald weitere Mitglieder dabei sind, siehst du sie auf der Karte."

**7. Profil-Sheet (on the map, medium detent)**
- Grabber, avatar 96 centered, serif name, "28 · Leipzig" caption
- Overline sections: WOCHENENDEN (chips), LIEBLINGSGENRE, TOP 3 (three lines "Titel — Autorin"), NICHT MEINS, ÜBER MICH
- Pinned bottom primary button "Verbinden"
- Generate 4 variants of the bottom button: "Verbinden" (primary), "Angefragt" (secondary, muted), "Annehmen" + "Ablehnen" (primary + tertiary side by side), "Nachricht" (primary)
- Overflow "…" in the sheet header with Blockieren / Melden

**8. Inbox (tab 2)**
- Large title "Inbox"
- Section "Anfragen": horizontally scrollable small cards (avatar 56, name, city, "Annehmen" small primary + "Ablehnen" tertiary); badge count in the overline
- Section "Nachrichten": list rows — avatar 48, serif name, last message preview in secondary gray, time caption right, unread dot in accent. Rows separated by background bands, not dividers
- Empty state: symbol, "Noch keine Gespräche", "Verbinde dich auf der Karte mit jemandem."

**9. Chat**
- Inline toolbar: back chevron, centered avatar 32 + name (tap opens profile), "…" trailing
- Day separators in caption
- Bubbles as specified; a "Nummer teilen" system card rendered inline: white card, phone icon, number in bold, "Kopieren" / "Anrufen" tertiary actions
- Composer: pill input "Nachricht…", leading "+" button that reveals the single option "Nummer teilen", trailing send arrow in accent
- First-message state: small centered card "Ihr seid jetzt verbunden" with both avatars overlapping

**10. Profil (tab 3)**
- Large title "Profil", hero: avatar 96, serif name, "28 · Köln", small secondary "Bearbeiten" pill
- The own profile shown as others see it (same sections as the sheet)
- Grouped list below: Einstellungen, Datenschutz & Nutzungsbedingungen, Impressum
- For the organizer: an additional row "Verwaltung" with a small accent-soft badge

**11. Profil bearbeiten**
- Inline title, the wizard fields as a single scrollable form grouped with overlines, photo at top with "Foto ändern" / "Entfernen"
- Private section "Telefonnummer" with helper "Wird nur geteilt, wenn du es in einem Chat auswählst"
- Primary "Speichern" pinned at bottom

**12. Einstellungen**
- Grouped list: Benachrichtigungen (toggles: Neue Nachrichten, Anfragen), Sprache (Deutsch / English), Blockierte Mitglieder, Daten exportieren, Abmelden
- Destructive "Konto löschen" isolated at the very bottom, plus its confirmation sheet

**13. Verwaltung (organizer only)**
- Grouped list entry screen: Wochenenden, Einladungscodes, Mitglieder, Meldungen (with count badge)
- 13a Wochenenden: list with title, date range, location, active toggle; "+" to add; simple add/edit form
- 13b Einladungscodes: list rows with code in monospace-ish bold, label, "3 / 10 verwendet", expiry caption; "Neuer Code" sheet with label, max uses, expiry
- 13c Mitglieder: searchable list with avatar, name, city, weekend count; row action sheet "Entfernen"
- 13d Meldungen: rows "Anna hat Mia gemeldet", reason, timestamp; "Erledigt" tertiary action

**14. System states**
- Generic error sheet "Keine Verbindung. Wir versuchen es gleich noch einmal." with "Erneut versuchen"
- Loading skeletons for the Inbox list and the profile sheet in `#E5E0DA`

### References

- **Apple Find My / Maps**: map with avatar markers, bottom sheet detents
- **Apple Contacts / Messages**: list rows, chat composer, toolbar pattern
- **Apple Books**: serif titles, warm paper surfaces
- **Fable**: warmth and generous whitespace

### What to avoid

No liquid glass (except the tab bar), no gradients, no glow, no inner highlights, no dark mode, no emoji, no illustrations of people, no colored icons, no more than one accent color on a screen, no dating-app patterns (no swiping, no hearts, no "match"), no custom navigation.
