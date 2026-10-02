# Trappist

Mobile-first web app, installable from the home screen, on Supabase, for a small retreat community.
Native apps may follow after real use (SwiftUI scaffold parked in `ios/`). See [SPEC.md](SPEC.md).

## Running it locally

Needs Docker (for the local Supabase stack), Node 24 and pnpm.

```sh
supabase start                     # Postgres, Auth, Studio, Mailpit; applies migrations + seed
cd web
cp .env.example .env               # paste the anon key supabase start printed
pnpm install
pnpm dev                           # http://localhost:3000, best in a phone-sized viewport
```

Tests, from `web/` (with the stack running):

```sh
pnpm test                          # Vitest: data layer against the local stack, no mocks
pnpm exec playwright install webkit # once
pnpm e2e                           # Playwright: user flows on an iPhone viewport in WebKit
supabase test db                   # pgTAP, from the repo root
```

The Vitest suite reads the anon key from `supabase status` unless `SUPABASE_ANON_KEY` is set, and
reads the six-digit sign-in codes out of Mailpit.

`pnpm build` runs `nuxt generate`; `.output/public` is what Cloudflare Pages serves.

### Design tokens

`design/tokens.json` is the single source for colors, spacing, radii, type and motion. After editing
it: `cd design && pnpm install && pnpm tokens`, which rewrites `web/app/assets/css/tokens.generated.css`
(a Tailwind v4 `@theme`) and `ios/Trappist/UI/Theme/Tokens.generated.swift`. Never edit the generated
files; CI checks they match.

### iOS (parked)

Needs Xcode 26+ and XcodeGen (`brew install xcodegen`). From `ios/`: copy
`Config/Secrets.example.xcconfig` to `Config/Secrets.xcconfig`, run `xcodegen`, open
`Trappist.xcodeproj`. The URL needs the `$()` trick in xcconfig (`http:/$()/127.0.0.1:54321`)
because `//` starts a comment there. Rules in `ios/AGENTS.md`.

### Local services

Studio runs at http://127.0.0.1:54323 and the local mailbox (sign-in codes, confirmations)
at http://127.0.0.1:54324.

### Invite codes

Signup is gated on a code. `supabase/seed.sql` creates four for local use:

| Code | Behaviour |
|---|---|
| `RETREAT26` | 100 uses, never expires — the everyday one |
| `MAI2026` | 10 uses, expires in 90 days |
| `ONCE` | single use, for testing exhaustion |
| `ABGELAUFEN` | already expired, for testing the error |

### Dev account

The seed also creates a confirmed member, **`dev@trappist.local`**, so you can sign in without
going through signup. Enter the address; the six-digit code arrives in Mailpit
(http://127.0.0.1:54324). Her profile is **complete** ("Dev Testerin", Leipzig), so she is on the
map and the map is open to her; to walk the wizard, sign up a new member with `RETREAT26`.

Twelve complete demo members live next to her, spread across Germany (Hamburg, two in Berlin,
München, Köln, Freiburg, Dresden, Münster, Bremen, Heidelberg, Kiel, Nürnberg; `clara@`,
`johanna@`, `mira@`, … `@trappist.local`, all able to sign in the same way), with initials avatars,
books, genres and short bios. From the dev account's side the profile sheet shows every connect
state: Johanna asked her (`incoming`), she asked Katharina (`requested`), she and Anna are
connected, and she declined Greta (`none` to her; signed in as Greta it still reads `requested`).
`supabase/seed.sql` lists them all.

### Against the hosted project

```sh
supabase login
supabase link --project-ref <ref>
supabase db push
```

Region is `eu-central-1` (Frankfurt) per SPEC.md §7. Email confirmations are on locally
(`supabase/config.toml`), as they are in the hosted project: signing in means reading a six-digit
code out of the mailbox anyway, and the confirmation is what finishes a signup — the invite is
consumed and the account created then, not when the code is requested, so an address that is never
proved costs nothing. Unfinished signups older than a day are swept up hourly by
`public.purge_abandoned_signups()` (pg_cron).

### Making an admin

Nobody can promote themselves, and the app has no button for the first admin. The organizer
signs up like any member, then someone with dashboard access promotes her from the SQL editor
(or `psql`), which runs without a member's token and is therefore trusted:

```sql
update public.accounts set role = 'admin'
where id = (select id from auth.users where email = 'organizer@example.com');
```

From then on her own account may promote others (the admin screens arrive in M5). The rule lives in
`supabase/migrations/20261001120000_admin_bootstrap.sql`: a role change is allowed for an admin,
for a request with no JWT (SQL editor, migrations) and for the `service_role` key; any request
carrying a member's or visitor's token is refused, even inside a security-definer function.

## Layout

```
web/                  the app: Nuxt 4 SPA + PWA (the reference for every platform)
  app/pages/          screens
  app/data/           framework-free data layer (Supabase client, auth); Vitest drives it
  app/composables/    useBackend() and friends
  app/assets/css/     Tailwind entry + generated token theme
  tests/              Vitest against the local stack
  e2e/                Playwright user flows
ios/                  parked SwiftUI scaffold (XcodeGen), built out only if M7 says so
design/               tokens.json + Style Dictionary build (web CSS + Swift)
supabase/             migrations, seed, config, pgTAP tests
docs/                 DESIGN.md, MOTION.md, parity.md (behavioral reference), Stitch export
```

The Expo client that came before is on branch `archive/expo`.
