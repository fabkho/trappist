# Trappist

Native mobile app (SwiftUI now, Kotlin/Compose port later) on Supabase, for a small retreat
community. See [SPEC.md](SPEC.md).

## Running it locally

Needs Xcode 26+, Docker (for the local Supabase stack), XcodeGen (`brew install xcodegen`) and
pnpm (only for regenerating design tokens).

```sh
supabase start                                  # Postgres, Auth, Studio; applies migrations + seed
cd ios
cp Config/Secrets.example.xcconfig Config/Secrets.xcconfig   # paste the anon key supabase start printed
xcodegen                                        # generates Trappist.xcodeproj from project.yml
open Trappist.xcodeproj                         # run the Trappist scheme on a simulator
```

Run `xcodegen` again after adding or removing files, or after editing `project.yml`. The
`.xcodeproj` is generated and not committed.

On a simulator `http://127.0.0.1:54321` works; on a physical device use your Mac's LAN IP,
because the phone resolves localhost to itself. In the xcconfig the URL needs the `$()` trick
(`http:/$()/127.0.0.1:54321`) because `//` starts a comment there. The app shows what is missing
if the config is incomplete.

Tests (Swift Testing), from `ios/`:

```sh
xcodebuild -project Trappist.xcodeproj -scheme Trappist \
  -destination 'platform=iOS Simulator,name=iPhone 17' test
```

### Design tokens

`design/tokens.json` is the single source for colors, spacing, radii, type sizes and motion.
After editing it: `cd design && pnpm install && pnpm tokens`, which rewrites
`ios/Trappist/UI/Theme/Tokens.generated.swift`. Never edit the generated file.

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
ios/                  iOS app (SwiftUI, XcodeGen)
  project.yml         project spec, the source of truth for the Xcode project
  Config/             xcconfig; Secrets.xcconfig is gitignored
  Trappist/App/       entry point, config, root view
  Trappist/Data/      Supabase client and repositories
  Trappist/UI/        screens, components, theme (tokens, type, motion)
  TrappistTests/      Swift Testing
design/               tokens.json + Style Dictionary build
supabase/             migrations, seed, config, pgTAP tests
docs/                 DESIGN.md, MOTION.md, parity.md, and the Stitch export
```

The Expo client that preceded the native app is on branch `archive/expo`.
