# Trappist — Spec Sheet (v0.1, 2026-08-23)

> Working name: **Trappist** (placeholder, after TRAPPIST-1 — seven small worlds in a tight orbit). App for a small community of women
> who attend weekend retreats (books, conversation, connection). ~10–50 users.

## 1. Goals

- Members create a profile, see each other on a map of Germany, connect and chat.
- Organizer (admin) manages retreat weekends and members.
- Small, safe, low-maintenance. Privacy-by-default.

Non-goals (v1): public discovery, group chat, payments, event booking, desktop layouts.

## 2. Platform & Stack

**Web first** (decided 2026-09-28): a mobile-first web app, installable from the home screen, is the
reference and the first thing members get. Whether native apps follow is decided after the group has
used it (§8, M7). If they do, the order is **web → Swift → Kotlin**: Swift ported from the web
behavior with AI help, Kotlin as a 1:1 port of Swift. The Expo client is archived on `archive/expo`.

| Layer | Web (reference) | Notes |
|---|---|---|
| Framework | **Nuxt 4, SPA** (`ssr: false`), TypeScript | Everything is behind sign-in: no SEO, no server rendering. `nuxt generate` → static files |
| Installable | `@vite-pwa/nuxt` (manifest, service worker) | Home-screen install; required for Web Push on iOS 16.4+ |
| Architecture | Page → Pinia store → repository (`app/data/`) | Mirrors View → ViewModel → Repository, so a native port maps 1:1 |
| Backend | **Supabase** via `@supabase/supabase-js` | Auth, Postgres, Storage, Realtime, Edge Functions. All rules live in the database (RLS, triggers, RPC) |
| Auth | Passwordless email code (OTP), later Sign in with Apple and Google | No passwords anywhere |
| UI | Tailwind v4, Reka UI (accessible primitives), `vaul-vue` (bottom sheets) | Mobile patterns only: tab bar, sheets, 44pt touch targets. Added as screens need them |
| Map | MapLibre GL JS + free tiles (OpenFreeMap or MapTiler free tier) | Same library family, style and tiles a native app would use. Bounded to Germany initially |
| Geocoding | Nominatim / Photon (city-level only) | Called once on profile save |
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
- **Admin** — organizer. Manages weekends, invite codes, users, reports.

## 4. User Stories

### 4.1 Onboarding & Auth
- U1 **Email first.** One screen asks for the address; a six-digit code sent by mail proves it. A known
  address goes straight to the code, an unknown one to the invite step — nobody chooses between
  "sign in" and "sign up". Apple and Google follow later.
- U2 An address with no account requires a valid **invite code** (admin-generated, optional
  expiry/uses). Prevents fake accounts. No name is asked here; the profile wizard collects it.
  A use is spent when the address is proved, not when the code is asked for, so a mistyped address
  costs nobody an invite slot; signups left unfinished for a day are deleted.
- U3 Accept the privacy policy on signup. Trappist has no terms of use of its own yet, so the
  checkbox promises only what exists; its own Terms and Privacy pages arrive with #22 and the terms
  join the checkbox then. Enforced and recorded by the database (`accounts.terms_accepted_at`),
  never by the client alone.
- U4 Nothing to reset: signing in on a new phone is the same six-digit code. The address is the account.
- U5 Map/Inbox are **locked until profile is complete** (required fields below).

### 4.2 Profile (create/edit — same screen, step-wise wizard on first run)
| # | Field | Type | Required |
|---|---|---|---|
| 0 | Photo | Image upload (crop to square, resized ≤1024px) or generated fallback avatar (initials + color) | no |
| 1 | Name | text, 2–40 chars | yes |
| 2 | Age | integer 18–99 (or birth year) | yes |
| 3 | Weekends | multi-select from admin-defined retreat weekends | yes (≥1) |
| 4 | Location | city search → pick one result; stored as city name + lat/lng | yes |
| 5 | Favorite genres | multi-select from fixed list, 1 to 3 (+ "other" with free text) | yes (≥1) |
| 6 | Top 3 books | 3 × free text (title, optional author) | yes (≥1) |
| 7 | 3 books I couldn't stand | 3 × free text | no |
| 8 | Short bio | text ≤300 chars | no |
| 9 | Phone number | stored privately, only shared via explicit action (see 4.4) | no |

- **No live GPS.** Location is a city picked once; no background tracking.
- Map pin is **jittered ±~2 km** around the city center so home addresses are never inferable.

### 4.3 Map (tab 1)
- Map of Germany, members shown as circular avatar markers at their (jittered) city position.
- Clustering when markers overlap (MapLibre cluster layer).
- Filter chip: "All" / by weekend.
- Tap avatar → bottom sheet with profile (photo, name, age, city, weekends, genre, top/hate books, bio).
- Primary button: **Connect** (states: Connect / Requested / Connected → "Message").
- Own avatar highlighted; tapping it opens Profile tab.
- Empty state when <2 members.

### 4.4 Connections & Inbox (tab 2)
- Connect = **request**; recipient accepts or declines. Only connected members can chat.
- Inbox lists: pending requests (incoming/outgoing) + conversations, sorted by last activity, unread badge.
- 1:1 chat: text messages, realtime (Supabase Realtime), read receipts optional.
- **Share phone number** action inside chat: sends a system message containing your number (one-tap, reversible by not sharing; never auto-shown).
- Block user (hides them from map, ends chat). Report user (reason → admin).

### 4.5 Profile & Settings (tab 3)
- Edit all profile fields.
- Notification toggles, language, logout.
- **Delete account** (in-app, required by Apple): removes profile, photo, messages; anonymizes the other side's chat.
- **Export my data** (JSON email) — GDPR.
- Links: Terms, Privacy, Imprint.

### 4.6 Admin (inside app, admin role only; Settings → "Admin")
- CRUD retreat weekends (title, start/end date, location, active flag).
- Generate invite codes (label, max uses, expiry), see usage.
- Member list: search, view, remove/ban.
- Reports queue.

## 5. Data Model (Postgres / Supabase)

```
accounts        id (=auth.users.id), role ('member'|'admin'), invite_code_id,
                terms_accepted_at, created_at   -- private: own row + admins
profiles        id (=auth.users.id), name (2–40), birth_year (18–99 this year), city,
                lat, lng (jittered ~2 km server-side, Germany only), genres (1–3 distinct fixed keys),
                genre_other (≤40, iff 'andere' ∈ genres), bio (≤300), avatar_path,
                wizard_step (furthest step passed), completed_at (server-set only),
                created_at, updated_at
books           id, profile_id, kind ('top'|'hate'), position 1..3, title (1–120),
                author (≤80), created_at, updated_at   -- unique(profile, kind, position)
weekends        id, title, starts_on, ends_on, location, is_active
profile_weekends profile_id, weekend_id
invite_codes    id, code, label, max_uses, uses, expires_at, created_by
connections     id, requester_id, addressee_id, status ('pending'|'accepted'|'declined'),
                created_at, responded_at, withdrawn_at   -- unique(unordered pair)
connection_request_log requester_id, requested_at   -- the 20/24 h limit; database only
conversations   id, connection_id (unique; accepted only), created_at, last_message_at
messages        id, conversation_id, sender_id (null: system), body, kind ('text'|'phone_share'|'system'),
                client_id (device's, unique per sender), created_at, read_at
member_phones   profile_id, phone (E.164), updated_at   -- private: nobody reads it, not even admins
blocks          blocker_id, blocked_id, created_at
reports         id, reporter_id, reported_id, reason, created_at, resolved_at
```

Row-Level Security (all tables):
- `accounts` holds what a member may do and how she got in, so it is never readable by other
  members — only by its owner and by admins, and only `role` is ever writable (admins only).
- **Profile gate** on `profiles`, `books`, `profile_weekends`: a member whose profile is not complete
  reads only her own rows; a complete member reads complete members only; incomplete profiles are
  invisible to everyone but their owner; admins read everything. The rule is one function,
  `member_visible(id)`, which the gate policies, the map, the profile sheet and connect requests all
  ask; blocked/blocking pairs (M4) join there.
- The map and the profile sheet read through `map_members()` (every member she may see, herself as
  `is_me`: name, age, city, jittered pin, photo, weekend ids) and `member_profile(id)` (what the
  sheet shows: name, age, city, photo, weekend titles, genres, top/hate books, bio). Both apply
  `member_visible` themselves, so an admin's map is a member's map; never an `accounts` field.
- `connections` are written only through `request_connection(addressee)`, `respond_connection(id,
  accept)` and `withdraw_connection(id)`, and read through `connection_state(other)` → `none |
  requested | incoming | connected` (+ the id to act on). Requests need both members complete and
  visible to each other, one row per pair, at most **20 per member per 24 h** (counted as sent).
  Only the addressee answers, only the requester withdraws, both only while pending. **A decline is
  never revealed:** the member who asked keeps seeing `requested` (asking again is refused as
  "already asked"; withdrawing it hides it from her, and asking again after that reaches nobody);
  the member who declined sees `none` and may ask later, which turns the row into a fresh request
  in her direction. The two members may select their row's id, parties and date, never its status;
  third parties nothing. `accepted` (`connected`) is the pair M3's conversations belong to.
- Members write only their own profile, and only the columns they edit (column-level update grant).
  `completed_at` is set by `complete_profile()`, which checks the required fields (name, birth year,
  city, ≥1 genre (+ own wording for "andere"), ≥1 weekend, ≥1 top book) and names what is missing.
  A complete profile cannot be edited below that minimum.
- Lists are replaced atomically through `set_books(kind, items)` and `set_weekends(ids)` (active
  weekends only; links to retired weekends stay).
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
- **Realtime**: one private Broadcast channel per member, `member:<id>`, fed by triggers
  (`realtime.send`): `message.new` (the message row) and `message.read` (conversation, reader, up to)
  to both members of the conversation, `inbox.changed` (other member, new state) to each member whose
  own view of a connection changed — never to the member whose request was declined. A policy on
  `realtime.messages` lets a member join her own topic only; nobody but the database sends on it.
- Admin role via JWT claim; admin tables locked to admin.
- Signup invite-code check in an Edge Function / DB trigger.

Storage: bucket `avatars`, path `{user_id}/avatar.jpg`, public-read, owner-write on the own
`{user_id}/` folder, JPEG/WebP only, ≤ 2 MB (the client crops and resizes to ≤ 1024 px first).

The web data layer over this model, and the wizard's resume rule, are described in
`web/app/data/README.md`.

## 6. Screens / Navigation

```
(auth)   SignIn (email) → SignUp (invite code + privacy consent; unknown email only) → Verify
(onboarding) Profile wizard steps 0–7  → Done
(tabs)   Map | Inbox | Profile
         Map → ProfileSheet
         Inbox → Chat
         Profile → Edit / Settings / Admin(*)
```

## 7. Non-Functional

- Privacy: minimal data, no ad SDKs, EU region Supabase (Frankfurt), city-level location only.
  The city search sends what she types in the field to Geoapify (an EU company; its imprint names
  KEPTAGO Ltd, Cyprus) and, as a fallback, to Photon (komoot): the typed text and, as with any
  request, her IP address; never her name or account. Only the city she picks is stored, and its pin
  is jittered (4.2).
- Offline in the profile wizard: answers are kept on the device (localStorage, per member) and sent in
  the background, in order, until the database confirms them; "Weiter" never waits on the network,
  only finishing the profile does.
- Security: RLS on everything, signed image uploads, rate limit connect requests (e.g. 20/day).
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
4. **M3 Inbox** — requests, realtime chat, phone share, Web Push.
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
- **No group chat.** Deferred past v1 entirely. 1:1 only, which keeps moderation to block and
  report and avoids the question of who owns a group.

## 10. Related Repos & Decisions

- `~/code/bookretreats` — public marketing site (Nuxt 4 / Cloudflare Pages). Not a backend for the app.
  Reuse: brand (fonts, colors, logo), imprint/privacy pages, retreat dates as seed for `weekends`.
- `~/code/betterreads` — reading tracker (Flutter + Laravel on Railway). Different product; stack
  deliberately not reused (decided 2026-08-23): no cross-project consistency needed, and Supabase
  provides social auth, realtime and push out of the box at €0 vs. ~€10/mo + ops for Laravel/Railway.
- Branch `archive/expo` — the Expo/React Native client up to 2026-09-28 (auth screens, theme, motion).
  Reference only; tokens and fonts were carried over into `design/`, `web/` and `ios/`, and the
  data-layer suite from #34 into `web/tests/`.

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
- **User flows** — Playwright in `web/e2e/` on a phone viewport in WebKit. Together with
  `docs/parity.md` the behavioral reference for any native port. Every interactive element carries a
  `data-testid` (`<screen>.<element>`), the same IDs a native app would use as accessibility identifiers.

Not tested automatically in v1: component snapshots. The app is validated by hand with the actual group.

Rationale and the full version of this: issue #1.

## 11. Design

- `docs/DESIGN.md` — authored design guideline (palette, type, components). **Source of truth.**
  It describes **V4 "Feinschliff"**: the Bookretreats palette, Lora italic and Poppins, the ruled
  field label, the Bento tiles.
- `docs/MOTION.md` — motion language ("settling paper"); durations and springs live in
  `design/tokens.json`.
- The **visual reference** for screens the app has not built yet is the design playground on the
  `proto/design-playground` branch: `/prototype-c?v=v4`, code in `web/app/components/proto-c/`
  (its `README.md` records the decision). It is a prototype — not production code, never imported
  by the app, and `DESIGN.md` wins where the two disagree.
- `docs/stitch/` — export of the Stitch project **Trappist Book Circle**
  (`projects/3503603614747880569`): all ten screens as HTML + PNG, plus the design system verbatim
  in `docs/stitch/DESIGN-SYSTEM.md`.

The Stitch export was the **starting point** for layout and structure; none of its markup is
authoritative, and its warm off-white surfaces and font pairing are superseded by the playground's
decision. It is kept for the screen inventory, nothing else.

Full spec with user stories and implementation decisions: issue #1 (`spec` label).
