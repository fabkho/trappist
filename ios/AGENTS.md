# iOS app — rules for agents

**Parked.** The web app is the reference (SPEC.md §2); this scaffold is only built out if the native
decision (SPEC.md §8, M7) says so. Then it ports the web behavior from `docs/parity.md` and the
Playwright flows, and becomes the reference for a Kotlin port.

Swift 6, SwiftUI, deployment target iOS 17, designed for iOS 26+. Every rule below exists to keep the
ports mechanical.

## Project
- The Xcode project is generated. Edit `project.yml`, then run `xcodegen` from `ios/`. Never edit or
  commit `Trappist.xcodeproj`.
- Dependencies only via Swift Package Manager in `project.yml`. Ask before adding one; every iOS-only
  library is extra work in the port.
- Build and test: `xcodebuild -project Trappist.xcodeproj -scheme Trappist -destination 'platform=iOS Simulator,name=iPhone 17' test`

## Architecture
- View → `@Observable` ViewModel (`@MainActor`) → Repository → `Backend.client`.
- Views render state and forward actions. No Supabase calls, no business rules in views.
- Repositories are the only place that talks to Supabase. Authorization lives in the database (RLS),
  not in Swift.
- Folders: `App/`, `Data/` (repositories, DTOs), `Domain/` (models, rules), `UI/<Feature>/`.
  Names must work unchanged in Kotlin (`ProfileRepository`, `MapViewModel`).

## UI
- Colors, spacing, radii, type sizes, durations: only from `Tokens` (generated from
  `design/tokens.json`, never edited by hand). Text via `.textStyle(_:)`, animation via `Motion`.
- `Tokens.FontFamily` names Lora and Poppins (docs/DESIGN.md §3): both font files, Lora including
  its italics, must be bundled and registered before this app is revived — nothing here ships them yet.
- iOS 26 APIs (Liquid Glass etc.) behind `if #available(iOS 26, *)` with a plain fallback, see
  `UI/Components/Surface.swift`.
- Every interactive element gets an `accessibilityIdentifier` (`<screen>.<element>`, e.g.
  `signIn.emailField`). Maestro flows use them for the parity check.
- Copy is German, "du" form.

## Definition of done for a screen
1. Works on the simulator against the local Supabase stack.
2. Repository behavior covered in `TrappistTests/` against the local stack where it touches data.
3. iOS box ticked in the screen's `docs/parity.md` entry, behavior matching the web reference.
