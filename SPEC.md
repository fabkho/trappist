# Trappist — Spec Sheet (v0.1, 2026-08-23)

> Working name: **Trappist** (placeholder, after TRAPPIST-1 — seven small worlds in a tight orbit). Mobile app for a small community of women
> who attend weekend retreats (books, conversation, connection). ~10–50 users.

## 1. Goals

- Members create a profile, see each other on a map of Germany, connect and chat.
- Organizer (admin) manages retreat weekends and members.
- Small, safe, low-maintenance. Privacy-by-default.

Non-goals (v1): public discovery, group chat, payments, event booking, web version.

## 2. Platform & Stack

| Layer | Choice | Notes |
|---|---|---|
| App | React Native + **Expo** (SDK latest), TypeScript, Expo Router | One codebase, iOS + Android, EAS Build/Submit |
| Backend | **Supabase** | Auth, Postgres, Storage, Realtime, Edge Functions |
| Auth | Supabase Auth: passwordless email code (OTP), later Sign in with Apple and Google | No passwords anywhere. Apple required by App Store when offering Google |
| Map | `@maplibre/maplibre-react-native` + free tiles (OpenFreeMap or MapTiler free tier) | Bounded to Germany initially |
| Geocoding | Nominatim / Photon (city-level only) | Called once on profile save |
| State/data | TanStack Query + Supabase JS | |
| Push | Expo Notifications | New message, connection request/accept |
| i18n | German only (decided 2026-08-31) — strings extracted to one module, no translation layer | |
| Analytics/crash | Sentry (optional) | |

## 3. Roles

- **Member** — default after signup.
- **Admin** — organizer. Manages weekends, invite codes, users, reports.

## 4. User Stories

### 4.1 Onboarding & Auth
- U1 Sign up with an email address; a six-digit code sent by mail proves it. Apple and Google follow later.
- U2 Signup requires a valid **invite code** (admin-generated, optional expiry/uses). Prevents fake accounts.
- U3 Accept Terms & Privacy on signup.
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
| 5 | Favorite genre | single select from fixed list (+ "other") | yes |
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
profiles        id (=auth.users.id), name, age, city, lat, lng, jitter_lat, jitter_lng,
                genre, bio, avatar_path, phone (private), role ('member'|'admin'),
                completed_at, created_at, updated_at
books           id, profile_id, kind ('top'|'hate'), position 1..3, title, author
weekends        id, title, starts_on, ends_on, location, is_active
profile_weekends profile_id, weekend_id
invite_codes    id, code, label, max_uses, uses, expires_at, created_by
connections     id, requester_id, addressee_id, status ('pending'|'accepted'|'declined'),
                created_at, responded_at   -- unique(pair)
conversations   id, connection_id
messages        id, conversation_id, sender_id, body, kind ('text'|'phone_share'|'system'),
                created_at, read_at
blocks          blocker_id, blocked_id, created_at
reports         id, reporter_id, reported_id, reason, created_at, resolved_at
```

Row-Level Security (all tables):
- Members read `profiles` except blocked/blocking pairs; `phone` column never exposed via select (view `public_profiles`).
- `messages` readable/writable only by the two participants of an accepted connection.
- Admin role via JWT claim; admin tables locked to admin.
- Signup invite-code check in an Edge Function / DB trigger.

Storage: bucket `avatars`, path `{user_id}/avatar.jpg`, public-read, owner-write.

## 6. Screens / Navigation

```
(auth)   Welcome → SignIn / SignUp (invite code) → VerifyCode
(onboarding) Profile wizard steps 0–7  → Done
(tabs)   Map | Inbox | Profile
         Map → ProfileSheet
         Inbox → Chat
         Profile → Edit / Settings / Admin(*)
```

## 7. Non-Functional

- Privacy: minimal data, no ad SDKs, EU region Supabase (Frankfurt), city-level location only.
- Security: RLS on everything, signed image uploads, rate limit connect requests (e.g. 20/day).
- Performance: map loads ≤50 markers instantly; images cached (`expo-image`).
- Offline: read-only cache of inbox/profile; graceful errors.
- Accessibility: dynamic font sizes, contrast, marker labels.
- Store requirements: Sign in with Apple, account deletion, privacy labels, age 18+ (or 17+ rating).

## 8. Milestones

1. **M0 Setup** — Expo project, Supabase project, auth (email/Apple/Google), invite codes, CI with EAS.
2. **M1 Profile** — wizard, image upload, geocoding, gating.
3. **M2 Map** — MapLibre, markers, clustering, profile sheet, connect request.
4. **M3 Inbox** — requests, realtime chat, phone share, push.
5. **M4 Safety & Settings** — block/report, delete account, export, legal pages.
6. **M5 Admin** — weekends, invites, members, reports.
7. **M6 Release** — TestFlight + Play internal testing with the real group, then store release.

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

## 12. Testing

Two seams, both exercised against a real local Supabase rather than mocks. A good test goes
through a boundary someone depends on and survives an internal refactor; component trees, hooks
and query-key shapes are not that boundary.

- **Database (primary)** — pgTAP in `supabase/tests/`. Invite gating, RLS, privilege grants,
  triggers. Assertions act as a real member via `request.jwt.claims`, never as the owner, and
  never depend on how many rows the database happens to hold.
- **App data layer (secondary)** — Vitest in `app/tests/`, driving the module that wraps
  supabase-js against the local stack. Sign-up, sign-in, session persistence, what one member can
  read of another.

Not tested automatically in v1: React Native component tests and device E2E. The app is validated
by hand through TestFlight and Play internal testing with the actual group.

Rationale and the full version of this: issue #1.

## 11. Design

- `docs/DESIGN.md` — authored design guideline (palette, type, components). Source of truth.
- `docs/MOTION.md` — motion language ("settling paper"); tokens live in `app/src/theme/motion.ts`.
- `docs/stitch/` — export of the Stitch project **Trappist Book Circle**
  (`projects/3503603614747880569`): all ten screens as HTML + PNG, plus the design system verbatim
  in `docs/stitch/DESIGN-SYSTEM.md`.

The Stitch export is a **starting point**. It gives direction on layout and structure; some screens
are partially broken and none of the generated markup is authoritative. We iterate on the designs
in this repo, and the design system is not synced back up to Stitch. Where the export and
`DESIGN.md` disagree, `DESIGN.md` wins — the differences are in any case negligible (warm off-white
surfaces differing by at most 6–9/255 per channel; see "Reconciliation" in
`docs/stitch/DESIGN-SYSTEM.md`).

Full spec with user stories and implementation decisions: issue #1 (`spec` label).
