# Trappist

Mobile app (Expo + Supabase) for a small retreat community. See [SPEC.md](SPEC.md).

## Running it locally

Needs Docker (for the local Supabase stack) and pnpm.

```sh
supabase start                 # Postgres, Auth, Studio; applies migrations + seed
cd app && cp .env.example .env # fill in the URL and anon key that supabase start printed
pnpm install
pnpm start                     # then i / a, or scan the QR code
```

`supabase start` prints the API URL and anon key. On a simulator `http://127.0.0.1:54321`
works; on a physical device replace it with your machine's LAN IP, because the phone
resolves localhost to itself.

Studio runs at http://127.0.0.1:54323 and the local mailbox (password resets, confirmations)
at http://127.0.0.1:54324.

### Invite codes

Signup is gated on a code. `supabase/seed.sql` creates four for local use:

| Code | Behaviour |
|---|---|
| `RETREAT26` | 100 uses, never expires — the everyday one |
| `MAI2026` | 10 uses, expires in 90 days |
| `ONCE` | single use, for testing exhaustion |
| `ABGELAUFEN` | already expired, for testing the error |

### Against the hosted project

```sh
supabase login
supabase link --project-ref <ref>
supabase db push
```

Region is `eu-central-1` (Frankfurt) per SPEC.md §7. Email confirmations are off locally
(`supabase/config.toml`) so signup can be walked end to end without opening the mailbox;
they stay on in the hosted project.

## Layout

```
app/            Expo app (expo-router, TypeScript)
  src/app/      routes — (auth) signed out, (app) signed in
  src/theme/    design tokens, the only home for hex values and durations
supabase/       migrations, seed, config
docs/           DESIGN.md, MOTION.md, and the Stitch export
```
