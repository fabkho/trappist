# Trappist — Spec Sheet (v0.1, 2026-08-23)

> Working name: **Trappist** (placeholder, after TRAPPIST-1 — seven small worlds in a tight orbit; now only the repo's name, the
> public name is **Bookretreats**, docs/DESIGN.md §6). App for a small community of women
> who attend weekend retreats (books, conversation, connection). ~10–50 users.

## 1. Goals

- Members create a profile, see each other on a map of Germany, connect and chat.
- Organizer (admin) manages retreat weekends and members.
- Small, safe, low-maintenance. Privacy-by-default.

Non-goals (v1): public discovery, payments, event booking, desktop layouts.

## 2. Platform & Stack

**The PWA is the app** (decided 2026-09-28): a mobile-first web app, installable from the home screen,
is what members get and the reference for everything else. Whether a native app follows is decided
after the group has used it (§8, M7); the SwiftUI scaffold for such a port is parked in `ios/`. If one
is built, the order is **PWA → Swift → Kotlin**: Swift ported from the PWA's behavior with AI help,
Kotlin as a 1:1 port of Swift.

| Layer | Web (reference) | Notes |
|---|---|---|
| Framework | **Nuxt 4, SPA** (`ssr: false`), TypeScript | Everything is behind sign-in: no SEO, no server rendering. `nuxt generate` → static files |
| Installable | `@vite-pwa/nuxt` (manifest, service worker) | Home-screen install; required for Web Push on iOS 16.4+. The module writes `manifest.webmanifest` but links it only through `<NuxtPwaManifest />`; nothing used it, so for a while Chrome on Android saw no manifest and a "home screen" shortcut opened with Chrome's header. `nuxt.config.ts` now puts `<link rel="manifest">` in the static head (`tests/pwa-manifest.test.ts`). Updates: `registerType: 'prompt'`; the app looks for a new release itself (start, foreground, every 30 min: worker `update()` plus the deployed build id) and asks with a sheet „Neue Version verfügbar“ before it reloads; Einstellungen has the version and „Nach Updates suchen“ (docs/parity.md, „App-Update“). |
| Architecture | Page → Pinia store → repository (`app/data/`) | Mirrors View → ViewModel → Repository, so a native port maps 1:1 |
| Backend | **Supabase** via `@supabase/supabase-js` | Auth, Postgres, Storage, Realtime, Edge Functions. All rules live in the database (RLS, triggers, RPC) |
| Auth | Passwordless email code (OTP), later Sign in with Apple and Google | No passwords anywhere |
| UI | Tailwind v4, Reka UI (accessible primitives), `vaul-vue` (bottom sheets) | Mobile patterns only: tab bar, sheets, 44pt touch targets. Added as screens need them |
| Map | MapLibre GL JS + free tiles (OpenFreeMap or MapTiler free tier) | Same library family, style and tiles a native app would use. Bounded to Germany initially |
| Geocoding | Geoapify autocomplete (key `NUXT_PUBLIC_GEOAPIFY_KEY`); Photon only without a key, in dev and CI (city-level only) | Asked while she types in the city field; only the picked city is stored (§7, `web/app/data/cities.ts`) |
| Push | Web Push, sent from a Supabase Edge Function | |
| Design tokens | `design/tokens.json` → Style Dictionary → Tailwind `@theme` CSS (and Swift) | Never hand-edit generated token files |
| Fonts | Lora (incl. italic), Poppins via Fontsource, latin subset | Self-hosted, precached |
| i18n | German only (decided 2026-08-31), copy in one module per platform | No translation layer |
| Hosting | Cloudflare Pages | Same as `bookretreats` |
| Analytics/crash | Sentry (optional) | |

**Native, if built** (`ios/` is scaffolded and parked): SwiftUI, Swift 6, iOS 17 target designed for
iOS 26+, XcodeGen, `supabase-swift`, MapLibre Native, APNs; Kotlin/Compose with `supabase-kt` and FCM
for Android. Rules in `ios/AGENTS.md`.

## 3. Roles

- **Member** — default after signup.
- **Admin** ("Orga") — organizer. Manages weekends, invite codes, members, reports in the Orga tab.
  Needs no profile of her own: the owner's admin account never completes one and stays invisible to
  members. Made server-side only (README "Making an admin"). An admin who does complete one may **hide
  it from members** in her settings (4.5), and show it again; the host cannot.
- **Host** ("Gastgeberin") — at most one admin who is also the host: members see a small
  "Gastgeberin" label next to her, and she alone may write to a member without a connection
  (birthday wishes, a question about a weekend). She hosts every weekend, so she needs none (4.2).
  Set server-side only (README "Making the host").

## 4. User Stories

### 4.1 Onboarding & Auth
- U1 **Email first.** One screen asks for the address; a six-digit code sent by mail proves it. A known
  address goes straight to the code, an unknown one to the invite step — nobody chooses between
  "sign in" and "sign up". Apple and Google follow later.
- U2 An address with no account requires a valid **invite code** (admin-generated, optional
  expiry/uses). Prevents fake accounts. No name is asked here; the profile wizard collects it.
  **Each code belongs to a weekend** (one code shared by everyone of that weekend): signing up with
  it gives her that weekend. A code without a weekend is the Orga's own (onboarding another admin): it
  admits and gives none.
  A use is spent when the address is proved, not when the code is asked for, so a mistyped address
  costs nobody an invite slot; signups left unfinished for a day are deleted.
- U3 Accept the privacy policy on signup. Trappist has no terms of use of its own yet, so the
  checkbox promises only what exists; its own Terms and Privacy pages arrive with #22 and the terms
  join the checkbox then. Enforced and recorded by the database (`accounts.terms_accepted_at`),
  never by the client alone.
- U4 Nothing to reset: signing in on a new phone is the same six-digit code. The address is the account.
- U5 Map/Friends are **locked until profile is complete** (required fields below).
- U6 The invite QR code encodes `/sign-in?code=<CODE>`; the signup step's invite field is prefilled
  from it. A banned address (4.6) cannot sign up, and a banned member's code is refused at sign-in.

### 4.2 Profile (create/edit — same screen, step-wise wizard on first run)

The wizard asks for one thing: "Über dich" (name, date of birth, location). **The profile is created when she leaves that step**
(map and Friends open); everything after it is a bonus with "Überspringen", and while photo, genres, Lieblingsbücher or her
words are empty Mein Profil offers a card "Profil vervollständigen" that resumes the wizard at the first of them (test round 8).
| # | Field | Type | Required |
|---|---|---|---|
| 0 | Photo | Image upload (crop to square, resized ≤1024px) or generated fallback avatar (initials + color) | no |
| 1 | Name | text, 2–40 chars | yes |
| 2 | Date of birth | full date; 18–99 years old on the day it is written. Members see her exact age and her birthday's day and month, never the year; the Orga sees the whole date | yes |
| 2a | Beruf | optional text ≤60 chars, shown under her name | no |
| 2b | Würde gern mal leben in | optional text ≤60 chars: a city she would like to live in for a while (test round 10). Plain text, no coordinates, not on the map and not in matching; one more labelled row in the facts of her profile. Edited in Profil bearbeiten (Über dich) and in the wizard's last step | no |
| 2c | Buchempfehlung („Empfiehlt jedem“) | optional: one book picked in the book search (cover, title, author, ISBN, Klappentext) and a sentence why, ≤200 chars (test round 10). Shown as a card on her profile; a tap on another member's card opens the book sheet. Not a matching input. Edited in Profil bearbeiten (Bücher) | no |
| 3 | Weekends | read-only: from her invite code(s) and the Orga; she never picks or removes one. Another weekend's code is redeemed in Profil bearbeiten ("Einladungscode einlösen") | no (someone who joined with an Orga code has none until a code or the Orga adds one); the host is at every weekend |
| 4 | Location | city search → pick one result; stored as city name + lat/lng. Optional **second place** (Zweitwohnsitz, "zweite Heimat") in the same shape, removable at any time (test round 10) | yes (the first one); the second place is optional |
| 5 | Favorite genres | multi-select from the Orga's list (4.6, Profil-Auswahl), any number from none to all (+ "other" with free text) | no |
| 6 | Lieblingsbücher | 0 to 10 × title (free text with a book search: a suggestion fills title, author and cover; a title as typed is saved alone, there is no author field), in her order | no |
| 7 | Hat mir nicht gefallen: books I couldn't stand | 0 to 10 × title, same search | no |
| 8 | Short bio | text ≤300 chars | no |
| 9 | Phone number | stored privately, only shared via explicit action (see 4.4) | no |
| 10 | „Mehr über dich" (wizard's last step; in Profil bearbeiten its fields are rows of their own) | Lieblings-Serien & Filme (0 to 10, picked from TMDB's search, with their posters) · SuB-Leichen (≤10 books, a title, and the author when the book search found it) · SuB-Höhe (a range — unter 20, 20–50, 50–100, 100–200, 200+ — and, optionally, the exact number) · Lesesprache (Deutsch, Englisch, gemischt) · Lese-Format (Print/Buch, eBook, Hörbuch; several) · Auto-Buy-Autor:innen (≤10 authors whose every book she buys unseen, picked in an Open Library author search or typed as it is; a shared one is a reason in matching) · Drink der Wahl (≤3 from the Orga's list, first Kaffee, Matcha, Tee, Red Bull, + "Andere" with own word) · Top 3 Lieblings-Emojis (≤3, each one emoji) · Hobbys (≤5 from the Orga's list + "Andere") · Externe Links: Goodreads, Fable and Bookie (the link to her profile each), READO, Instagram, TikTok (a name each; only connected members see them) | no, every one |

- **Weekends come from invite codes.** The wizard has no step for them (test round 8; it showed hers read-only before): they
  stand in the facts of Mein Profil ("Wochenenden": a numbered Volume, or a weekend with a title of its own — the London
  weekend, owner 2026-10-14; the host's line is unchanged) and in Profil bearbeiten (read-only, with the code to redeem).
  "Einladungscode einlösen" (Profil bearbeiten) adds another weekend's code: one use of the code, like
  a signup; refused when the code is unknown, revoked, expired, used up, has no weekend, or the weekend
  is already hers.
- **„Mehr über dich" is structured** (keys for suggestions, free text only for "Andere"), so a later matching can
  compare profiles field by field. The suggestion lists live in one place in the web data layer
  (`app/data/more.ts`) and in the database's checks. Her six external links (Goodreads, READO, Fable, Bookie,
  Instagram, TikTok) are shown only to members she is connected with (and the Orga), never on the map; the public
  fields follow the profile gate like the rest.
- **Beruf and birthday (r4-profile-fields).** `profiles.job` is an optional free text of at most 60 characters,
  visible to members. Members also see her birthday's **day and month** (`member_profile().birthday`, `MM-DD`);
  the year of birth stays hers (`own_birth_date()`) and the Orga's (`admin_member()`).
- **Profil bearbeiten is one page of settings rows** (the owner, r4-profile-mocks; Libellus' Profile → Account): a
  hero (her face, name, Beruf), then groups Über dich · Lesen · Bücher · Mehr über dich · Externe Links, every field
  its own row (icon, label, value, chevron). A row opens one sheet with just that field; „Sichern“ checks it on the
  device, puts the write on the save queue and closes at once; Cancel discards. Geburtstag (the native date picker
  over the row) and Lesesprache (a small segmented control) change in their row and save on change. A refusal from
  the database comes back as a sentence under that row's group with a link that reopens its sheet. An empty platform's
  sheet offers the names she gave on another platform as chips („@name übernehmen“); nothing is filled in by itself.
  `/profil/bearbeiten/<section>` is gone (old addresses lead to the page, `?feld=<row>` opens a row's sheet).
- **No live GPS.** Location is a city picked once; no background tracking.
- **A member may give two places** (Wohnort + Zweitwohnsitz / "zweite Heimat", test round 10): the same search,
  the same rules, optional and removable. She appears at both on the map (a second pin in the same style, either
  one opens the same profile), the profile head names both ("Hannover · Greifswald"), and matching counts the
  nearer of the up-to-four pairs — "same city" and "near" hold over both places.
- A map pin is **jittered ±~2 km** around the city center (the second one around its own center) so home addresses are never inferable.

### 4.3 Map (tab 1)
- Map of Germany, members shown as circular avatar markers at their (jittered) city position; a member with a second place has a second marker at that place, the same style and the same profile behind it.
- Clustering when markers overlap (MapLibre cluster layer).
- Filter chip: "All" / by weekend. The host appears under every weekend. The weekends she was at herself
  come first and their chips are marked as hers (the order itself is unchanged).
- Tap avatar → bottom sheet with profile (photo, name, age, city, weekends, genre, top/hate books, bio). For the
  host, one line ("Bei allen Wochenenden dabei, als Gastgeberin") stands instead of her weekends. **A weekend is a numbered Volume — "Volume 3" — or has a title of its own** (owner, 2026-10-14: the London weekend is no Volume and reads "Weekend London"); one helper says how it reads (`weekend_name()` in SQL, `weekendLabel()` in the app: the title if it has one, else "Volume N"). `weekends.title` carries that name: a trigger derives `'Volume ' || volume` whenever the weekend has a number, and the Orga's form writes the title for a weekend without one.
- Primary button: **Connect** (states: Connect / Requested / Connected → "Message").
- Own avatar highlighted; tapping it opens Profile tab.
- Empty state when <2 members.

### 4.4 Connections & Friends (tab 2, `/friends`; it was the Inbox)
- Connect = **request**; recipient accepts or declines. Only connected members can chat.
- Friends lists: pending requests (incoming/outgoing) stay as they are; below them two flat sections:
  **„Gespräche“** (1:1 chats) and **„Gruppen“** (private groups, call/buddy-read groups and joined communities,
  marked public). Each section orders pinned rows first, then by latest message, newest first (r10; a chat without
  a message yet stands below all of them), with the unread badge inside the row (no unread section of its own).
- **Search, pin, hide, multi-select** (docs/plans/chat-list-and-communities.md, L1–L5): one full-width pill search
  above both sections, local over her own chats, groups and communities (name/title and last-line preview); hidden
  1:1 chats are found too, never unjoined communities. Pin is per member and unlimited, with a pin mark on the row.
  Deleting a 1:1 hides it for her only (connection and history stay; a new message or opening it brings it back);
  deleting a group/community leaves it. Press-and-hold on a chat/group row enters selection mode (about 450–500 ms,
  cancelled by movement; tap toggles), with pin/unpin, delete/leave and cancel in the header and one adaptive confirm
  sheet; a row-menu action gives keyboard/screen-reader access. A query or Escape leaves selection mode.
- 1:1 chat: text messages, realtime (Supabase Realtime), read receipts optional.
- **Group chats** (docs/plans/groups.md): up to 30 members. Made by hand from „Neue Gruppe“ (Gespräche → „Neue Gruppe“),
  or from her own „Wer liest mit?“ call (the author creates it, the joiners are invited). Her hand-made group still
  starts with her and at least two others; the picker offers every addable visible member, not only her connections,
  and admins may add any such member later. Admins rename, change the picture, add and remove members, make and take
  back admins (the last admin cannot go); a member leaves with a line for everyone. No read receipts, no phone
  sharing. A block inside a group hides the two from each other only. Mute per group (8 hours, a week, always). A
  message can be reported; the Orga then sees that one message, nothing else.
- **Communities** (docs/plans/chat-list-and-communities.md): public group chats open to every registered member,
  up to 200 members, `history = 'all'`, no buddy reads, no call book. Any complete member creates one from the
  Communities screen with title 1–60, required description 1–200, optional picture and optional initial members
  (0–199); 3 per rolling 24 h (Orga admins unlimited). Anyone complete joins (30 per rolling 24 h), sees discovery
  (joined first, then others, by recent activity) and a non-member preview `/communities/<id>` with title,
  description, picture and member count, never a roster. A community's notifications start **off** for added/joined
  members (on for the creator) and are an opt-in switch; mute stays separate. `group_added`/`group_invite` pushes
  still go out, `group_message` is gated on that opt-in. Joined communities appear in „Gruppen“ with the public
  mark; leaving deletes an empty community; the last admin hands over as in a group.
- **Buddy reads** (inside a group): one book with chapters, each chapter its own comment thread. Admins start one (at most three
  active), divide it into chapters and finish or archive it. A member marks how far she is („Wie weit bist du?“); the threads
  open up to her mark, the rest is veiled on her device until she opens it. Answers to her comment are pushed (switch
  „Antworten in Buddy-Reads“).
- **Photos and GIFs** in the chat: "Foto" picks one from her gallery (scaled on the device to ≤ 1600 px and
  ≤ 2 MB, re-encoded as JPEG, so no EXIF: no place, camera or time); "GIF" opens a picker (search; when empty,
  bookish GIFs by chips — BookTok, where it opens, Lesen, Bücher — or KLIPY's trending; KLIPY, strictest content filter, the
  field says "Search KLIPY" and the foot "Powered by KLIPY"). The phone talks to KLIPY itself, as KLIPY's
  integration requirements ask (requests and media loads from the end user's client, results in KLIPY's order,
  nothing copied): a sent GIF is KLIPY's address in the message. Photos live in the private bucket
  `chat-media`, readable by the two members of the conversation only (blocks and bans end it). Sent
  optimistically like a text, with retry. Friends: "Foto" / "GIF"; push: "Ida hat dir ein Foto geschickt." /
  "… ein GIF geschickt."
- **Voice messages** (r6): while the field is empty the microphone stands where send is. **Tap to start, tap to send**
  (hold-to-record is hard for two minutes, collides with the iPhone's long press and has no path for VoiceOver): the composer becomes a
  recording bar (✕, live level bars, a timer, send), at most **2 minutes** (it stops itself, the recording can still be sent), a
  tap under a second is no message, a refused microphone is told in German. The bubble has a play/pause button, the waveform as
  progress bar and the length; one voice plays at a time. Recorded as `audio/mp4` wherever the browser can (Safari, Chrome 126+),
  else webm/opus, ogg/opus (Firefox); the real type is stored; a device that cannot play a type says so (no transcoding;
  matrix in docs/parity.md). A voice message is a media message of `media_kind = voice`: same bucket, queue, retry, reactions,
  deletion rules and sweep as a photo. Friends: "Sprachnachricht"; push: "Ida hat dir eine Sprachnachricht geschickt."
- **Reactions** on messages (test round 2): a fixed set of six (❤️ 😂 😮 😢 🔥 📚), one per member and
  message — another replaces hers, the same again takes it back. A long press on a bubble (hers or mine)
  opens a small bar over it; without a long press, the bubble's „Reagieren“ button (out of sight until
  focused: VoiceOver, keyboard) or the pill. The pill on the bubble's corner shows the emoji, a 2 when both
  chose the same. Live to both, never a push.
- **Share phone number** action inside chat: sends a system message containing your number (one-tap, reversible by not sharing; never auto-shown).
- Block user (hides them from map, ends chat). Report user (reason → admin).

### 4.5 Profile & Settings (tab 3)
- Edit all profile fields.
- Her books stand in three piles, each its own part and each the same horizontal row of covers (it scrolls sideways):
  Lieblingsbücher (0 to 10), SuB-Leichen ("Gekauft, aber noch nicht gelesen.", 0 to 10), Hat mir nicht gefallen (0 to 10). Add a book
  straight from a pile: the "+" after her Lieblingsbücher (and after her SuB-Leichen while it has
  room) opens the book search there; the book picked is saved to that list at once, like an edit (its cover flies into place).
- Notification toggles, language, logout.
- **Delete account** (in-app, required by Apple): removes profile, photo, messages; anonymizes the other side's chat.
- **Export my data** (JSON email) — GDPR.
- Links: Terms, Privacy, Imprint.
- **Version and "Was ist neu"**: under the last group of Einstellungen one quiet line "Version 1.2.0 · Was ist neu"
  opens a sheet with the release's notes. The notes are written for members by hand, in German ("du", a few
  bullets, one file per release with member-facing changes); `CHANGELOG.md` is developer English and not shown.
  Without a note for the current version the line still shows, nothing opens by itself and the sheet shows the
  newest older note. After an update the signed-in app opens the sheet once on each device (the last version seen
  is kept locally; a first start only remembers it).
- **"Für Mitglieder sichtbar"** (every account; public by default): any account (member, admin or host)
  hides her profile from members without removing it. Hidden, members (and other admins on their map) see
  her exactly as an unfinished profile: not on the map, no sheet, no request to her; she still sees
  everybody but asks nobody while hidden. Existing conversations, pending requests and groups stay on both
  sides; the Orga still sees her ("verborgen"). Her profile tab says "Für Mitglieder ausgeblendet".

### 4.6 Orga (inside the app, admins only: a 4th tab "Orga")
- Built as variant C "Liste" with A's tiles as the head (`fabkho/proto-orga`): an overview (counts,
  today's and this week's birthdays with "Gratulieren", the next weekend), then grouped rows into
  every section. A member's tab bar stays at three; `my_role()` says which.
- Weekends: create (past ones too), edit, retire (active flag); upcoming / past / retired with attendee
  counts; who went; "Einladung für dieses Wochenende" (a new code with it preselected).
- Invite codes: label, max uses, optional expiry, the weekend it belongs to (preselected; "Ohne
  Wochenende (nur für die Orga)" is the explicit exception), a generated code (for a Volume `VOLUME3`, for a weekend with a title of its own that title read as a code — "Weekend London" → `WEEKENDLONDON`, umlauts transliterated, "-2" when taken; without a weekend a readable one from the label and year) or
  her own; usage, remaining, who joined with it and who redeemed it; revoke (refused at signup like an
  expired code); a QR.
- Members: search, filters (all, incomplete, admin, banned), one member's profile and account facts
  (address, joined, invite, birthday, role, host, reports about her); **who is connected with whom**: a
  counter on every row, the filters „Ohne Verbindung“ and „Nur eine“, and „Verbunden mit“ on the member
  (name, since when, shared Volumes). Only accepted connections and only members not banned: never a
  request (open or declined), never a message (`admin_connection_pairs()`; the Datenschutz says so, and
  the connect button's line „Die Orga sieht Verbindungen, nie Nachrichten.“); her weekends, where the Orga adds
  one (from the active weekends) or removes one, logged in the Protokoll; an admin who hid her profile
  is marked "verborgen".
- **Ban** ("Sperren"): the account is locked (data kept, reversible) and the address blocked. From that
  moment she is invisible to everyone, every request of hers is refused (her old token too), she
  cannot sign in again, and her address cannot sign up again. Not herself, not the host, not the last
  admin. "Entsperren" reverses it.
- Reports: the queue, one report (reason, note, whether it came from a chat), mark as done. **The Orga
  cannot read chats**, not even reported ones.
- Birthdays: who has one in a range, the age she turns; the **host** congratulates by opening a
  conversation with her (no connection needed). Other admins cannot.
- **Profil-Auswahl** (owner's test round 2): the genres, drinks and hobbies members pick from, one list
  each (Genres / Drinks / Hobbys). Add, rename (every profile that has it reads the new name), order
  (up/down) and remove. Removing asks first when members have it ("Wird von N Mitgliedern genutzt.
  Trotzdem entfernen?") and **retires** the option: no longer offered, but it stays on the profiles that
  have it, with its name, and matching keeps counting it. A removed one can be offered again. Keys never
  change and no option is ever deleted. "Andere" with her own word is always offered, last.
- Protokoll: every change an admin makes (who, what, about whom, when), hiding or showing her own
  profile and the changes in Profil-Auswahl included.
- No "make Orga" in the app: admin and host are set server-side only.

### 4.7 Feed (a tab, `/feed`; docs/plans/feed.md, waves F1, F2, F3 (photos, GIFs in comments), F4 (polls) and the book posts)

A fourth member tab between Friends and Profil (the app still starts on the map). Members post; F1 holds **text
posts** (1–2000 characters), F2 adds **comments with one reply level** (they belong to every post kind, polls included),
F3 adds **photo posts** (1–4 photos and an optional caption) and GIFs in comments; books and polls come later (F3 books, F4).
- **Newest first, always**, 20 per page by keyset (`created_at`, `id`); a sentinel under the last post loads the next
  page. The filter **Alle** (default) / **Nur Freunde** (posts of her connections and her own).
- **Who sees a post** is chosen per post and enforced by RLS: **Alle** = every member with a finished profile, of
  every Volume, never the public web; **Nur Freunde** = the author's accepted connections, read at the time of reading
  (a later friend sees older posts). A block hides both ways at once, a ban takes the author's posts away, an admin
  with a hidden profile cannot post. Visibility is not editable afterwards.
- **Write**: the pencil opens a `UiSheet` (text, „Wer sieht das?“ with the sentence what it means; her last choice is the
  default on this device). Idempotent on a client id, 20 posts per 24 h.
- **Photo posts (F3)**: the sheet's kind pills **Text** / **Foto**; up to **four** photos, each made ready on her phone like a chat photo
  (≤ 1600 px, JPEG ≤ 2 MB without EXIF; a GIF from the gallery stays one) and uploaded into the private bucket `feed-media` when she shares; an
  optional caption. The card lays them out as Instagram does (one in its own proportions, two side by side, one large with two beside it, two by
  two); a tap opens the photo in the viewer (`UiMediaViewer`, growing out of the tile). **Photos are not editable** (delete the post instead);
  the caption is. Who reads a photo is the post's own rule: the storage policy asks `feed_post_visible()` per object and the app asks for signed
  URLs (15 minutes) — a public bucket could not hold „Nur Freunde“. A post the Orga hid is unreadable at once; delete (hers, the Orga's, her
  account) queues the files for the sweep (`chat-media-sweep`, one hour at most); an upload no post uses goes after a day. The Orga reads the
  photos of a reported post while the report is open.
- **Edit** her own text any time; a changed text carries **„bearbeitet“**. **Delete** her own post for good.
- **Reactions**: the chat's six emoji, one per member and post (a heart opens the capsule; the chip lists who).
- **Pinned announcement**: the Orga (admins; the host is one) pins one „Alle“ post; it stands above the list in both views on
  Libellus' lit card; a new pin replaces it. The Feed tab shows an accent dot only while a pinned post is unseen on this
  device.
- **Moderation**: report a post from its „⋯“ (the chat's report sheet and reasons, the 5 per 24 h shared; the text goes along);
  the Orga hides (only the author still reads it, with the note), un-hides and deletes any post, from the feed or from the
  report (Meldungen shows the text at report time and now, also for a friends-only post); every step is in the Protokoll.
  She can block an author from the „⋯“.
- **Comments (F2)** under every post, on the post's page `/feed/<id>` (also where a push lands): one list, replies one level in
  („Antworten“; a reply to a reply hangs under the same comment and starts with „@Name“), 1–1000 characters, 100 per 24 h,
  **„bearbeitet“** after an edit, delete (a comment with replies stays as **„Kommentar gelöscht“** so the replies keep their
  place; the author of the post deletes any comment under hers). The comment field is **the chat's floating composer** (the glass
  capsule over the page, the round send button; „Antwort an …“ / „Kommentar bearbeiten“ as the pill above it). A comment of a
  blocked or banned member is not there for her. Report a comment from its „⋯“ (the text goes along); the Orga hides, shows and
  deletes a comment (logged, from the feed or from the report). **A GIF (F3)**: the bar's „GIF“ chip opens the chat's picker (KLIPY), a pick is posted
  as a comment or reply (alone or beside the words); the database keeps KLIPY's address and size only.
- **Push (F2)** like Instagram, name and kind only, never the text: a comment on her post, a reply to her comment (or to the reply
  she wrote), a reaction (at most one per post and hour), the Orga's announcement, a friend's new post, and (F4) the end of her poll.
  Six switches in Einstellungen → „Feed“: **on** for comments, replies, poll ended and announcements, **off** for reactions and
  friends' posts. A tap opens `/feed/<post>`.
- **Polls (F4)**: the composer's third kind „Umfrage“: a question (≤ 300), 2–6 answers (words, or a book from the book search with our stored
  cover), one answer or several, an optional end (5 minutes to 30 days ahead). **The result shows only after she voted**, to everybody once the poll is
  closed, and to the creator always; others never see a count before their vote, not even how many voted. **Only the creator sees who voted what**
  („Wer hat was gewählt?“, behind her total). A vote is **final** (no change, no take-back), only while the poll is open; one answer on a single-select
  poll. Question, answers and single/multi are **locked once the first vote exists**; the end may then only come earlier. The creator ends it early
  („Umfrage beenden“). A poll is closed as soon as its end time has passed (reads and `vote` ask the clock); the pg_cron job `feed-polls-close`
  (every 5 minutes) only closes the row and sends „Umfrage beendet“ to the voters and, when it ended by time, the creator. Polls are commentable like every post.
- **Book posts**: the composer's fourth kind „Buch“: one book from the book search (with our stored cover, ISBN and Klappentext) and one of five things to share. **„Lese gerade“**
  (the page she is on, and of how many if she says: the card draws Libellus' hairline bar), **„Gerade beendet“** (1–5 stars as text „★★★★☆“ and a verdict of one line, ≤ 140), **„Lese ich als Nächstes“**,
  **„Wer liest mit?“** (a buddy-read call: an optional start day from yesterday to a year ahead; others tap **„Ich bin dabei“**, a second tap takes it back; the faces and the names of the first joiners
  sit on the card, a tap opens the list of everybody who joined; never on her own call; no push yet, a group chat later) or **„Stelle“** (a passage ≤ 400 with its page, drawn over the blurred cover of its book).
  Her words are optional and editable (the post then says „bearbeitet“); the book and its fields never change (delete and post again). A tap on a book opens the profile's book sheet (cover, Klappentext, „In <App> öffnen“
  in the viewer's own reading app). A book on the viewer's own SuB or among her Lieblingsbücher carries a quiet hint („Steht auch auf deinem SuB“ / „Eines deiner Lieblingsbücher“), decided on her phone, never for „Nicht meins“ and never on her
  own post. Visibility, reactions, comments, the Orga's tools and reports are as for every post.
- **Live**: `feed.new` raises a pill „Neue Beiträge“; nothing is inserted under her thumb. `feed.comment` makes an open post page
  read its comments again.
- Locked like Karte and Friends until the profile is complete. Personal data: the export lists posts, comments and reactions;
  the Datenschutz names the Feed.

## 5. Data Model (Postgres / Supabase)

```
accounts        id (=auth.users.id), role ('member'|'admin'), invite_code_id,
                terms_accepted_at, created_at, is_host (≤ 1, an admin; server-side only),
                banned_at, banned_by, ban_reason, hidden (the account hid its profile from members; any
                account, public by default; set_profile_hidden() only)   -- private: own row + admins
banned_emails   email (citext pk), banned_at, banned_by, member_id   -- the database's only
profiles        id (=auth.users.id), name (2–40), birth_date (18–99 today; never readable by members), city,
                lat, lng (jittered ~2 km server-side, Germany only), city2, lat2, lng2 (the optional second
                place, the same rules: together or not at all, dropped without a first place or as a duplicate),
                genres (any number of distinct keys of profile_options),
                genre_other (≤40, iff 'andere' ∈ genres), bio (≤300), avatar_path,
                wizard_step (furthest step passed), completed_at (server-set only),
                created_at, updated_at
books           id, profile_id, kind ('top'|'hate'), position 1..3, title (1–120),
                author (≤80), created_at, updated_at   -- unique(profile, kind, position)
weekends        id, title, starts_on, ends_on, location, is_active, volume
                -- title: "Volume N" derived from the number, or the Orga's own title for a weekend without one
                -- volume: the number members know it by ("Volume 3"), unique, by starts_on at first; null for a weekend with a title of its own
                -- weekends_volume_or_title: a stored weekend always has a name (volume is not null or title is not null)
profile_weekends profile_id, weekend_id   -- written by signup (the code's weekend), redeem_invite, the Orga
invite_codes    id, code, label, max_uses, uses, expires_at, created_by, weekend_id (the weekend it gives;
                null: an Orga code), revoked_at, revoked_by
invite_redemptions invite_code_id, account_id, weekend_id, redeemed_at   -- "Einladungscode einlösen"
profiles (+)    top_screens text[] (deprecated mirror of `screens`, ≤10), reading_language ('de'|'en'|'mixed'), drinks text[] (≤3 keys) + drink_other,
                emojis text[] (≤3, one emoji each), hobbies text[] (≤5 keys) + hobby_other,
                reading_formats text[] (print|ebook|audio), pets text[] (dog|cat|rabbit|bird|fish|horse|reptile|none, `none` alone),
                sub_range ('lt20'|'20_50'|'50_100'|'100_200'|'200plus') + sub_count (0–9999, the range follows it)   -- „Mehr über dich"
profile_options id, kind ('genre'|'drink'|'hobby'), key (stable slug, never changed), label (≤40), position,
                retired_at, created_at   -- the choices of genres/drinks/hobbies; anyone signed in reads,
                admins write through admin_*; never deleted. A key a member adds must be offered, one she
                has may stay once retired (trigger profiles_qq_options_known; "andere" is no row)
books (+)       kind 'sub': SuB-Leichen, ≤3
profiles (+)    job (Beruf, trimmed, 1–60 or null; job_too_long)   -- visible to members (member_profile().job)
autobuy_authors id, profile_id (cascade), position 1..10, name (1–120), ol_key (Open Library's 'OL…A' or null),
                top_work (≤200 or null)   -- her Auto-Buy-Autor:innen; no write grant: set_autobuy_authors(list),
                own rows only (RLS), the others through member_profile()/admin_member()
profile_handles profile_id, instagram (normalised handle), tiktok (2–24 a–z 0–9 _ ., last no "."), fable (the slug of
                fable.co/fabler/<slug>: a name, "-", 6–20 digits), bookie (a link to a page of bookie.de ≤200), reado (1–40 letters digits . _ -, as typed), goodreads (the link to her profile on
                goodreads.com ≤200; a legacy name ≤40 stays)   -- no grant: set_handles(six values),
                member_handles(id) (herself, or connected and visible both ways), admin_member()
connections     id, requester_id, addressee_id, status ('pending'|'accepted'|'declined'),
                created_at, responded_at, withdrawn_at   -- unique(unordered pair)
connection_request_log requester_id, requested_at   -- a historic log of connect requests, written for
                -- the 20/24 h limit until 2026-10-15 (r10-no-request-cap); database only, nothing writes or reads it
conversations   id, connection_id (unique; accepted only; null once a member deleted her account),
                member_a, member_b (the two, smaller id first; null once deleted), created_at, last_message_at,
                kind ('connection'|'host': opened by the host without a connection)
messages        id, conversation_id, sender_id (null: system, or a member who deleted her account), body,
                kind ('text'|'phone_share'|'system': 'connected'|'host_opened'|'media'), client_id (device's, unique per sender),
                created_at, read_at, media_kind ('image'|'gif'|'voice'), media_path (unique; in `chat-media`),
                media_width, media_height, media_url (a KLIPY GIF), media_duration_ms, media_peaks (voice)
                -- a deleted member's phone_share body is '', her media_path null
member_phones   profile_id, phone (E.164), updated_at   -- private: nobody reads it, not even admins
blocks          blocker_id, blocked_id, created_at   -- pk (blocker, blocked); the blocker reads her own rows only
reports         id, reporter_id (null once she deleted her account), reported_id, reason ('belaestigung'|
                'spam'|'unangemessen'|'fake'|'sonstiges'), note (≤ 1000), conversation_id (nullable),
                created_at, resolved_at, resolved_by   -- admins read; written only by report_member() and
                admin_resolve_report()
admin_log       id, at, actor_id, actor_label, action, target_id, target_label, detail   -- the Protokoll
notification_prefs profile_id, requests, messages, accepts, groups, buddy_replies (all default true), updated_at
                -- private: only get_/set_notification_prefs() as her; no row = all on
push_subscriptions id, profile_id, endpoint (unique), p256dh, auth, user_agent, created_at, last_used_at
                -- one per device; private: only save_/delete_push_subscription() as her, the push function
push_events     id, recipient, kind ('message'|'request'|'accept'|'group_message'|'group_added'|'group_invite'|'chapter_reply' …),
                actor, conversation_id, created_at, sent_at, error   -- written by triggers only; swept after 7 days
```

Groups and communities (G1, G2, G5, G6, G9, G11; docs/plans/groups.md and docs/plans/chat-list-and-communities.md, "Data model"):
`conversations.kind` gains `'group'` (no member_a/member_b, no connection); `chat_groups` (title 1–60, `history` all |
since_join, creator, the call it came from, `entry_closed`, the group picture's path, `visibility` private | public
default private, `description` 1–200 required for public); `chat_group_members` (role admin | member, joined/left and
why, the unread cursor, the mute, `notify` boolean default true — false on every community entry path except the
creator); `conversation_states` (`member_id`, `conversation_id`, `pinned_at`, `hidden_at`; one row per member and
conversation, app settings not exported); `messages` gains system lines (`actor_id`, `subject_id`) and chapter comments
(`chapter_id`, `spoiler`); buddy reads: `buddy_reads`, `buddy_read_chapters`, `buddy_read_marks`, `buddy_read_cursors`.
Caps: `group_cap(visibility)` 30 private, 200 public. Discovery `communities()` and preview `community_public()`, join
`join_community()`, create `create_community()`, notify `set_group_notify()`, pin/hide `set_conversation_pin()` /
`hide_conversation()` / `unhide_conversation()` (hide is 1:1 only; effective while `last_message_at <= hidden_at`).
Storage: `chat-group-photos` (private, members read, admins write; a public community's picture is signable by any
complete visible member for discovery/preview). Reports of one group/community message keep only its excerpt
(`reports.message_id`, `excerpt`). Every table has RLS on and no direct grant; reads and writes go through
security-definer functions.

Row-Level Security (all tables):
- `accounts` holds what a member may do and how she got in, so it is never readable by other
  members — only by its owner and by admins, and only `role` is ever writable (admins only).
- **Profile gate** on `profiles`, `books`, `profile_weekends`: a member whose profile is not complete
  reads only her own rows; a complete member reads complete members only; incomplete profiles are
  invisible to everyone but their owner; admins read everything. The rule is one function,
  `member_visible(id)`, which the gate policies, the map, the profile sheet and connect requests all
  ask; blocked/blocking pairs (M4) join there. A member who hid her profile (`accounts.hidden`) is
  invisible there too, to everyone but herself; what already exists between two members asks
  `visible_between` alone and ignores the flag (below).
- The map and the profile sheet read through `map_members()` (every member she may see, herself as
  `is_me`: name, age, city, jittered pin, the second city and its pin when she gave one, photo, weekend ids) and
  `member_profile(id)` (what the sheet shows: name, age, city and the second city, photo, weekend volumes
  (numbers; titles stay with the Orga), genres, top/hate books, bio). Both apply
  `member_visible` themselves, so an admin's map is a member's map; never an `accounts` field.
- `connections` are written only through `request_connection(addressee)`, `respond_connection(id,
  accept)` and `withdraw_connection(id)`, and read through `connection_state(other)` → `none |
  requested | incoming | connected` (+ the id to act on). Requests need both members complete and
  visible to each other, one row per pair, no daily limit (the 20-per-24-h brake for members, and
  with it the Orga's and the host's exemption, was dropped on 2026-10-15, r10-no-request-cap).
  Only the addressee answers, only the requester withdraws, both only while pending. **A decline is
  never revealed:** the member who asked keeps seeing `requested` (asking again is refused as
  "already asked"; withdrawing it hides it from her, and asking again after that reaches nobody);
  the member who declined sees `none` and may ask later, which turns the row into a fresh request
  in her direction. The two members may select their row's id, parties and date, never its status;
  third parties nothing. `accepted` (`connected`) is the pair M3's conversations belong to.
- Members write only their own profile, and only the columns they edit (column-level update grant).
  `completed_at` is set by `complete_profile()`, which checks the required fields (name, date of birth and a
  city with its coordinates) and names what is missing. Her genres, her books, the second place and everything
  else are bonuses (`20270314120000_completion_only_about.sql`). A complete profile cannot be edited below those three.
- **Weekends come from invite codes** (`20261231120000_weekends_from_invites.sql`): `admit_user()` links
  the code's weekend when the code is paid for (on confirmation); `redeem_invite(code)` (a member, not
  banned) adds another weekend's code for one use, recorded in `invite_redemptions`; the Orga's
  `admin_add_member_weekend(member, weekend)` (active weekends) and `admin_remove_member_weekend(member,
  weekend)` change them, logged. Members have no insert/delete on `profile_weekends` and no
  `set_weekends` any more.
- Book lists are replaced atomically through `set_books(kind, items)`.
- No phone number on the profile: it is asked for when a member shares it in a chat (4.4). She
  stores it with `set_phone(phone)` (normalised to E.164, German numbers to +49) in `member_phones`,
  which has no grant and no policy: only `own_phone()` reads it back, to her. `share_phone(conversation,
  client_id)` posts a `phone_share` message carrying the number as it is at that moment into that one
  conversation (a snapshot); it never comes out of `profiles`, `map_members()`, `member_profile()`,
  the inbox or another member's channel.
- **Conversations** are opened by the database when a connection becomes `accepted` (a trigger, also
  for a row written accepted), one per pair, with a `system` message whose body is the key `connected`
  (the app words it "Ihr seid jetzt verbunden."); never for pending, declined or withdrawn requests.
  The two members read `conversations` and `messages` through one rule, `conversation_party(id)`:
  the connection is accepted, she is one of its two, and the two may see each other both ways
  (`visible_between(viewer, member)`, the rule `member_visible(id)` asks from the caller's side, so
  blocks, #19, end a chat there). Nobody writes either table: `send_message(conversation, body,
  client_id)` (trimmed, 1–2000 characters, idempotent on the sender's `client_id`, **30 messages per
  minute** per sender), `mark_read(conversation, up_to)` (the other member's messages only),
  `conversation_messages(conversation, before, limit = 50, after)` (newest first),
  `conversation_with(member)`, `conversation_info(conversation)`, and `inbox()` / `inbox_summary()`
  (conversations by last activity with the last line and unread count; pending requests both ways as
  `connection_view` tells them, so a decline stays hidden; the unread total). Every refusal raises a
  key (`message_conversation_unavailable`, `message_empty`, `message_too_long`,
  `message_rate_limited`, `message_client_id_required`, `message_client_id_reused`, `phone_invalid`,
  `phone_missing`).
- **Voice messages** (`20270310120000_chat_voice.sql`): `media_kind = 'voice'` on a `media` message, with
  `media_path` (`{conversation}/{sender}/{uuid}.{m4a|webm|ogg}` in `chat-media`), `media_duration_ms` (1–120000, i.e. two
  minutes) and `media_peaks` (≤ 48 `smallint`s 0–100, the waveform), no width, height or url (`messages_media_shape`; a
  picture has no length or waveform). The bucket takes 3 MB and `audio/mp4`, `audio/webm`, `audio/ogg` besides the pictures;
  a photo is still ≤ 2 MB (`send_media` checks the object's size, key `media_too_large`). `send_voice(conversation, path,
  duration_ms, peaks, client_id)` is idempotent on `client_id`, then checks the length (`media_duration_invalid`), the
  waveform (`media_peaks_invalid`), the path (her folder, this conversation, `media_path_invalid`), the object (`media_missing`,
  `media_too_large`, `media_type_invalid`: its `mimetype` must be the extension's) and that no other message uses it; same
  rate limit as every message. `post_message` takes the length and the waveform as two more optional arguments. Push events carry `media = 'voice'`, `inbox()`'s `last_media_kind` is `voice`, `export_my_data()`
  lists path, `duration_ms` and `peaks` (never the audio), the sweep and the account deletion treat the object like a photo's
  (`media_path`-keyed). The phone: `web/app/data/chatVoice.ts`, `composables/useVoiceRecorder.ts` / `useVoicePlayer.ts`,
  `components/chat/ChatVoiceBubble.vue`.
- **Photos and GIFs** (`20270112120000_chat_media.sql`, `20270305120000_klipy_gifs.sql`): a `media` message
  carries `media_kind` ('image'|'gif'), `media_path` or (a GIF from KLIPY) `media_url`, `media_width`,
  `media_height` (`messages_media_shape`: a path or a url, never both, a url only on a GIF and only
  `https://static*.klipy.com/…`; none of them on other kinds; the body is empty). The objects live in the private bucket `chat-media` (2 MB,
  JPEG/WebP/GIF) at `{conversation}/{sender}/{uuid}.{jpg|webp|gif}`. Storage policies: select when
  `conversation_party(folder 1)` (the same rule as the messages, so a block, a ban or a departed member's
  closed conversation make them unreadable), insert only into her own folder of a conversation she may
  write in, delete her own folder, no update. `send_media(conversation, kind, path, width, height,
  client_id)` (also through `post_message`'s four optional media arguments) is idempotent on the
  `client_id` first, then checks kind, size (1–4096), the path's shape, conversation and sender folder,
  that the object exists with a matching type and that no other message uses it; keys
  `media_kind_unknown`, `media_size_invalid`, `media_path_invalid`, `media_missing`,
  `media_type_invalid`. GIFs: the picker (`web/app/data/klipy.ts`) calls KLIPY from the phone (`GET
  api.klipy.com/api/v1/{key}/gifs/search|trending`: 12 a page, `content_filter=high`, `locale=de`,
  `format_filter=webp`, `customer_id` = SHA-256 of `bookretreats-klipy:<member id>`; one search per topic chip,
  `booktok` / `reading` / `books`, or trending; KLIPY's order, nothing blended, deduped or filtered by us;
  the browser caches KLIPY's answers), shows `file.sm.webp` in the grid, posts `file.md.webp`'s address with
  `send_gif(conversation, url, width, height, client_id)` (idempotent on `client_id`; the database accepts only
  https addresses on KLIPY's media hosts; key `media_url_invalid`) and tells KLIPY with `POST …/gifs/share/{slug}`.
  The app key is `NUXT_PUBLIC_KLIPY_KEY` (public: it is in the request path); without it there is no GIF button.
  The Edge Function `gifs` and its checks `gifs_allowed()` / `chat_media_post_allowed()` are gone. GIFs sent
  before #68 stay in `chat-media` and show as before. `inbox()` adds `last_media_kind`, push events carry
  `media`, and `export_my_data()` lists each picture's path or url (not the bytes). Deleting the account removes her objects
  (the app deletes `my_chat_media()` through the Storage API first; the trigger nulls `media_path`, so
  the other member sees "Foto entfernt"/"GIF entfernt"; a KLIPY GIF has no object and stays, anonymised, as the
  address names no member). Stored pictures do not outlive their messages:
  triggers on `messages` (a deleted media message, a cleared `media_path`) queue the path in
  `chat_media_trash` and ask the Edge Function `chat-media-sweep` (pg_net, Vault `chat_media_sweep_url` /
  `chat_media_sweep_secret`, like push) to run; the function removes the objects through the Storage API
  (the database cannot: `storage.objects` refuses a direct delete and the bytes would stay) and reports
  them. The pg_cron job `sweep-chat-media` (hourly) asks too and catches the rest: every object in the
  bucket no message points at that is older than 24 h (an upload whose message never came; a younger one
  may still be on its way). `chat_media_sweep_batch()` / `chat_media_sweep_done()` are the service role's
  only; members' policies on the bucket are unchanged. A block or ban keeps the pictures (the conversation
  and its messages stay, reversible); they go with the conversation or the account.
- **Blocks** (#19) join the one rule: `visible_between(viewer, member)` is false when either blocked the
  other, so every read path above (gate policies, map, sheet, connection state → `none`, requests,
  inbox, conversations, messages, sending, reading, live events) hides the two from each other, both
  ways. Written only by `block_member(id)` (idempotent; deletes pending requests between the two,
  keeps an accepted connection and its conversation, hidden from both while blocked) and
  `unblock_member(id)` (the kept conversation is back with its history); `my_blocks()` lists hers with
  name and photo. Never revealed: the blocked member cannot read the table, `blocked_between()` is the
  database's alone, refusals are the neutral ones (`message_conversation_unavailable`,
  `connection_member_unavailable`), and no event reaches her, neither on block nor on unblock; she may
  block the blocker back. Only the blocker's own devices hear `inbox.changed`.
- **Reports** (#20): `report_member(id, reason, note, conversation)` (reason a known key, note trimmed
  ≤ 1000, the conversation theirs if given; any existing member, visible or not, so a block neither
  stops nor reveals it; **5 per reporter per 24 h**). Readable by admins only (RLS `is_admin()`, and
  `admin_reports(include_resolved)` with both names); never by the reporter, never by the reported,
  no event. Resolving is M5's.
- **Deleting an account** (#21): `delete_my_account()` deletes her auth user; everything hangs off it by
  cascade (account, profile, books, weekend links, connections, request log, blocks both ways, phone,
  notification settings, reports about her; reports she made keep `reporter_id` null). A trigger
  before the profile goes anonymises her messages (`sender_id` null, a `phone_share` body cleared), so
  any way of deleting a member does the same. Conversations outlive her: `connection_id` is set null,
  the other member still reads it (`conversation_party`), it stays in her inbox as `departed`
  (`member_id` null; the app says "Gelöschtes Mitglied") and nobody writes into it any more
  (`conversation_partner` is null). It goes when the second member goes too, and with her if a block
  hid it. The last admin is refused (`account_last_admin`). Her photo is removed through the Storage
  API by the client first (`storage.protect_delete` refuses SQL deletes).
- **Export** (#21): `export_my_data()` → one JSON document (`trappist-export-1`) of her own rows:
  account (email, role, host, hidden, consent, invite code + label), profile (with „Mehr über dich"), books (top,
  hate, sub), her Instagram and Goodreads/READO (`handles`), weekends, connections with the
  other member's name (a decline she received reads `requested`; one she gave, `declined`),
  conversations with every message (`from_me`; a number another member shared is `null`), her phone,
  her blocks, her notification settings. No other member's private data, no reports. The app offers
  it as a download (no mail yet).
- **Notification settings** (#21, for push #18): `get_notification_prefs()` (always one row, all on by
  default) and `set_notification_prefs(requests, messages, accepts)` (null leaves a switch as it is).
- **Web Push** (#18): a member's devices are `push_subscriptions`, written only by
  `save_push_subscription(endpoint, p256dh, auth, user_agent)` (upsert by endpoint: a device another account left
  behind becomes hers; at most 10 per member) and `delete_push_subscription(endpoint)` (her own only); a banned
  member is refused. Triggers decide who hears of what and write `push_events`: a member's message → the other member
  of the conversation, a request → the member asked (also a declined row turned into a fresh request her way), an
  accept → the member who asked; never for a decline, a withdrawal or a declined request asked again, never across a
  block either way or a ban, never without a device, never with her switch off (`push_wanted()`, the one rule). A
  failing trigger never stops the write. Each event goes to the Edge Function `push` through pg_net with a shared
  secret (`push_function_url`, `push_webhook_secret` in Vault; nothing is sent without them), which asks the rule again
  (`push_delivery()`, service role only), sends an RFC 8291-encrypted, VAPID-signed push with the sender's first name
  and the kind only (never the text) to the browsers' push services (Apple, Google, Mozilla), forgets devices answered
  404/410 and marks the event (`push_delivered()`). Old events are swept daily (pg_cron). The export lists her devices
  (added, last confirmed, browser; never address or keys); they go with her account. On the phone the payload's `tag` is
  one **thread** (a chat, a Feed post): the worker keeps one notification per thread, counts the newer ones ("3 neue
  Nachrichten"; an iPhone ignores `tag`, WebKit 258922), closes a thread's others on a tap and when the app says she has
  read it, and the icon's badge shows what is unread (docs/parity.md, „Push-Benachrichtigungen“).
- **Unread** is any message that is not a system line and not hers (anonymised ones count).
- **Reactions**: `message_reactions (message_id, account_id, emoji, created_at)`, primary key (message, member),
  `emoji` one of the six. Written by the member herself under RLS (no function): select for the two members
  of the conversation (`message_reaction_visible` → `conversation_party`), insert/update/delete of her own
  only while she may write into it and never on a system line (`message_reaction_allowed` →
  `conversation_partner`: not blocked, not banned, nobody departed); `created_at` is the database's (renewed
  when the emoji changes). Cascades with the message and with her account; `export_my_data()` lists hers
  (emoji, the message's conversation and time). A trigger broadcasts each change; no push event.
- **Feed (F1)**: `feed_posts (id, author_id, kind text only, visibility all|friends, body 1–2000, client_id, created_at,
  edited_at, pinned_at/by, hidden_at/by/reason)`; unique (author, client id), at most one pinned row (partial unique
  index), a pin only on `all`. Read through the policy `feed_posts_select` (her own, or not hidden and
  `member_visible(author)` and `all` or `feed_is_friend(author)`); **no direct write grant**: `create_post` (idempotent,
  20 per 24 h), `edit_post` (sets `edited_at` when the text changes), `delete_post`; the Orga's `pin_post`, `unpin_post`,
  `admin_hide_post`, `admin_unhide_post`, `admin_delete_post` (logged, `admin_log` actions `post_*`). Reads (security invoker,
  so RLS filters): `feed_page` (keyset, filter, the pinned post left out), `feed_post`, `feed_pinned`, `post_reactions`.
  `feed_reactions (post_id, account_id, emoji, created_at)` as `message_reactions` (written directly under policies,
  `feed_may_react`), the emoji from `reaction_emojis()`. `reports` gains `post_id` and `excerpt`; `report_feed_item`;
  `admin_reports.from_post`, `admin_report.post`. `feed.new` is broadcast to each member who may read the new post.
  Posts and reactions go with the account; `export_my_data()` lists `feed_posts` and `feed_reactions`.
  Reaction counts, `my_reaction` and `post_reactions` come from the internal `feed_reactions_readable(post)` (`feed_reaction_summary`
  for `feed_post`): the post's visibility and the viewer's side checked once, the reactors filtered by joins (profile finished,
  not banned, not a hidden admin, no block either way), so a post with 50 reactions does not run `member_visible` per row
  (r10, 20270401120000); `feed_comments_readable` is decided the same way. The policy `feed_reactions_select` stays for direct reads.
- **Feed polls (F4)**: `feed_posts.kind` is `text` | `image` | `poll` (a poll has no body); `feed_polls (post_id pk → feed_posts cascade, question 1–300, multi,
  ends_at, closed_at, ended_pushed_at)`, `feed_poll_options (id, post_id, position 0–5, label xor book_title/book_author/book_cover (a path in `covers`))`,
  `feed_poll_votes (option_id, post_id, voter_id → accounts cascade, created_at)`: **no grant, no policy** on all three. Lock triggers refuse a change of
  question, multi or options once a vote exists (the end only earlier). `feed_poll(post)` (security definer; counts and voter total only after her vote, for the creator,
  or once closed; votes of blocked/banned members not counted) is carried by `feed_post` as `poll`; `vote(post, option_ids[])` (final, `feed_poll_closed` /
  `feed_poll_voted` / `feed_poll_choice` / `feed_poll_single`), `feed_poll_voters(post)` (creator only), `edit_poll`, `end_poll`, `feed_polls_close()` (cron);
  `create_post(…, p_poll)`; `push_wanted` lets `feed_poll_ended` reach the creator; `push_delivery.own`; a report's excerpt and the Orga's text are the question and
  options; the export lists her polls (counts, never who) and her votes.
- **Feed book posts**: `feed_posts.kind` also `book` (body = her optional words); `feed_book_posts (post_id pk → feed_posts cascade, status reading|finished|next|buddy|quote, book_title 1–200, book_author, book_cover (a path in `covers`),
  book_isbn, book_blurb ≤ 2000, progress_page / page_count (reading, 1–10000, page ≤ total), rating 1–5 / verdict ≤ 140 (finished), starts_on (buddy), quote ≤ 400 / quote_page (quote))` with check constraints that tie each field to its status;
  `feed_book_joins (post_id → feed_book_posts cascade, account_id → accounts cascade, created_at)`: **no grant, no policy** on both. `feed_book(post)` (security definer; for a post she may read; `joined`, `join_count` and the first three `joiners`
  count only members she may see, as the poll counts do) is carried by `feed_post` as `book`; `feed_book_joiners(post)` lists them; `join_book_read(post)` (idempotent; `feed_book_own`, not while her profile is hidden) and `leave_book_read(post)`;
  `create_post(…, p_poll, p_book)` (`feed_book_invalid`, `feed_book_progress_invalid`, `feed_book_rating_invalid`, `feed_book_date_invalid`, `feed_book_quote_invalid`); `edit_post` changes the words only; a report's excerpt and the Orga's text are the book, passage,
  verdict and words (`feed_book_text`); the export lists her book posts (with how many joined, never who) and the calls she joined.
- **Feed photos (F3)**: `feed_posts.kind` is `text` | `image`; `feed_post_images (post_id → feed_posts cascade, position 0–3, path unique,
  width, height, media_kind image|gif)` has no grant (read through `feed_post_images(post)`, which `feed_post` carries as `images`); bucket `feed-media`
  (private, 2 MB, JPEG/WebP/GIF; `{author}/{uuid}.ext`); policies `feed_media_select` (`feed_media_readable`: her own object, an object of a post
  `feed_post_visible()` lets her read, the Orga an object of a post with an open report), `feed_media_insert_own` (`feed_media_writable`: her
  folder, a complete, non-banned, non-hidden member), `feed_media_delete_own`; `create_post(…, p_images)` (1–4 photos for kind image, each in her
  folder, uploaded, unused; none for text), `edit_post` (the caption of a photo post may be emptied), `my_feed_media()` for the account deletion;
  `chat_media_trash.bucket` and `chat_media_sweep_batch(limit, grace, bucket)` make the sweep take `feed-media` too (a trigger on `feed_post_images`
  queues deleted posts' files); `admin_report.post.images`; the export lists the photos.
- **Feed comment GIFs (F3)**: `feed_comments.media_url / media_width / media_height` (KLIPY's https address on `static*.klipy.com`, checked as
  `messages.media_url`); a comment holds words, a GIF or both; `add_comment(…, p_media_url, p_media_width, p_media_height)`; a tombstone keeps none;
  `feed_comments()` carries them; `admin_report.comment.media_url`; the export lists the address.
- **Feed comments (F2)**: `feed_comments (id, post_id → feed_posts cascade, author_id → profiles set null, parent_id → self cascade,
  reply_to_id, body 1–1000 or null for a tombstone, client_id, created_at, edited_at, deleted_at, hidden_at/by)`; one reply level
  (trigger `feed_comments_one_level`); **no grant at all**: `add_comment` (idempotent, 100 per 24 h), `edit_comment`, `delete_comment`
  (a tombstone when replies hang below; a tombstone whose last reply goes goes too), the Orga's `admin_hide_comment`,
  `admin_unhide_comment`, `admin_delete_comment` (`admin_log` actions `comment_*`), the reads `feed_comments(post)` (SECURITY DEFINER over
  the internal `feed_comments_readable`: the post's visibility plus the author's, blocks and bans) and `feed_comment_count`, which
  `feed_post` carries as `comment_count`. `reports` gains `comment_id` and `item_kind`; `report_feed_item(post, comment, reason, note)`;
  `admin_reports.from_comment`, `admin_report.comment`. `feed.comment` is broadcast to the post's author and the members who commented.
  Her account's deletion removes her replies and leaves a comment with replies as a tombstone without author; `export_my_data()` lists
  `feed_comments`. **Push**: `push_events` gains `post_id` and `comment_id` and six kinds (`feed_comment`, `feed_reply`, `feed_reaction`,
  `feed_poll_ended`, `feed_pinned`, `feed_friend_post`), `notification_prefs` six columns, `push_wanted(recipient, actor, kind, post)` asks
  the recipient's right to read the post.
- **Realtime**: one private Broadcast channel per member, `member:<id>`, fed by triggers
  (`realtime.send`): `message.new` (the message row), `message.read` (conversation, reader, up to) and
  `message.reaction` (conversation, message, member, emoji or null) to both members of the conversation, `inbox.changed` (other member, new state) to each member whose
  own view of a connection changed — never to the member whose request was declined. A policy on
  `realtime.messages` lets a member join her own topic only; nobody but the database sends on it.
- **Date of birth** (M5): `profiles.birth_date` is outside the table's select grant (every other column
  is granted by name), so no member reads it, not even her own through the table: she reads hers with
  `own_birth_date()`, every member path shows `age_from(birth_date)` (exact; a 29 February birthday
  turns on the 28th in a common year, `birthday_in()`), admins read dates through the Orga functions.
- **Host** (M5): `accounts.is_host`, at most one (unique partial index), always an admin (check), not
  banned; no grant covers it and a trigger refuses a change from any request with a member's or
  admin's token (server-side only). `is_host` is shown wherever members see a person (`map_members`,
  `member_profile`, `inbox()` rows and requests, `conversation_info`). `host_open_conversation(member)`
  → conversation id (the host only, `host_only` otherwise, admins included; idempotent; the member must
  be visible both ways, so a block by her stops it): a `kind = 'host'` conversation with no connection,
  opened by a `host_opened` system line; both write with `send_message` under the usual rules. If the two
  connect later, the connection joins it. "Departed" is asked of `conversation_departed()` (a member
  is gone), no longer of `connection_id is null`.
- **Ban** (M5): `visible_between()` is false when either member is banned, so every read path hides
  her both ways; `is_admin()` is false for a banned admin; connection state reads `none`, her pending
  requests cannot be answered. Every PostgREST request of a banned member is refused before it runs
  (`api_request_guard()`, `pgrst.db_pre_request` on the `authenticator` role for this database:
  `account_banned`, 403), Realtime and Storage through restrictive policies (`caller_banned()`).
  `ban_member` sets `auth.users.banned_until` (100 years ahead; GoTrue cannot read `infinity`) and ends
  her sessions, so GoTrue refuses her refresh and her next code (`user_banned`); her address goes into
  `banned_emails`, which the signup and confirmation triggers refuse (`email_banned`), also for a new
  account. `unban_member` clears all of it.
- **Hidden profile**: `accounts.hidden`, public (false) by default, written only by
  `set_profile_hidden(hidden)` → the flag as stored (any authenticated, non-banned account about its own
  account; `not_signed_in` for nobody signed in or a missing account, `account_banned` for a banned one,
  `profile_hidden_required` for null; idempotent; each change logged as `profile_hidden` /
  `profile_shown`). No role checks remain (the old `accounts_hidden_is_admin` and
  `accounts_host_not_hidden` are gone): a hidden admin may be demoted or made the host. `member_visible(id)`
  adds `not hidden` for anybody but the caller, so the gate policies, `map_members()`,
  `member_profile()`, `request_connection()` and the connections select policy hide her.
  `visible_between()` does not: her conversations (`conversation_party`, `inbox()`,
  `conversation_info`, sending, reading, Realtime), pending requests (answering, withdrawing), groups and
  push (`push_wanted()`) are unchanged. While hidden she asks nobody (`connection_requester_hidden`).
  `admin_members()` and `admin_member()` carry `hidden`; so does the export.
- **Orga functions** (M5), security definer, `admin_only` for anyone but an admin who is not banned,
  none needing her profile, every change logged to `admin_log`: `my_role()` (anyone: is_admin,
  is_host), `admin_overview()`, `admin_birthdays(from, to)` (year wrap, 29 February), `admin_weekends()`,
  `admin_save_weekend(id, starts_on, ends_on, location, is_active, volume)`, `admin_weekend_attendees(id)`,
  `admin_weekend_delete_impact(id)` / `admin_delete_weekend(id)` (a retired weekend only; see below),
  `admin_invites()`, `admin_create_invite(label, max_uses, expires_at, weekend_id, code)`,
  `admin_invite(id)` (who joined, who redeemed), `admin_revoke_invite(id)`, `admin_members(search, filter)`,
  `admin_member(id)` (with her weekends), `admin_add_member_weekend(member, weekend)`,
  `admin_remove_member_weekend(member, weekend)`, `admin_reports(include_resolved)`, `admin_report(id)` (never chat content),
  `admin_resolve_report(id)`, `ban_member(id, reason)`, `unban_member(id)`,
  `admin_log_entries(limit, before)`, and for Profil-Auswahl `admin_profile_options()` (with how many
  profiles have each), `admin_add_profile_option(kind, label)`, `admin_rename_profile_option(id, label)`,
  `admin_move_profile_option(id, step)`, `admin_retire_profile_option(id)`,
  `admin_restore_profile_option(id)`. Admins cannot read conversations (not a party). Invite codes stay
  unreadable to members (no grant); a revoked one is refused at signup (`invite_code_revoked`).
- Signup invite-code check in an Edge Function / DB trigger.

Storage: bucket `avatars`, path `{user_id}/avatar-<unix ms>.jpg` (a new name per upload is the version of the photo; photos from
before keep `{user_id}/avatar.jpg`) and its 256 px face `…-256.jpg`, public-read, owner-write on the own
`{user_id}/` folder, JPEG/WebP only, ≤ 2 MB (the client crops and resizes to ≤ 1024 px first).

The web data layer over this model, and the wizard's resume rule, are described in
`web/app/data/README.md`.

## 6. Screens / Navigation

```
(auth)   SignIn (email) → SignUp (invite code + privacy consent; unknown email only) → Verify
(onboarding) Profile wizard steps 0–7  → Done
(tabs)   Map | Friends | Feed | Profile | Orga(*)   (routes /karte /friends /feed /profil /orga)
         Map → ProfileSheet
         Friends → Chat
         Feed → Post (/feed/<id>)
         Profile → Edit / Settings
         Orga → Weekends / Invites / Members / Reports / Birthdays / Profil-Auswahl / Protokoll   (*) admins only
```

## 7. Non-Functional

- Privacy: minimal data, no ad SDKs, EU region Supabase (Frankfurt), city-level location only.
  The city search sends what she types in the field to Geoapify (an EU company; its imprint names
  KEPTAGO Ltd, Cyprus), and in production only there (no Photon fallback with a key, #47): the typed
  text and, as with any request, her IP address; never her name or account. Only the city she picks is stored, and its pin
  is jittered (4.2).
  The book search (4.2, field 6) asks Apple Books and Open Library only through our Edge Function `books`: the
  words typed into a title field, from our server; never her IP, token or account. Covers come through the
  function too, and are kept: a picked book's cover, and the poster of a picked series or film (from TMDB, below), are
  copied once into our own Storage bucket `covers`, so no phone asks Apple, the Internet Archive or TMDB for a picture
  (migration `20270126120000_book_covers.sql`). Series and films are searched in TMDB the same way, through our Edge
  Function `screens` (the words typed, from our server; never her IP, token or account); TMDB asks for its logo and
  a notice in the app (Einstellungen → Über die App, the Impressum) and for no cached data older than six months: a monthly
  pg_cron job (`refresh-screens-tmdb`, the 3rd at 04:17 UTC) has the function refresh the entries last looked at 150 days ago, with the
  shared secret `SCREENS_REFRESH_SECRET` in `x-refresh-secret` (Vault `screens_refresh_url` / `screens_refresh_secret`), no JWT
  (migration `20270313120000_screens_refresh_cron.sql`) (docs/parity.md, "Serien & Filme (TMDB)").
  GIFs (#chat media, #68): the phone talks to KLIPY (Kikliko, Inc., San Francisco) directly, as KLIPY's
  terms require: KLIPY gets her IP address and device data, the search words or topic, the GIFs she views and
  sends, and an opaque `customer_id` (a hash of her member id); never her name, e-mail address or member id. A photo's EXIF never leaves the device (canvas re-encode, then the JPEG's APP1/APP13 segments
  dropped, checked on the stored object in `web/e2e/chat-media.spec.ts`).
  Voice messages (r6): the microphone is opened only after her tap and the phone's permission, and the recording leaves the device only on send (✕ discards it);
  it is stored in `chat-media` like a photo (private, the two members only, removed with its message, conversation or account).
- Offline in the profile wizard: answers are kept on the device (localStorage, per member) and sent in
  the background, in order, until the database confirms them; "Weiter" never waits on the network,
  only finishing the profile does.
- Security: RLS on everything, signed image uploads. (Connect requests had a rate limit of 20 a day
  for members until 2026-10-15; the owner dropped it, r10-no-request-cap.)
- Performance: map loads ≤50 markers instantly; avatars cached by the service worker; first load small (latin fonts only).
- Offline: the installed app opens offline (precached shell); read-only cache of inbox/profile; graceful errors.
- Accessibility: text scales with the browser/OS font size (type in `rem`), contrast, marker labels, keyboard and screen-reader support via Reka UI.
- Store requirements (native only, if built): Sign in with Apple, account deletion, privacy labels, age 18+ (or 17+ rating).

## 8. Milestones

Backend work (migrations, RLS, pgTAP) is platform-independent and lands once. M1–M5 are built on
the web.

1. **M0 Setup** — ✅ Supabase, invite codes, passwordless auth (backend). ✅ Web scaffold (Nuxt SPA, PWA, tokens, fonts, data-layer suite). ✅ Sign-in screens.
2. **M1 Profile** — wizard, image upload, geocoding, gating.
3. **M2 Map** — MapLibre, markers, clustering, profile sheet, connect request.
4. **M3 Friends** (then the Inbox) — requests, realtime chat, phone share, Web Push.
5. **M4 Safety & Settings** — block/report, delete account, export, legal pages.
6. **M5 Admin** — weekends, invites, members, reports.
7. **M6 Release** — on Cloudflare Pages for the real group, installed from the home screen.
8. **M7 Native decision** — after real use: stay web-only, or port. If port: Swift from the web
   behavior (`docs/parity.md` + Playwright flows as the reference), then Kotlin as a 1:1 port of Swift,
   Maestro flows as the parity check.

Every screen that lands gets its entry in `docs/parity.md` in the same PR.

## 9. Decisions (settled 2026-08-31)

- **No manual approval.** The invite code is the gate. The organizer hands codes out
  personally, so a second approval step would add work without adding safety.
- **Age is shown exactly.** A range reads as coyness in a group of ~50 who will meet in person.
- **Members see everyone, not only their own weekend.** The point is the circle across weekends;
  someone who lives nearby matters whether or not you shared a retreat with them.
- **Germany only.** DACH can follow once the map earns its keep; the extent is one constant.
- **Group chats** (replaces „No group chat“, D0 of docs/plans/groups.md, owner 2026-10-22). Groups of up to 30 members,
  with rules for who owns them: the creator is the first admin, admins make and take back admins, the last admin is never
  left without one (the longest member takes over). Only admins change the name, the picture, the members and the buddy reads.
  A call's group is created by its author once somebody is dabei; later joiners are invited, never added. Moderation: a block
  per pair inside a group, and a reported group message goes to the Orga as that one message. The Orga cannot read chats, groups
  included.
- **Communities** (docs/plans/chat-list-and-communities.md, owner 2026-12-20). A community is a public group chat
  (`chat_groups.visibility = 'public'`), open to every complete member, capped at 200, history all, no book or buddy
  read. Any complete member creates one (title 1–60, description 1–200, optional picture, optional initial members;
  3 per rolling 24 h; Orga admins unlimited); anyone complete joins (30 per rolling 24 h) and leaves; a removed
  member needs an admin to re-add her. Communities appear in Friends' „Gruppen“ section with a public mark, and in
  their own discovery screen with search and a non-member preview. Notifications are opt-in per community: off when
  added or joining, on for the creator; `group_message` checks it, `group_added`/`group_invite` still push, and mute
  remains a separate control. The Orga sees only counts (groups, communities, members in communities, buddy reads)
  and, on a report, that one message as an excerpt.
- **Friends chat list** (docs/plans/chat-list-and-communities.md, owner 2026-12-20). Two flat sections, „Gespräche“
  and „Gruppen“, with a local pill search above them; hidden 1:1 chats stay searchable and return on a new message or
  on open. Pin is per member and unlimited; delete hides a 1:1 for her only and leaves a group/community. A long
  press selects rows for pin/unpin and delete/leave with one adaptive confirm sheet.

Decided for M4 (#19, #20, #21; 2026-12-01, by the worker building it, for the owner to confirm):

- **A block is symmetric and silent.** Either direction hides both members from each other on every
  path; the blocked member sees the blocker as if she had left, gets only neutral refusals and no
  event, and may block back. The one thing she could notice is a conversation disappearing from her
  inbox (a member who deletes her account leaves it there as "Gelöschtes Mitglied"); hiding it is the
  point of a block, so that stays.
- **Blocking keeps the conversation, inert.** Kept with its connection, hidden from both inboxes and
  closed to sending and reading while blocked; unblocking brings it back with its history. Pending
  requests between the two are deleted instead (unblocking starts from nothing; either may ask
  again); a declined row stays declined. If one of the two deletes her account while a block stands,
  the conversation is deleted with her: it could never be shown again.
- **Reports**: five reasons (Belästigung, Spam oder Werbung, Unangemessene Inhalte, Falsches Profil,
  Etwas anderes), an optional note to the organizer, the conversation attached from the chat; five per
  member per 24 h ("wende dich direkt an die Organisatorin" beyond that). A report about a member
  goes with her account; a report by a member who deletes hers stays, anonymous.
- **Deleting an account leaves the other side's history.** Her texts stay word for word under
  "Gelöschtes Mitglied" (spec 4.5: anonymise the other side's chat); a number she shared is cleared;
  the conversation becomes read-only and still counts unread lines until read.
- **The last admin cannot delete her account.** Nobody could read reports or make invite codes after
  her; she makes another member admin first (today in SQL, README; M5 brings the screen).
- **Her photo is deleted by the client, before the database.** Supabase forbids deleting storage
  objects in SQL; if the database then refuses (last admin, offline), the photo is gone and the profile
  is pointed back to the initials, never at a missing file.
- **The export holds her own rows only**, no other member's number (even one shared with her), no
  reports, and keeps a decline hidden from the member who asked. JSON as a download in the app;
  email delivery waits for SMTP.
- **Notification settings** are three switches (requests, messages, accepts), all on by default,
  private to her; a toggle sends only its own switch.

Decided for M5 (#23–#26; the owner's decisions, and the worker's where marked):

- **Full date of birth, required, never shown.** Members see the exact age only; the Orga sees
  birthdays (to congratulate). A 29 February birthday is on the 28th in a common year, for the list
  and for the age alike (worker). The age is counted on the German day (Europe/Berlin), in the database and in the
  app alike (`berlinDay()`), so her own profile and the sheet agree at every hour of her birthday.
- **A host, separate from admin.** At most one, an admin, set server-side only; a public label for
  members. Only she writes to a member without a connection; the conversation then follows the usual
  rules, the member may answer or block her. It stays when the role moves on (worker).
- **The Orga cannot read chats**, not even reported ones: a report says whether it came from a chat.
- **Ban = locked + address blocked**, reversible, immediate everywhere (the database refuses an old
  token at once; GoTrue refuses refresh and sign-in). Nothing is deleted; pending requests are kept
  but invisible and cannot be answered (worker). Not the host, not herself, not the last admin.
- **A retired weekend can be deleted for good** (`20270322120000_admin_delete_weekend.sql`), which frees
  its Volume number (owner, 2026-10-13) — a title is free anyway (titles are not unique). Per FK to `weekends`: `profile_weekends` links are removed (the
  profiles stay); the weekend's `invite_codes` are deleted (a code of a vanished weekend would sign people
  up without one, and `VOLUME<n>` must be free again), and with them their `invite_redemptions`
  (`accounts.invite_code_id` becomes null, the accounts stay); the Protokoll keeps working: it has no FK and
  gets a `weekend_deleted` line with a snapshot (volume, dates, location, codes, members). An active weekend
  is refused (`admin_weekend_active`). The Orga's "Wochenende löschen" on a retired weekend's screen asks
  first, with the numbers from `admin_weekend_delete_impact`.
- **No "make Orga" in the app.** Admin and host are set server-side; the role guard of #33 stays.
- **The Protokoll logs changes, not reads** (worker): weekends saved, retired or deleted, codes made or revoked,
  bans lifted or set, reports resolved, weekends added to or removed from a member.
- **"Incomplete" means members still in the wizard**: an admin without a profile is not counted or
  listed as incomplete (worker).

Decided for hiding a profile (the owner's decision, 2026-12-20, and the worker's where marked):

- **Every account is public by default; any account (member, admin or host) may hide its own profile**
  from members, kept and reversible, in Einstellungen → Sichtbarkeit. The Orga still sees her, marked
  "verborgen".
- **Hidden reads like an unfinished profile** (map, sheet, requests, the gate), for other admins' maps too;
  **what exists stays**: her conversations work on both sides, pending requests can be answered, groups
  and chats keep working (worker).
- **A hidden account asks nobody to connect** (worker): her request would come from somebody whose profile
  cannot be opened.
- **The flag lives on `accounts`** (worker), next to role, host and ban: public by default, private to her
  and the Orga; a `profiles` column would be readable by every member who sees the row.

Decided for weekends from invite codes (the owner's decisions, and the worker's where marked):

- **Each invite code belongs to a weekend**, one code shared by everyone of that weekend (max uses and
  expiry as before); Nina creates weekends, also past ones, and a code for each.
- **Signing up with a weekend's code assigns that weekend.** Members no longer pick weekends and cannot
  remove them; a weekend is no longer required for a complete profile.
- **"Einladungscode einlösen"** in Profil bearbeiten adds another weekend's code: one use, refused when
  expired, revoked, used up, unknown or already hers; a code without a weekend cannot be redeemed.
  Redemptions are recorded so every use of a code has a name on its Orga page (worker).
- **The Orga adds and removes weekends on a member**, logged; only active weekends are offered (worker).
- **Codes without a weekend stay possible for the Orga** (onboarding another admin); in "Neuer Code" a
  weekend is the preselected choice and "Ohne Wochenende (nur für die Orga)" the explicit option.
- **The host** keeps "bei allen Wochenenden dabei".
- **The wizard's genre step** is "Deine Genres" (test round 8); it was „Wochenenden und Genres“ with her weekends read-only
  first. Its key `weekends-genre` stays (the database knows it by it).

Decided for the first run (the owner's test round 8, 2026-10-12):

- **Genres have no maximum** (`profiles_genres_count` keeps "no null among them"; the cap of three went with the wizard's hint
  and the limit line). Matching needs no change: the genre field is a rarity-weighted Dice overlap, 2·shared ÷ (hers + mine),
  so a member who ticks every box scores *lower* with a small taste than two small tastes do with each other, and never
  dominates; docs/matching/scoring.md, "Many genres". The reason sentence names three shared genres and says „und mehr“.
- **Lieblings-Serien & Filme: 0 to 10**, like the books (`screens_min_three` is gone from `set_screens`).
- **The wizard is only what is required**: Über dich creates the profile, every other step is skippable and stays open to a
  complete profile. **„Profil vervollständigen“** on her own Mein Profil lists what she skipped of photo, genres,
  Lieblingsbücher and Über mich (`profileGaps`, `components/shell/missing.ts`) and resumes the wizard at the first of
  them rather than opening Profil bearbeiten: the guided flow with „Überspringen“, and no second path for the same screens.

Decided for „Mehr über dich" (the owner's decisions after Nina's test, and the worker's where marked):

- **All optional**, a last wizard step (skippable) and the same section in Profil bearbeiten.
- **Structured values** for a later matching; Lieblingsgenres, Lieblingsbücher and Hat mir nicht gefallen are not duplicated.
- **SuB-Leichen are a third book list** (`books.kind = 'sub'`, `set_books`) (worker); one input component for every
  book list (`BookRowsInput`), which now carries the book search.
- **Auto-Buy-Autor:innen** (round 8, the owner's mock): up to ten authors whose every book she buys unseen, in the
  book lists' box with names (`AuthorRowsInput`) and picked in a search palette of the book search's shape
  (`AuthorSearchPalette`, the `books` function's author mode: Open Library's author index, cleaned and ranked
  server-side; „… so eintragen“ keeps a typed name without a key). A shared author is a matching reason
  (`kind: 'autobuy'`) that replaces the book-derived one for the same author (20270318120000).

Decided for the length of the book lists (the owner's test round 4):

- „Top 3“ is **„Lieblingsbücher“** everywhere it shows; the kind key `top` and the keys `top_books_required` and
  `top_books` (in `profile_incomplete`) stay. **All three lists: 0 to 10** (`books_too_many` above ten). The three
  open places of the favourites' form and the „Noch 2 Lieblingsbücher“ under them are an offer, not a rule: the
  minimum of three is gone (`20270314120000_completion_only_about.sql`) and neither the wizard step nor Profil
  bearbeiten holds her up over a list.
- The list is edited as one component (`BookRowsInput`): the books she entered, open numbered places up to three for
  the Lieblingsbücher, „Buch hinzufügen“ after the last book until ten, a ✕ on each book (the rest move up), the count
  („4 von 10“) and, at ten, the note that the list is full. There is no reordering: the order is the one she entered.
- Matching (`matching_compare`, 20270307130000_matching_long_lists.sql): the evidence of a shared book (Lieblingsbücher,
  the same author, a favourite on the other's SuB, Hat mir nicht gefallen, SuB-Leichen) is divided by sqrt(3 / the shorter
  of the two lists), at least 3, so two long lists do not meet by chance more than two short ones; and at most two
  reasons of a kind are said.
- Matching, same book (20270311120000_matching_titles.sql, docs/matching/scoring.md): two titles are one book when
  they fold alike, or are close (pg_trgm similarity ≥ 0.6 with the same author, ≥ 0.75 when one has no author;
  never when the numbers in them differ), or a curated row of `book_aliases` says so (German ↔ English, ~80 popular
  titles; plain data, no backfill). Open Library work keys were tried and dropped (6–11 of 20 pairs). `matching_sides()`
  hands out the canonical title key; `matching_compare()` is unchanged.
- Matching, precomputed (20270402120000_matching_cache.sql, docs/matching/scoring.md, r10): `member_suggestions()`
  and `shared_with()` read every member's side from `matching_cache` (with the document frequencies and member count
  of that build in `matching_cache_meta`) instead of rebuilding all sides per call; any write to what a side is made
  of bumps a version (triggers), and the next call rebuilds the whole cache once. Same answers as before (pgTAP);
  both functions are VOLATILE now (they may write the cache; the app calls them by POST). Derived data only: no
  change to `export_my_data()` or the Datenschutz text; a member's row goes with her profile.

Decided for the book search (the owner's request; the worker's decisions where marked):

- **Every book list** (Lieblingsbücher, Hat mir nicht gefallen, SuB-Leichen) searches as she types the title: suggestions with cover,
  title, author and year; a pick fills title and author; free text always stays possible and is saved as typed.
- **Sources from Libellus** (the owner's other app; its approach and ranking code, MIT): Apple Books (iTunes Search
  API, German storefront) and Open Library (German language hint), merged into one row per book (main title and
  first author), ranked by how well the query matches, summaries and calendars down, at most eight (worker).
- **Through our own Edge Function `books`** (worker, like the GIF search): the phone never talks to Apple or Open
  Library; only the typed words reach them, from our server; covers are streamed through the function. Libellus
  asks them from the browser (all three allow cross-origin reads, a personal app); there was no reason to keep that
  here. No key is needed.
- **No external id is stored** (worker). A picked book is title and author like a typed one; a later matching can
  compare normalised title and first author (the key the search already de-duplicates by), which works for typed
  books too, while an id would only exist for picked ones and tie the data to one catalogue. Since the design port
  the **cover** is kept with the book: `books.cover`, the path of our own copy in the public bucket `covers`
  (not the catalogue's URL, which would make every viewer's phone talk to Apple, and changes), made by the function
  when a suggestion is picked (`{store}`), filled for older rows by an operator's backfill. A series' or film's
  poster of a series or film lives in `screens.poster` with the row (`public.screens`: title, kind, TMDB id, year,
  poster, in her order; none to ten, since `20270316120000_onboarding_optional.sql`; migration `20270312120000_screens_tmdb.sql`); the older
  `screen_posters` (by title, a shared cache) and `profiles.top_screens` stay until the follow-up migration.
- **The six external links only for connected members**, like a shared phone number: a table nobody reads
  directly and an RPC that checks the connection, not after a block (worker). Every platform but Goodreads is stored
  as a bare name (`normalise_instagram|tiktok|reado`, no @, no URL; `platformUrl` in `app/data/more.ts`
  builds the address); Goodreads is the link to her profile, since a Goodreads URL carries a numeric id (a name
  links nowhere). Fable has no user names either (fable.co/fabler/<name>-<numeric id>), so its field takes the link and
  the database keeps the bare slug (`normalise_fable`); Bookie shows no public profile page, so its field takes a link
  that must lead to bookie.de (`normalise_bookie`). StoryGraph was dropped (nobody used it). The name rules of TikTok and READO were looked up on 2026-10-11 (sources in the
  migration `20270308120000_profile_job_birthday_links.sql`; READO publishes none).
- **Emojis are validated as single emojis** on the device (grapheme clusters) and in the database (code point
  ranges, ZWJ sequences, flags, keycaps) (worker).
- **Leaving the last step completes the profile**, whether filled or skipped (worker); the step counter reads
  "Schritt n von 7".

## 10. Related Repos & Decisions

- `~/code/bookretreats` — public marketing site (Nuxt 4 / Cloudflare Pages). Not a backend for the app.
  Reuse: brand (fonts, colors, logo), imprint/privacy pages, retreat dates as seed for `weekends`.
- `~/code/betterreads` — reading tracker (Flutter + Laravel on Railway). Different product; stack
  deliberately not reused (decided 2026-08-23): no cross-project consistency needed, and Supabase
  provides social auth, realtime and push out of the box at €0 vs. ~€10/mo + ops for Laravel/Railway.

## 12. Testing

Seams exercised against a real local Supabase rather than mocks. A good test goes
through a boundary someone depends on and survives an internal refactor; view trees and
internal state shapes are not that boundary.

- **Database (primary)** — pgTAP in `supabase/tests/`. Invite gating, RLS, privilege grants,
  triggers. Assertions act as a real member via `request.jwt.claims`, never as the owner, and
  never depend on how many rows the database happens to hold. Shared by every client.
- **Web data layer (secondary)** — Vitest in `web/tests/`, driving `web/app/data/` against the local
  stack. Sign-up at the invite gate, sign-in, session persistence, what one member can read of another.
  Carried over from #34; the six-digit code is read from Mailpit.
- **User flows** — Playwright in `web/e2e/` on a phone viewport in WebKit: only the journeys that cross
  screens and the backend and would silently break otherwise (the rules are Vitest's and pgTAP's); 18 flows after the diet of `docs/plans/ci-cost.md`, and a new one has to say which cheaper test could not guard it. Together with
  `docs/parity.md` the behavioral reference for any native port. Every interactive element carries a
  `data-testid` (`<screen>.<element>`), the same IDs a native app would use as accessibility identifiers.

Not tested automatically in v1: component snapshots. The app is validated by hand with the actual group.

Rationale and the full version of this: issue #1.

## 11. Design

- `docs/DESIGN.md` — authored design guideline (palette, type, components). **Source of truth.**
  It describes **V4 "Feinschliff"**: the Bookretreats palette, Lora italic and Poppins, the ruled
  field label, the Bento tiles.
- `docs/MOTION.md` — motion language (Libellus' system since layout C, its named exceptions);
  durations, curves and the exceptions' springs live in `design/tokens.json`.
- The **visual reference** for screens the app has not built yet is the design playground on the
  `proto/design-playground` branch: `/prototype-c?v=v4`, code in `web/app/components/proto-c/`
  (its `README.md` records the decision). It is a prototype — not production code, never imported
  by the app, and `DESIGN.md` wins where the two disagree.
- The Stitch export (screens, design system) was removed in the docs clean-up of 2026-10-21 (history in git). It
  was the starting point for layout only; `docs/DESIGN.md` supersedes it (the playground's decision).

Full spec with user stories and implementation decisions: issue #1 (`spec` label).
